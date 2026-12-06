// Foreground proximity alerts. When the rider's GPS is granted AND a
// tracked alert-tier (smokey | patrol | unknown) tail enters within
// the configured nm threshold, fire a local notification via the
// service worker. No server-side rider position storage — this is
// pure client-side logic per CLAUDE.md privacy posture.
//
// Two tiers since B38 (lib/proximity-tiers.ts): a heads-up at the outer
// ring, a close call at the inner one, each once per pass. Pass state
// lives in localStorage so a reload mid-pass does not re-fire.

"use client";

import { haversineNm } from "./geo";
import type { Aircraft, FleetRole, PoliceUnit } from "./types";
import { countsAsSmokey } from "./mission";
import { speakAlert } from "./voice-mode";
import {
  DEFAULT_AHEAD_NM,
  DEFAULT_CLOSE_NM,
  clampNm,
  parseNm,
  parsePassState,
  planProximityTiers,
  proximityCopy,
  type PassState,
  type ProximityTier,
  type TierCandidate,
} from "./proximity-tiers";
import { positionUncertainty } from "./position-uncertainty";

export const PROXIMITY_THRESHOLD_KEY = "ss_proximity_threshold_nm";
export const PROXIMITY_CLOSE_KEY = "ss_proximity_close_nm";
export const PROXIMITY_ENABLED_KEY = "ss_proximity_enabled";
export const PROXIMITY_PASSES_KEY = "ss_proximity_passes";
export const DEFAULT_PROXIMITY_NM = DEFAULT_AHEAD_NM;
export const DEFAULT_PROXIMITY_CLOSE_NM = DEFAULT_CLOSE_NM;
// Pre-B38 per-tail cooldown keys. Swept once on first read.
const LEGACY_COOLDOWN_PREFIX = "ss_proximity_seen:";

/** Outer ring (heads-up), nm. */
export function getProximityThresholdNm(): number {
  if (typeof window === "undefined") return DEFAULT_PROXIMITY_NM;
  return parseNm(window.localStorage.getItem(PROXIMITY_THRESHOLD_KEY), DEFAULT_PROXIMITY_NM);
}

export function setProximityThresholdNm(nm: number): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PROXIMITY_THRESHOLD_KEY, String(clampNm(nm)));
}

/** Inner ring (close), nm. */
export function getProximityCloseNm(): number {
  if (typeof window === "undefined") return DEFAULT_PROXIMITY_CLOSE_NM;
  return parseNm(window.localStorage.getItem(PROXIMITY_CLOSE_KEY), DEFAULT_PROXIMITY_CLOSE_NM);
}

export function setProximityCloseNm(nm: number): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PROXIMITY_CLOSE_KEY, String(clampNm(nm)));
}

export function isProximityEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(PROXIMITY_ENABLED_KEY) === "1";
}

export function setProximityEnabled(on: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PROXIMITY_ENABLED_KEY, on ? "1" : "0");
}

function sweepLegacyCooldowns(): void {
  const ls = window.localStorage;
  const stale: string[] = [];
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i);
    if (k && k.startsWith(LEGACY_COOLDOWN_PREFIX)) stale.push(k);
  }
  for (const k of stale) ls.removeItem(k);
}

function loadPasses(): PassState {
  const raw = window.localStorage.getItem(PROXIMITY_PASSES_KEY);
  if (raw == null) sweepLegacyCooldowns();
  return parsePassState(raw);
}

function savePasses(state: PassState): void {
  window.localStorage.setItem(PROXIMITY_PASSES_KEY, JSON.stringify(state));
}

export type ProximityHit = {
  tail: string;
  nickname: string | null;
  role: FleetRole;
  policeUnit?: PoliceUnit;
  distanceNm: number;
  tier: ProximityTier;
};

/**
 * Alert-class aircraft that cross into a ring this poll. Updates the
 * stored pass state, so call once per poll.
 */
export function detectProximityHits(
  aircraft: Aircraft[],
  rider: { lat: number; lon: number },
  aheadNm: number,
  closeNm: number = getProximityCloseNm(),
): ProximityHit[] {
  if (typeof window === "undefined") return [];
  const byTail = new Map<string, Aircraft>();
  const candidates: TierCandidate[] = [];
  for (const a of aircraft) {
    if (!a.airborne) continue;
    if (a.lat == null || a.lon == null) continue;
    if (!countsAsSmokey(a)) continue;
    byTail.set(a.tail, a);
    const u = positionUncertainty(a.obs, a.ground_speed_kt);
    candidates.push({
      tail: a.tail,
      distanceNm: haversineNm(rider.lat, rider.lon, a.lat, a.lon),
      ...(u ? { uncertaintyNm: u.nm } : {}),
    });
  }
  const plan = planProximityTiers({
    candidates,
    aheadNm,
    closeNm,
    state: loadPasses(),
    nowMs: Date.now(),
  });
  savePasses(plan.state);
  return plan.fire.map((f) => {
    const a = byTail.get(f.tail)!;
    return {
      tail: f.tail,
      nickname: a.nickname,
      role: a.role,
      policeUnit: a.policeUnit,
      distanceNm: f.distanceNm,
      tier: f.tier,
    };
  });
}

/**
 * Fire a local SW notification for each hit. Returns the count posted.
 * The pass is already recorded, so a failed post is not retried: a
 * missed heads-up still leaves the close call to fire.
 */
export async function fireProximityNotifications(
  hits: ProximityHit[],
): Promise<number> {
  if (hits.length === 0) return 0;
  if (typeof window === "undefined") return 0;
  if (!("serviceWorker" in navigator)) return 0;
  if (typeof Notification === "undefined") return 0;
  if (Notification.permission !== "granted") return 0;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return 0;
  let posted = 0;
  for (const h of hits) {
    const copy = proximityCopy({
      name: h.nickname ?? h.tail,
      tier: h.tier,
      distanceNm: h.distanceNm,
      wsp: h.policeUnit === "wsp",
    });
    try {
      await reg.showNotification(copy.title, {
        body: copy.body,
        icon: "/icons/icon-192.png",
        badge: "/icons/favicon-96.png",
        // One notification per tail: the close call replaces the heads-up.
        tag: `proximity-${h.tail}`,
        data: { url: `/plane/${h.tail}`, tail: h.tail, kind: "proximity", tier: h.tier },
      });
      speakAlert(copy.speech, copy.earcon);
      posted += 1;
    } catch {
      // Best-effort.
    }
  }
  return posted;
}
