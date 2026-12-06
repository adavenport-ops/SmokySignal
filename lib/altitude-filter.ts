// Altitude plausibility. Feeds now and then carry altitudes the aircraft
// never flew: N7561N, a light single, showed a frozen 17,650 ft for six
// minutes, 30 s after 2,400 ft, and later 43,600 ft (flight
// 20261119T2219). A raw max put 74,900 ft in the November ledger.
//
// Rule: anchor on one fix, then walk out both ways; of up to 24 anchors
// keep the walk that accepts the most fixes. A fix counts only when the change from the last fix that
// counted is within MAX_CLIMB_FPM over the time between them (that time
// capped at MAX_WINDOW_S, so a long dropout does not excuse any jump),
// plus SLACK_FT for baro rounding. Anything over CEILING_FT never counts.
// Rejected fixes keep their position; only the altitude is ignored.
// Trade-off: across a long dropout no jump over 5,500 ft counts, so a real
// climb we did not hear can understate the peak. Understating beats
// printing 74,900 ft.
//
// Pure, so lib/altitude-filter.test.ts pins it.

import type { TrackPoint } from "./track-point";

/** Faster than any climb or descent this fleet makes, ft per minute. */
export const MAX_CLIMB_FPM = 2500;
/** The time allowance stops growing past this, seconds. */
export const MAX_WINDOW_S = 120;
export const SLACK_FT = 500;
/** No aircraft in this fleet flies above this, ft. */
export const CEILING_FT = 45_000;
/**
 * Rollup docs with a peak above this were built before the filter and
 * may hold a spike; runRollup rebuilds them once (lib/rollup.ts).
 */
export const SUSPECT_PEAK_FT = 15_000;

type AltPoint = Pick<TrackPoint, "alt" | "ts">;

function hasAlt(p: AltPoint): p is AltPoint & { alt: number } {
  return typeof p.alt === "number" && Number.isFinite(p.alt) && p.alt >= 0 && p.alt <= CEILING_FT;
}

function fits(from: { alt: number; ts: number }, to: { alt: number; ts: number }): boolean {
  const dt = Math.min(MAX_WINDOW_S, Math.abs(to.ts - from.ts));
  return Math.abs(to.alt - from.alt) <= (MAX_CLIMB_FPM * dt) / 60 + SLACK_FT;
}

/** Most anchors tried per session; spread evenly over its fixes. */
const MAX_ANCHORS = 24;

function walk(points: ReadonlyArray<AltPoint>, idx: readonly number[], anchorK: number): boolean[] {
  const mask = points.map(() => false);
  const at = (k: number) => ({ alt: points[idx[k]!]!.alt as number, ts: points[idx[k]!]!.ts });
  mask[idx[anchorK]!] = true;
  let last = at(anchorK);
  for (let k = anchorK + 1; k < idx.length; k++) {
    if (fits(last, at(k))) {
      mask[idx[k]!] = true;
      last = at(k);
    }
  }
  last = at(anchorK);
  for (let k = anchorK - 1; k >= 0; k--) {
    if (fits(last, at(k))) {
      mask[idx[k]!] = true;
      last = at(k);
    }
  }
  return mask;
}

/**
 * One flag per point: true when its altitude is plausible. Tries a spread
 * of anchors and keeps the walk that accepts the most fixes, since a bad
 * run can outnumber the good fixes around it (then the median lies);
 * ties go to the lower peak.
 */
export function plausibleAltitudeMask(points: ReadonlyArray<AltPoint>): boolean[] {
  const idx: number[] = [];
  for (let i = 0; i < points.length; i++) if (hasAlt(points[i]!)) idx.push(i);
  if (idx.length === 0) return points.map(() => false);
  const step = Math.max(1, Math.floor(idx.length / MAX_ANCHORS));
  let best: boolean[] | null = null;
  let bestCount = -1;
  let bestPeak = Infinity;
  for (let k = 0; k < idx.length; k += step) {
    const m = walk(points, idx, k);
    let count = 0;
    let peak = 0;
    for (let i = 0; i < m.length; i++) {
      if (!m[i]) continue;
      count++;
      if ((points[i]!.alt as number) > peak) peak = points[i]!.alt as number;
    }
    if (count > bestCount || (count === bestCount && peak < bestPeak)) {
      best = m;
      bestCount = count;
      bestPeak = peak;
    }
  }
  return best!;
}

/** Highest plausible altitude, ft; 0 when none. */
export function peakAltitudeFt(points: ReadonlyArray<AltPoint>): number {
  const mask = plausibleAltitudeMask(points);
  let max = 0;
  for (let i = 0; i < points.length; i++) {
    if (mask[i] && (points[i]!.alt as number) > max) max = points[i]!.alt as number;
  }
  return max;
}
