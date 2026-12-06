// Usual flight length per tail (B63): the median of its rollup sessions
// over the last USUAL_DAYS days, with the count behind it. Shown beside
// time aloft so a rider can tell a bird that just launched from one that
// is wrapping up. Pure; lib/rollup-read.ts caches the fold.

import type { DailyRollup } from "./rollup-core";

export const USUAL_DAYS = 90;
/** Fewer flights than this and we say nothing. */
export const USUAL_MIN_FLIGHTS = 3;
/** Shorter sessions are pattern work or feed noise, not a sortie. */
export const USUAL_MIN_SESSION_S = 10 * 60;

export type UsualFlight = { medianMin: number; n: number };
export type UsualFlights = Record<string, UsualFlight>;

export function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function usualFlights(docs: ReadonlyArray<DailyRollup>): UsualFlights {
  const byTail = new Map<string, number[]>();
  for (const d of docs) {
    for (const t of d.tails) {
      for (const s of t.sessions) {
        if (s.duration_s < USUAL_MIN_SESSION_S) continue;
        const list = byTail.get(t.tail) ?? [];
        list.push(s.duration_s);
        byTail.set(t.tail, list);
      }
    }
  }
  const out: UsualFlights = {};
  for (const [tail, durs] of byTail) {
    if (durs.length < USUAL_MIN_FLIGHTS) continue;
    out[tail] = { medianMin: Math.round(median(durs) / 60), n: durs.length };
  }
  return out;
}

function hm(min: number): string {
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

/** "Usually up 2 h 10, over 14 flights". Sits beside the time-aloft pill. */
export function usualLine(usual: UsualFlight): string {
  return `Usually up ${hm(usual.medianMin)}, over ${usual.n} flights`;
}
