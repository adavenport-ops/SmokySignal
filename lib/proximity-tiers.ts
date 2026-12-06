// Proximity tiers (B38). One threshold was either too chatty or too
// late, so foreground proximity alerts come in two steps:
//
//   ahead : the bird is in the area (outer ring, default 5 nm)
//   close : the bird is near you    (inner ring, default 2 nm)
//
// Each tier fires once per pass. A pass ends when the bird has gone back
// out past the outer ring with some slack (REARM_FACTOR), or when we have
// not seen it inside the ring for PASS_EXPIRE_MS (it landed, or the feed
// lost it). A bird that orbits on the ring edge does not ping every poll.
//
// Pure: no window, no localStorage, so the rules are unit tested.
// `lib/proximity-alert.ts` keeps the state and posts notifications.

import type { EarconKind } from "./earcon-core";

export type ProximityTier = "ahead" | "close";

export const DEFAULT_AHEAD_NM = 5;
export const DEFAULT_CLOSE_NM = 2;
export const MIN_NM = 1;
export const MAX_NM = 50;
/** Distance past the outer ring, as a multiple of it, that ends a pass. */
export const REARM_FACTOR = 1.25;
/** A pass with no sighting inside the outer ring for this long is over. */
export const PASS_EXPIRE_MS = 30 * 60 * 1000;

export type PassEntry = { tier: ProximityTier; lastInsideMs: number };
export type PassState = Record<string, PassEntry>;

export type TierCandidate = {
  tail: string;
  distanceNm: number;
  /**
   * How far off this fix could be, nm (B66, lib/position-uncertainty.ts).
   * Widens the re-arm slack so an MLAT or stale fix that jumps about does
   * not end a pass and fire again. Absent for clean ADS-B.
   */
  uncertaintyNm?: number;
};
export type TierFire = { tail: string; tier: ProximityTier; distanceNm: number };

/** Parse a stored distance, falling back when it is missing or out of range. */
export function parseNm(raw: string | null | undefined, fallback: number): number {
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < MIN_NM || n > MAX_NM) return fallback;
  return n;
}

export function clampNm(n: number): number {
  return Math.max(MIN_NM, Math.min(MAX_NM, Math.round(n)));
}

/**
 * The inner ring never sits outside the outer one. When a rider sets them
 * equal (or close above ahead) the ahead band is empty and only the close
 * tier fires, which is the old single-threshold behaviour.
 */
export function effectiveRings(aheadNm: number, closeNm: number): { ahead: number; close: number } {
  return { ahead: aheadNm, close: Math.min(closeNm, aheadNm) };
}

/**
 * One poll's worth of decisions. `candidates` are alert-class birds with a
 * position (any distance); tails missing from it keep their pass until it
 * expires. Returns what to fire and the next state. Does not mutate input.
 */
export function planProximityTiers(args: {
  candidates: readonly TierCandidate[];
  aheadNm: number;
  closeNm: number;
  state: PassState;
  nowMs: number;
}): { fire: TierFire[]; state: PassState } {
  const { ahead, close } = effectiveRings(args.aheadNm, args.closeNm);
  const next: PassState = {};
  for (const [tail, entry] of Object.entries(args.state)) {
    if (args.nowMs - entry.lastInsideMs <= PASS_EXPIRE_MS) next[tail] = { ...entry };
  }
  const fire: TierFire[] = [];
  for (const c of args.candidates) {
    const d = c.distanceNm;
    if (!Number.isFinite(d)) continue;
    const prev = next[c.tail];
    if (d <= close) {
      if (prev?.tier !== "close") fire.push({ tail: c.tail, tier: "close", distanceNm: d });
      next[c.tail] = { tier: "close", lastInsideMs: args.nowMs };
    } else if (d <= ahead) {
      if (!prev) {
        fire.push({ tail: c.tail, tier: "ahead", distanceNm: d });
        next[c.tail] = { tier: "ahead", lastInsideMs: args.nowMs };
      } else {
        next[c.tail] = { tier: prev.tier, lastInsideMs: args.nowMs };
      }
    } else if (d > ahead * REARM_FACTOR + slackNm(c.uncertaintyNm)) {
      delete next[c.tail];
    }
    // Between the ring and the re-arm distance: hold the pass as it is.
  }
  return { fire, state: next };
}

function slackNm(u: number | undefined): number {
  return typeof u === "number" && Number.isFinite(u) && u > 0 ? u : 0;
}

/** Parse stored pass state, dropping anything malformed. */
export function parsePassState(raw: string | null | undefined): PassState {
  if (!raw) return {};
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: PassState = {};
  for (const [tail, e] of Object.entries(v as Record<string, unknown>)) {
    if (!e || typeof e !== "object") continue;
    const { tier, lastInsideMs } = e as { tier?: unknown; lastInsideMs?: unknown };
    if ((tier === "ahead" || tier === "close") && typeof lastInsideMs === "number" && Number.isFinite(lastInsideMs)) {
      out[tail] = { tier, lastInsideMs };
    }
  }
  return out;
}

export type ProximityCopy = {
  title: string;
  body: string;
  speech: string;
  earcon: EarconKind;
};

/** Notification and voice copy per tier. */
export function proximityCopy(args: {
  name: string;
  tier: ProximityTier;
  distanceNm: number;
  wsp: boolean;
}): ProximityCopy {
  const dist = args.distanceNm.toFixed(1);
  if (args.tier === "ahead") {
    const title = `${args.name} in the area`;
    const body = `${dist} nm out.`;
    return { title, body, speech: `Heads up. ${title}. ${body}`, earcon: "ahead" };
  }
  const title = `${args.name} close`;
  const body = args.wsp ? `${dist} nm out. Watching.` : `${dist} nm out.`;
  return { title, body, speech: `${title}. ${body}`, earcon: "near" };
}
