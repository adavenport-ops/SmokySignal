// Bird-up takeover (B04): the moment Smokey goes up, home says so edge
// to edge for a few seconds, then settles back to the normal hero.
// Pure rules here; components/BirdUpTakeover.tsx renders.
//
// Fires on a transition into "alert" from a known not-up state (clear,
// or feed_down: the rider did not know the bird was up). Never on first
// paint with the bird already up, never while the page is hidden, and
// never twice for the same lead tail inside the cooldown, so a tail
// that flickers out of the feed and back does not fire it again.

import { bearingDeg, compass8, haversineNm } from "./geo";
import type { StatusKind } from "./status";

/** How long the takeover holds before it settles to the hero. */
export const TAKEOVER_MS = 8_000;
/** No second takeover for the same lead tail inside this window. */
export const TAKEOVER_COOLDOWN_MS = 10 * 60_000;

export type TakeoverInput = {
  /** Status on the previous render; null on first paint. */
  prev: StatusKind | null;
  next: StatusKind;
  leadTail: string | null;
  visible: boolean;
  now: number;
  /** tail -> ms the takeover last showed for it. */
  shown: ReadonlyMap<string, number>;
};

export function shouldTakeover(i: TakeoverInput): boolean {
  if (i.next !== "alert" || i.prev == null || i.prev === "alert") return false;
  if (!i.visible || !i.leadTail) return false;
  const last = i.shown.get(i.leadTail);
  return last == null || i.now - last >= TAKEOVER_COOLDOWN_MS;
}

export type Point = { lat: number; lon: number };

export type TakeoverReadout = {
  /** The big number, or "UP" when there is no fix on the rider. */
  value: string;
  /** "NM" next to a range; null for "UP". */
  unit: "NM" | null;
  /** Bearing from the rider to the bird, degrees true; null without both fixes. */
  bearing: number | null;
  compass: ReturnType<typeof compass8> | null;
  /** One spoken-style line for screen readers and the caption under the readout. */
  line: string;
};

const COMPASS_WORD: Record<ReturnType<typeof compass8>, string> = {
  N: "north",
  NE: "northeast",
  E: "east",
  SE: "southeast",
  S: "south",
  SW: "southwest",
  W: "west",
  NW: "northwest",
};

/** Range under 10 nm keeps one decimal; beyond that whole miles, capped at 999. */
export function fmtRangeNm(nm: number): string {
  const tenths = Math.round(nm * 10) / 10;
  if (tenths < 10) return tenths.toFixed(1);
  return String(Math.min(999, Math.round(nm)));
}

export function takeoverReadout(
  rider: Point | null,
  bird: { lat?: number | null; lon?: number | null } | null,
): TakeoverReadout {
  if (rider && bird && bird.lat != null && bird.lon != null) {
    const nm = haversineNm(rider.lat, rider.lon, bird.lat, bird.lon);
    const bearing = bearingDeg(rider.lat, rider.lon, bird.lat, bird.lon);
    const compass = compass8(bearing);
    const value = fmtRangeNm(nm);
    return {
      value,
      unit: "NM",
      bearing,
      compass,
      line: `${value} nautical miles ${COMPASS_WORD[compass]} of you.`,
    };
  }
  return {
    value: "UP",
    unit: null,
    bearing: null,
    compass: null,
    line: "No fix on you. Allow location on the radar for range and bearing.",
  };
}
