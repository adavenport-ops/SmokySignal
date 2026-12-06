// The one-line summary under "Nearest watchers" on /flights. Pure, so
// the honesty rules are testable: never "not nearby" without the
// rider's position or with a Smokey whose position is unknown, never
// "Smokey" for a medevac or survey plane, nothing during a feed outage.

import type { StatusKind } from "./status";

/** Within this many nm a Smokey-class tail turns the line amber. */
export const FLIGHTS_NEAR_NM = 5;

export type ContextLineInput = {
  statusKind: StatusKind;
  airborneCount: number;
  riderHasFix: boolean;
  nearestSmokey: { plane: { tail: string; nickname?: string | null }; distanceNm: number } | null;
  smokeyUnplaced: boolean;
  /** Display name for the heads-up line; defaults to the tail. */
  nameOf?: (plane: { tail: string; nickname?: string | null }) => string;
};

export type ContextLine = { text: string; tone: "warn" | "neutral" | "clear" };

export function contextLineText(i: ContextLineInput): ContextLine | null {
  if (i.statusKind === "feed_down") return null;
  const name = i.nameOf ?? ((p) => p.tail);
  if (i.nearestSmokey && i.nearestSmokey.distanceNm <= FLIGHTS_NEAR_NM) {
    return {
      text: `Heads up · ${name(i.nearestSmokey.plane)} ${i.nearestSmokey.distanceNm.toFixed(1)}nm away`,
      tone: "warn",
    };
  }
  if (i.statusKind === "alert") {
    // The nearest-watchers card already says why there are no distances.
    if (!i.riderHasFix || i.smokeyUnplaced) return null;
    return { text: `Smokey up · none within ${FLIGHTS_NEAR_NM} nm`, tone: "neutral" };
  }
  if (i.airborneCount > 0) return { text: "All clear · only non-patrol aircraft up", tone: "clear" };
  return { text: "Clear skies", tone: "clear" };
}
