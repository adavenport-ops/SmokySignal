// Ride summary (B50): what was up while you rode. Folded on the device from
// the ride's own snapshots and GPS fixes, held in memory, shown once at
// STOP and gone when the page closes. Nothing is sent or stored.
//
//   RIDE · 1 h 42 · 38.2 mi
//   Smokey 4 · up 40 min of it · closest 3.1 mi at 14:22
//   Cameras passed: 2 speed, 1 red-light
//
// Pure: GlanceView feeds samples; tests cover the fold and the copy.

import { haversineNm } from "./geo";
import type { Camera } from "./cameras";

const NM_PER_MI = 0.868976;
/** GPS moves under this are jitter, not distance. */
export const MOVE_MIN_MI = 0.02;
/** A fix that jumps this far between samples is a bad fix, not a ride. */
export const MOVE_MAX_MI = 5;
/** A camera within this many miles of a fix counts as passed. */
export const CAMERA_PASS_MI = 0.1;
/** Gaps between sightings longer than this are not counted as time up. */
const UP_GAP_MS = 3 * 60_000;

export type RideBird = {
  tail: string;
  name: string;
  firstMs: number;
  lastMs: number;
  /** Time seen up during the ride, ms (sightings closer than UP_GAP_MS apart). */
  upMs: number;
  closestMi: number | null;
  closestAtMs: number | null;
};

export type RideState = {
  startMs: number;
  lastMs: number;
  miles: number;
  lastFix: { lat: number; lon: number } | null;
  birds: Record<string, RideBird>;
  camerasPassed: Record<string, Camera["kind"]>;
  camerasKnown: boolean;
};

export function startRideSummary(nowMs: number): RideState {
  return { startMs: nowMs, lastMs: nowMs, miles: 0, lastFix: null, birds: {}, camerasPassed: {}, camerasKnown: false };
}

export type RideSample = {
  nowMs: number;
  rider: { lat: number; lon: number } | null;
  /** Smokey-class birds up right now (caller filters with countsAsSmokey). */
  birds: ReadonlyArray<{ tail: string; name: string; lat: number | null; lon: number | null }>;
  /** Speed and red-light cameras, when the rider has camera callouts on. */
  cameras?: ReadonlyArray<Camera> | null;
};

function mi(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  return haversineNm(a.lat, a.lon, b.lat, b.lon) / NM_PER_MI;
}

export function foldRideSample(prev: RideState, s: RideSample): RideState {
  const next: RideState = {
    ...prev,
    lastMs: Math.max(prev.lastMs, s.nowMs),
    birds: { ...prev.birds },
    camerasPassed: { ...prev.camerasPassed },
  };
  if (s.rider) {
    if (!prev.lastFix) next.lastFix = s.rider;
    else {
      const d = mi(prev.lastFix, s.rider);
      if (d >= MOVE_MIN_MI) {
        if (d <= MOVE_MAX_MI) next.miles = prev.miles + d;
        next.lastFix = s.rider;
      }
    }
  }
  for (const b of s.birds) {
    const old = next.birds[b.tail];
    const d = s.rider && b.lat != null && b.lon != null ? mi(s.rider, { lat: b.lat, lon: b.lon }) : null;
    const bird: RideBird = old
      ? { ...old, name: b.name }
      : { tail: b.tail, name: b.name, firstMs: s.nowMs, lastMs: s.nowMs, upMs: 0, closestMi: null, closestAtMs: null };
    if (old) {
      const gap = s.nowMs - old.lastMs;
      if (gap > 0 && gap <= UP_GAP_MS) bird.upMs = old.upMs + gap;
      bird.lastMs = Math.max(old.lastMs, s.nowMs);
    }
    if (d != null && (bird.closestMi == null || d < bird.closestMi)) {
      bird.closestMi = d;
      bird.closestAtMs = s.nowMs;
    }
    next.birds[b.tail] = bird;
  }
  if (s.cameras && s.cameras.length > 0) {
    next.camerasKnown = true;
    if (s.rider) {
      for (const c of s.cameras) {
        if (c.kind === "alpr" || next.camerasPassed[c.id]) continue;
        if (mi(s.rider, c) <= CAMERA_PASS_MI) next.camerasPassed[c.id] = c.kind;
      }
    }
  }
  return next;
}

const PT_CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Los_Angeles",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function ptClock(ms: number): string {
  return PT_CLOCK.format(new Date(ms));
}

/** "48 min", "1 h 42". */
export function rideDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

export type RideSummaryView = {
  headline: string;
  birds: string[];
  cameras: string | null;
};

export function rideSummaryView(state: RideState, stopMs: number): RideSummaryView {
  const parts = ["RIDE", rideDuration(stopMs - state.startMs)];
  if (state.miles >= 0.1) parts.push(`${state.miles.toFixed(1)} mi`);
  const birds = Object.values(state.birds)
    .sort((a, b) => (a.closestMi ?? Infinity) - (b.closestMi ?? Infinity) || a.firstMs - b.firstMs)
    .map((b) => {
      const up = b.upMs >= 60_000 ? `up ${rideDuration(b.upMs)} of it` : "up briefly";
      const close =
        b.closestMi != null && b.closestAtMs != null
          ? ` · closest ${b.closestMi < 0.95 ? b.closestMi.toFixed(1) : Math.round(b.closestMi)} mi at ${ptClock(b.closestAtMs)}`
          : "";
      return `${b.name} · ${up}${close}`;
    });
  let cameras: string | null = null;
  if (state.camerasKnown) {
    const kinds = Object.values(state.camerasPassed);
    const speed = kinds.filter((k) => k === "speed").length;
    const red = kinds.filter((k) => k === "red_light").length;
    cameras =
      speed + red === 0
        ? "No mapped speed or red-light cameras on your route."
        : `Cameras passed: ${[speed ? `${speed} speed` : "", red ? `${red} red-light` : ""].filter(Boolean).join(", ")}`;
  }
  return { headline: parts.join(" · "), birds, cameras };
}
