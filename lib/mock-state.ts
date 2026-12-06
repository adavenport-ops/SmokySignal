// Mock state machine for ?mock=<state> on rider-facing pages and API
// routes. Deterministic — same query param yields the same response
// shape, no randomness, no time-of-day drift.
//
// Ignored on the production deployment (VERCEL_ENV=production): see
// mockStatesEnabled(). Works in `next dev` and on preview deploys.
//
// Snapshot-level states: up, down, eyes-up, multiple, stale, uas.
// Data-layer states: learning (forecast empty + Day 0 of 30),
// full-data (predictor confident + learning panel hidden).

import type { Aircraft, Snapshot } from "./types";
import { isPoliceMission } from "./mission";
import type { LearningState } from "./learning";
import type { ForecastGrid, ForecastCell } from "./predictor";

export const MOCK_STATES = [
  "up",
  "down",
  "eyes-up",
  "multiple",
  "stale",
  "learning",
  "full-data",
  "uas",
] as const;
export type MockState = (typeof MOCK_STATES)[number];

const TAIL_OVERRIDES: Record<
  string,
  Partial<{
    lat: number;
    lon: number;
    altitude_ft: number;
    ground_speed_kt: number;
    heading: number;
    time_aloft_min: number;
    squawk: string | null;
  }>
> = {
  N305DK: {
    lat: 47.5301,
    lon: -122.2612,
    altitude_ft: 2800,
    ground_speed_kt: 118,
    heading: 184,
    time_aloft_min: 47,
    squawk: "1234",
  },
  // The rest of the smokey-class tails lifted by ?mock=up, so the home
  // "Also up" rows have real-looking numbers to render. N3532K is left
  // without a position on purpose: it exercises the "no fix" fallback.
  N305RC: {
    lat: 47.2611,
    lon: -122.4087,
    altitude_ft: 2100,
    ground_speed_kt: 104,
    heading: 352,
    time_aloft_min: 63,
  },
  N2446X: {
    lat: 47.8203,
    lon: -122.2715,
    altitude_ft: 3400,
    ground_speed_kt: 96,
    heading: 15,
    time_aloft_min: 28,
  },
  N102LP: {
    lat: 46.9812,
    lon: -122.8823,
    altitude_ft: 1700,
    ground_speed_kt: 112,
    heading: 140,
    time_aloft_min: 9,
  },
  N3532K: {
    time_aloft_min: 21,
  },
  N9446P: {
    lat: 47.1504,
    lon: -122.2934,
    altitude_ft: 2500,
    ground_speed_kt: 91,
    heading: 220,
    time_aloft_min: 95,
  },
  N422CT: {
    lat: 47.671,
    lon: -122.3345,
    altitude_ft: 1400,
    ground_speed_kt: 88,
    heading: 270,
    time_aloft_min: 12,
    squawk: "1200",
  },
};

// Predicates over the mission taxonomy. "WSP" is the speed-enforcement
// fleet (police / wsp); "other police" is every other WA-based police
// airframe (sheriffs). Mutual aid is never lifted: mock rows have no
// position for those tails, so they would not count as Smokey anyway.
const isWsp = (a: Aircraft) => isPoliceMission(a.role) && a.policeUnit === "wsp";
const isOtherPolice = (a: Aircraft) =>
  isPoliceMission(a.role) && a.policeUnit !== "wsp" && a.scope !== "mutual_aid";

function liftAirborne(
  snap: Snapshot,
  predicate: (a: Aircraft) => boolean,
  cap?: number,
): Snapshot {
  let lifted = 0;
  return {
    ...snap,
    source: "mock",
    aircraft: snap.aircraft.map((a) => {
      if (!predicate(a)) return a;
      if (cap != null && lifted >= cap) return a;
      lifted++;
      const o = TAIL_OVERRIDES[a.tail] ?? {};
      return {
        ...a,
        ...o,
        airborne: true,
        last_seen_min: 0,
      };
    }),
  };
}

/**
 * True when ?mock= may change what a page or API returns. Off on the
 * production deployment (VERCEL_ENV === "production"), so nobody can share
 * a smokysignal.app link that shows a fake "all clear" or a fake bird.
 * Development and preview deploys keep the state machine for QA.
 *
 * Takes the env as an argument so tests can pin it; callers use the default.
 */
export function mockStatesEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return env.VERCEL_ENV !== "production";
}

/**
 * Validates a ?mock= value. Returns null for unknown values, and always
 * returns null in production (see mockStatesEnabled), which turns every
 * caller (pages, /api/aircraft, the beacon, board, glance, embed) into a
 * no-op there without each one checking the env.
 */
export function parseMockState(
  value: string | null | undefined,
  env: Readonly<Record<string, string | undefined>> = process.env,
): MockState | null {
  if (!value) return null;
  if (!mockStatesEnabled(env)) return null;
  return (MOCK_STATES as readonly string[]).includes(value) ? (value as MockState) : null;
}

export function getMockStateFromRequest(req: Request): MockState | null {
  return parseMockState(new URL(req.url).searchParams.get("mock"));
}

function markFirstMlat(snap: Snapshot, pred: (a: Aircraft) => boolean): Snapshot {
  let done = false;
  return {
    ...snap,
    aircraft: snap.aircraft.map((a) => {
      if (done || !a.airborne || !pred(a)) return a;
      done = true;
      return { ...a, obs: { ...(a.obs ?? {}), ml: 1 } };
    }),
  };
}

export function applyMockState(input: Snapshot, state: MockState | null): Snapshot {
  if (!state) return input;
  // Snapshot-level mock states are synthetic, so they must render the same
  // during a real upstream outage: drop the degraded flag for them.
  const snap: Snapshot = { ...input };
  delete snap.degraded;
  switch (state) {
    case "down":
      // All clear — every aircraft grounded, even if upstream had something
      // up. Useful for previewing the calm-sky home screen at any time.
      return {
        ...snap,
        source: "mock",
        aircraft: snap.aircraft.map((a) => ({ ...a, airborne: false })),
      };
    case "up":
      // At least one smokey-class up. The original mock=up behavior.
      return liftAirborne(snap, isWsp);
    case "eyes-up": {
      // Patrol or unknown airborne, no smokey. Drives the alert-tier
      // pill (which reads SMOKEY UP under the umbrella relabel) with
      // patrol/unknown body copy. State name kept for back-compat with
      // existing QA flows.
      //
      // First ground every smokey-class so a live smokey doesn't bleed
      // through and contaminate the assertion that this state should
      // produce only patrol/unknown airborne.
      const grounded: Snapshot = {
        ...snap,
        source: "mock",
        aircraft: snap.aircraft.map((a) =>
          isWsp(a) ? { ...a, airborne: false } : a,
        ),
      };
      return liftAirborne(grounded, isOtherPolice);
    }
    case "multiple":
      // 3 smokey-class + 1 patrol. Drives the "X up" pill sub and the
      // others-also-up list. The patrol is an MLAT fix, so the radar
      // draws its position-uncertainty ring (B66).
      return markFirstMlat(
        liftAirborne(liftAirborne(snap, isWsp, 3), isOtherPolice, 1),
        isOtherPolice,
      );
    case "stale":
      // Last sample > 15 min ago. Flips the FreshnessLabel amber and
      // surfaces the "Live cron may be down" tooltip.
      return {
        ...snap,
        source: "mock",
        fetched_at: Date.now() - 16 * 60 * 1000,
      };
    case "uas":
      // One drone on ADS-B (category B6) over the Sound, one on the
      // ground without a position. Drives the home drone strip.
      return {
        ...snap,
        source: "mock",
        uas: [
          { hex: "ae1fa1", flight: "TEST01", lat: 47.61, lon: -122.33, altitude_ft: 12500, ground_speed_kt: 140, src: "fi" },
          { hex: "a00001", r: "N1UAS", on_ground: true, src: "lol" },
        ],
      };
    case "learning":
    case "full-data":
      // These two states are data-layer (forecast/learning), not
      // snapshot-level. Fall through to the dedicated transformers
      // (applyMockLearning, applyMockForecastGrid). Snapshot itself
      // unchanged, degraded flag included.
      return input;
  }
}

/** LearningState override for ?mock=learning / ?mock=full-data. */
export function applyMockLearning(
  real: LearningState,
  state: MockState | null,
): LearningState {
  if (state === "learning") {
    return {
      firstSampleIso: new Date().toISOString(),
      daysElapsed: 0,
      daysRemaining: 30,
      progress: 0,
      stillLearning: true,
    };
  }
  if (state === "full-data") {
    return {
      firstSampleIso: new Date(Date.now() - 31 * 86_400_000).toISOString(),
      daysElapsed: 31,
      daysRemaining: 0,
      progress: 1,
      stillLearning: false,
    };
  }
  return real;
}

/**
 * ForecastGrid override. Learning state returns empty cells; full-data
 * synthesizes a deterministic 7×24 grid with realistic-looking commute-
 * shaped probabilities (peaks Mon–Fri 7–9 / 16–18 PT, lower weekends).
 */
export function applyMockForecastGrid(
  real: ForecastGrid,
  state: MockState | null,
): ForecastGrid {
  if (state === "learning") {
    return { cells: [], total_events: 0, generated_at: Date.now() };
  }
  if (state === "full-data") {
    const cells: ForecastCell[] = [];
    let total = 0;
    for (let dow = 0; dow < 7; dow++) {
      const weekday = dow >= 1 && dow <= 5;
      for (let hour = 0; hour < 24; hour++) {
        const commute =
          weekday &&
          ((hour >= 7 && hour <= 9) || (hour >= 16 && hour <= 18));
        const base = commute ? 0.55 : weekday ? 0.18 : 0.12;
        // Smooth daily curve so the heatmap looks plausible; deterministic.
        const wave = 0.08 * Math.sin(((hour - 6) * Math.PI) / 12);
        const probability = Math.max(0, Math.min(1, base + wave));
        const sample_count = Math.round(probability * 22);
        total += sample_count;
        cells.push({
          dow,
          hour,
          probability,
          sample_count,
          common_tails: [
            { tail: "N305DK", nickname: "Smokey 4", count: sample_count },
          ],
        });
      }
    }
    return { cells, total_events: total, generated_at: Date.now() };
  }
  return real;
}
