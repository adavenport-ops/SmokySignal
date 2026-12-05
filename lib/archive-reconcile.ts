// Nightly archive reconcile (B28). Live feeds drop points (receiver gaps,
// timeouts, a pinger that slept), which splits flights and leaves holes.
// adsb.lol publishes a complete daily archive; folding it into the stored
// day fills those holes without disturbing what the live log caught.
//
// Pure: no KV. scripts/backfill-adsblol.ts --reconcile reads the stored
// day, calls reconcileDay(), and replaces the key only when points were
// added.
//
// Rules:
//   - live points always stay, untouched (they carry fi/lol capture fields
//     the archive lacks);
//   - an archive point within DEDUPE_S of any live point is a duplicate
//     and is dropped;
//   - archive points are also thinned against each other to the same
//     tolerance, so two passes never stack;
//   - the result is ordered by ts, live first on a tie.

import type { TrackPoint } from "./track-point";

export const DEDUPE_S = 15;

export type ReconcileResult = {
  merged: TrackPoint[];
  /** Archive points that went in. */
  added: number;
  /** Archive points dropped as duplicates of a live point or of each other. */
  duplicate: number;
};

export function reconcileDay(
  live: ReadonlyArray<TrackPoint>,
  archive: ReadonlyArray<TrackPoint>,
  dedupeS: number = DEDUPE_S,
): ReconcileResult {
  const liveTs = live.map((p) => p.ts).sort((a, b) => a - b);
  const near = (ts: number, sorted: number[]): boolean => {
    // Binary search for the first ts >= ts - dedupeS.
    let lo = 0;
    let hi = sorted.length;
    const min = ts - dedupeS;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid]! < min) lo = mid + 1;
      else hi = mid;
    }
    return lo < sorted.length && sorted[lo]! <= ts + dedupeS;
  };

  const kept: TrackPoint[] = [];
  let duplicate = 0;
  let lastKept = -Infinity;
  for (const p of [...archive].sort((a, b) => a.ts - b.ts)) {
    if (!Number.isFinite(p.ts) || near(p.ts, liveTs) || p.ts - lastKept <= dedupeS) {
      duplicate++;
      continue;
    }
    kept.push(p);
    lastKept = p.ts;
  }

  // Stable merge by ts; live first on a tie.
  const tagged = [
    ...live.map((p, i) => ({ p, k: 0, i })),
    ...kept.map((p, i) => ({ p, k: 1, i })),
  ].sort((a, b) => a.p.ts - b.p.ts || a.k - b.k || a.i - b.i);

  return { merged: tagged.map((t) => t.p), added: kept.length, duplicate };
}

/**
 * Dates the nightly job may touch: closed UTC days only. Today's key is
 * still being written by the live log, so reconciling it would race.
 */
export function reconcilableDate(date: string, nowMs: number): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const today = new Date(nowMs).toISOString().slice(0, 10);
  return date < today;
}
