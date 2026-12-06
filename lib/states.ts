// Home state (B34a): the one table of states SmokySignal knows about.
// A state is "populated" when its registry, feeds and pages are live;
// today that is Washington only. The others are rows with real geometry
// so the settings picker can show what is coming, and B34b / B34c have
// one place to read region geometry and feeds from.
//
// Not to be confused with lib/regions.ts: there a "region" is a camera
// preset inside Washington (Puget Sound, East WA...).
//
// Pure and client-safe. The Washington circle mirrors lib/feeds/region.ts
// REGION at its defaults (a unit test pins the two together).

import type { FeedSrc } from "./types";
import { WA_STATE_BBOX } from "./regions";

export type StateCode = "WA" | "CO" | "OH" | "MO" | "MN" | "FL";

export type StateBounds = { latMin: number; latMax: number; lonMin: number; lonMax: number };

export type StateFeeds = {
  /** The one point-query circle each feed is asked for, nm radius (max 250). */
  circle: { lat: number; lon: number; nm: number };
  /** Feeds read for this state, in preference order. */
  sources: readonly FeedSrc[];
};

export type StateConfig = {
  code: StateCode;
  name: string;
  /** Registry, feeds and pages are live. */
  populated: boolean;
  center: { lat: number; lon: number };
  bounds: StateBounds;
  /** Null until the state is populated (B34b). */
  feeds: StateFeeds | null;
};

export const STATES: Readonly<Record<StateCode, StateConfig>> = {
  WA: {
    code: "WA",
    name: "Washington",
    populated: true,
    center: { lat: 47.4, lon: -120.8 },
    // The radar's state outline; one definition (lib/regions.ts).
    bounds: WA_STATE_BBOX,
    feeds: { circle: { lat: 47.4, lon: -120.8, nm: 250 }, sources: ["fi", "lol", "apl"] },
  },
  // Next launches, in the B36 order set by the 2026-11 research.
  CO: {
    code: "CO", name: "Colorado", populated: false,
    center: { lat: 39.0, lon: -105.55 },
    bounds: { latMin: 36.99, latMax: 41.0, lonMin: -109.06, lonMax: -102.04 },
    feeds: null,
  },
  OH: {
    code: "OH", name: "Ohio", populated: false,
    center: { lat: 40.25, lon: -82.7 },
    bounds: { latMin: 38.4, latMax: 41.98, lonMin: -84.82, lonMax: -80.52 },
    feeds: null,
  },
  MO: {
    code: "MO", name: "Missouri", populated: false,
    center: { lat: 38.3, lon: -92.45 },
    bounds: { latMin: 35.99, latMax: 40.61, lonMin: -95.77, lonMax: -89.1 },
    feeds: null,
  },
  MN: {
    code: "MN", name: "Minnesota", populated: false,
    center: { lat: 46.45, lon: -93.4 },
    bounds: { latMin: 43.5, latMax: 49.38, lonMin: -97.24, lonMax: -89.49 },
    feeds: null,
  },
  FL: {
    code: "FL", name: "Florida", populated: false,
    center: { lat: 27.8, lon: -83.8 },
    bounds: { latMin: 24.4, latMax: 31.0, lonMin: -87.63, lonMax: -80.03 },
    feeds: null,
  },
};

export const STATE_CODES = Object.keys(STATES) as StateCode[];
export const DEFAULT_STATE: StateCode = "WA";
export const HOME_STATE_COOKIE = "ss_home_state";

export function isStateCode(v: unknown): v is StateCode {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(STATES, v);
}

/** States that are live, default first. */
export function populatedStates(): StateConfig[] {
  return STATE_CODES.map((c) => STATES[c]).filter((s) => s.populated);
}

/**
 * Cookie value to a state. Anything unknown, or a state that is not
 * populated yet, reads as the default: a stale or hand-edited cookie
 * never moves a rider to a state with no data.
 */
export function parseHomeState(raw: string | null | undefined): StateCode {
  const v = raw?.trim().toUpperCase();
  return isStateCode(v) && STATES[v].populated ? v : DEFAULT_STATE;
}

export function inBounds(s: StateBounds, lat: number, lon: number): boolean {
  return lat >= s.latMin && lat <= s.latMax && lon >= s.lonMin && lon <= s.lonMax;
}
