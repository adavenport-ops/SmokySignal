// Usual orbit length per road (B63b): how long a bird usually works a
// road, from the per-session corridor breakdown in rollup docs. One
// sample per session per road (labels "I-5 · Fife" and "I-5 · Federal
// Way" fold into "I-5"). Pure; lib/rollup-read.ts caches the fold and
// lib/circling-server.ts attaches the line to circling entries.

import type { DailyRollup } from "./rollup-core";
import { corridorRoad } from "./flight-detail";
import { median, USUAL_MIN_FLIGHTS } from "./usual-flight";

/** Shorter stints are a pass over the road, not work on it. */
export const USUAL_ORBIT_MIN_S = 60;
/** Fewer orbits than this and we say nothing. */
export const USUAL_ORBIT_MIN_N = USUAL_MIN_FLIGHTS;

export type UsualOrbit = { medianMin: number; n: number };
export type UsualOrbits = {
  /** By tail, then road name. */
  byTail: Record<string, Record<string, UsualOrbit>>;
  /** By road name, every tail. */
  byRoad: Record<string, UsualOrbit>;
};

function fold(samples: Map<string, number[]>): Record<string, UsualOrbit> {
  const out: Record<string, UsualOrbit> = {};
  for (const [key, list] of samples) {
    if (list.length < USUAL_ORBIT_MIN_N) continue;
    out[key] = { medianMin: Math.max(1, Math.round(median(list) / 60)), n: list.length };
  }
  return out;
}

export function usualOrbits(docs: ReadonlyArray<DailyRollup>): UsualOrbits {
  const byTail = new Map<string, Map<string, number[]>>();
  const byRoad = new Map<string, number[]>();
  for (const d of docs) {
    for (const t of d.tails) {
      for (const s of t.sessions) {
        if (!s.corridors?.length) continue;
        const perRoad = new Map<string, number>();
        for (const c of s.corridors) {
          const road = corridorRoad(c.label);
          if (road) perRoad.set(road, (perRoad.get(road) ?? 0) + c.s);
        }
        for (const [road, secs] of perRoad) {
          if (secs < USUAL_ORBIT_MIN_S) continue;
          const tailRoads = byTail.get(t.tail) ?? new Map<string, number[]>();
          const list = tailRoads.get(road) ?? [];
          list.push(secs);
          tailRoads.set(road, list);
          byTail.set(t.tail, tailRoads);
          const all = byRoad.get(road) ?? [];
          all.push(secs);
          byRoad.set(road, all);
        }
      }
    }
  }
  const tails: Record<string, Record<string, UsualOrbit>> = {};
  for (const [tail, roads] of byTail) {
    const f = fold(roads);
    if (Object.keys(f).length > 0) tails[tail] = f;
  }
  return { byTail: tails, byRoad: fold(byRoad) };
}

/**
 * "Usually works I-5 for 18 min, over 6 orbits." Prefers this tail's own
 * history on the road, then every tail's. Null when neither has enough.
 */
export function usualOrbitLine(
  usual: UsualOrbits,
  tail: string,
  road: string | null,
): string | null {
  if (!road) return null;
  const own = usual.byTail[tail]?.[road];
  if (own) return `Usually works ${road} for ${own.medianMin} min, over ${own.n} orbits.`;
  const any = usual.byRoad[road];
  if (any) return `Birds usually work ${road} for ${any.medianMin} min, over ${any.n} orbits.`;
  return null;
}
