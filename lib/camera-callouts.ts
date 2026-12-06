// Spoken speed and red-light camera callouts in Ride mode. Pure: the
// /glance screen feeds it the rider's position and the camera list and
// speaks what it returns, on the same one-line-a-minute budget as the
// bird callouts (lib/ride-callouts.ts MIN_GAP_MS).
//
//   "Speed camera, a quarter mile ahead."
//   "Red-light camera, under a quarter mile northeast."
//   "Speed camera, half a mile ahead, facing you."
//
// When OSM records which way a camera faces (B48), the line says whether
// the rider is in front of the lens ("facing you") or behind it ("facing
// away"). Nothing is skipped on direction alone: rear-plate cameras exist,
// and the tag is crowd-mapped.
//
// Only speed and red-light cameras are called out. Plate readers are
// everywhere (thousands, often in parking lots) and a callout per reader
// would be noise; they stay on the map layer and /cameras.
//
// Data is crowd-mapped (lib/cameras.ts), so the line never says there is
// no camera. It states what the map holds near the rider and nothing else.
// Off by default; the rider turns it on at the ride screen.

import { bearingDeg, compass8, haversineNm } from "./geo";
import { compassWord } from "./ride-callouts";
import type { Camera, CameraKind } from "./cameras";
import { KIND_ONE, parseDirections } from "./cameras";

export const CAMERA_CALLOUT_KEY = "ss_ride_camera_callouts";
/** Announce inside this distance, miles. */
export const CAMERA_CALLOUT_MI = 0.5;
/** A camera is announced again only after the rider has been this far from it, miles. */
export const CAMERA_REARM_MI = 1.2;
/** With a known heading, a camera must sit within this many degrees of it to count as ahead. */
export const AHEAD_DEG = 60;
/** Movement shorter than this, miles, is GPS noise, not a heading. */
export const HEADING_MIN_MI = 0.03;
const NM_PER_MI = 0.868976;

export type CallableKind = Extract<CameraKind, "speed" | "red_light">;
export const CALLABLE: readonly CallableKind[] = ["speed", "red_light"];

export type RiderFix = { lat: number; lon: number };

export type CameraCalloutState = {
  /** Camera ids announced and not yet re-armed. */
  said: string[];
};

export const INITIAL_CAMERA_STATE: CameraCalloutState = { said: [] };

export function parseCameraCallouts(v: string | null): boolean {
  return v === "1";
}

/** Heading in degrees from two fixes, or null when the rider barely moved. */
export function headingFrom(prev: RiderFix | null, cur: RiderFix): number | null {
  if (!prev) return null;
  const mi = haversineNm(prev.lat, prev.lon, cur.lat, cur.lon) / NM_PER_MI;
  if (mi < HEADING_MIN_MI) return null;
  return bearingDeg(prev.lat, prev.lon, cur.lat, cur.lon);
}

/** Smallest angle between two bearings, 0..180. */
export function angleBetween(a: number, b: number): number {
  const d = Math.abs(((a - b + 540) % 360) - 180);
  return d;
}

/** "under a quarter mile", "a quarter mile", "half a mile". */
export function shortDistance(mi: number): string {
  if (mi < 0.2) return "under a quarter mile";
  if (mi < 0.4) return "a quarter mile";
  return "half a mile";
}

export type CameraNear = { camera: Camera; miles: number; bearing: number };

/** Callable cameras inside the callout radius, nearest first. */
export function camerasInRange(cams: readonly Camera[], rider: RiderFix): CameraNear[] {
  const out: CameraNear[] = [];
  for (const c of cams) {
    if (c.kind !== "speed" && c.kind !== "red_light") continue;
    const miles = haversineNm(rider.lat, rider.lon, c.lat, c.lon) / NM_PER_MI;
    if (miles > CAMERA_CALLOUT_MI) continue;
    out.push({ camera: c, miles, bearing: bearingDeg(rider.lat, rider.lon, c.lat, c.lon) });
  }
  return out.sort((a, b) => a.miles - b.miles);
}

/** Rider counts as in front of the lens inside this angle of the camera's facing. */
export const FACING_DEG = 60;

/**
 * " facing you" when the rider sits in front of the camera's lens, " facing
 * away" when behind it, "" when the direction is unknown or side-on.
 * `bearingToCamera` is from the rider to the camera.
 */
export function facingPhrase(direction: string | undefined, bearingToCamera: number): string {
  const dirs = parseDirections(direction);
  if (dirs.length === 0) return "";
  const fromCamera = (bearingToCamera + 180) % 360;
  if (dirs.some((d) => angleBetween(d, fromCamera) <= FACING_DEG)) return ", facing you";
  if (dirs.every((d) => angleBetween(d, fromCamera) >= 180 - FACING_DEG)) return ", facing away";
  return "";
}

export type CameraPlan = { say: string | null; state: CameraCalloutState };

/**
 * One step. `canSpeak` is the shared gap check: false when anything was
 * said on the screen in the last minute (a bird callout wins).
 */
export function planCameraCallout(
  prev: CameraCalloutState,
  cams: readonly Camera[],
  rider: RiderFix | null,
  heading: number | null,
  canSpeak: boolean,
): CameraPlan {
  if (!rider) return { say: null, state: prev };

  // Re-arm: forget cameras the rider has left well behind.
  const byId = new Map(cams.map((c) => [c.id, c]));
  const kept = prev.said.filter((id) => {
    const c = byId.get(id);
    if (!c) return false;
    return haversineNm(rider.lat, rider.lon, c.lat, c.lon) / NM_PER_MI < CAMERA_REARM_MI;
  });
  const state: CameraCalloutState = kept.length === prev.said.length ? prev : { said: kept };

  if (!canSpeak) return { say: null, state };

  const pick = camerasInRange(cams, rider).find(
    (n) => !state.said.includes(n.camera.id) && (heading == null || angleBetween(heading, n.bearing) <= AHEAD_DEG),
  );
  if (!pick) return { say: null, state };

  const where = heading == null ? compassWord(compass8(pick.bearing)) : "ahead";
  const say = `${KIND_ONE[pick.camera.kind]}, ${shortDistance(pick.miles)} ${where}${facingPhrase(pick.camera.direction, pick.bearing)}.`;
  return { say, state: { said: [...state.said, pick.camera.id] } };
}
