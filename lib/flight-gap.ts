// When does a gap in a tail's airborne samples end one flight and start
// the next? Pure: no Redis, no clock. Used by sessionsFromDay
// (lib/flights.ts), the rollup's 00:00 UTC stitch (lib/rollup-core.ts) and
// the B29 audit (scripts/flight-split-audit.ts).
//
// Tracks only hold airborne samples, so a gap means one of two things: the
// aircraft landed, or the receivers lost it (low over hills, out over the
// water). Before B29 any gap over 5 minutes split the flight, so a plane
// that ducked out of coverage for eight minutes became two or three
// flights. `npm run flights:audit` on public /api/history (2026-12-05):
// archive days 2026-10-14..11-18 go from 539 to at least 446 flights
// (-17% at most), live days 2026-11-19..12-02 from 123 to at least 107
// (-13% at most); the audit assumes 60 kt, prod uses edge speeds.
//
// Known limit: altitudes are barometric, not above ground. A short stop at
// a field above 1,500 ft (Spokane, Pullman) whose last and first heard
// samples are both above 1,500 ft would read as one flight.

/** The two fields of a track sample the rule reads. */
export type GapEdge = {
  lat: number;
  lon: number;
  /** Barometric altitude, ft. */
  alt: number | null;
  /** Ground speed, kt. */
  spd?: number | null;
};

/**
 * Public wording of the rule, shared by /stats, /forecast, /data and the
 * wrap. Rollup docs built before 2026-12-05 keep the old cut (any gap over
 * 5 minutes), and the copy says so.
 */
export const FLIGHT_RULE_COPY =
  "A flight is a run of position reports. A gap over 5 minutes ends it unless the aircraft stayed high or kept moving (days before 2026-12-05 split at any 5 minute gap), so a long dropout can still split one sortie in two.";

/** Any gap up to this long stays inside one flight. */
export const SESSION_GAP_MS = 5 * 60 * 1000;
/** Any gap longer than this always starts a new flight. */
export const MAX_BRIDGE_MS = 30 * 60 * 1000;
/** Both sides of the gap at or above this barometric altitude: it never came down. */
export const STAYED_UP_FT = 1_500;
/**
 * The altitude test alone bridges gaps up to this long. Longer, a plane
 * last heard high could have landed out of coverage and climbed back, so
 * the distance test has to pass too.
 */
export const STAYED_UP_MAX_MS = 15 * 60 * 1000;
/** Ground speed assumed when neither edge reports one (and the floor when they do). */
export const ASSUMED_KT = 60;

const NM_PER_RAD = 3_440.065;

/** Great-circle distance between two edges, nautical miles. */
export function gapDistanceNm(a: GapEdge, b: GapEdge): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * NM_PER_RAD * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * True when the gap between `prev` (last sample before it) and `next`
 * (first sample after it) is a receiver gap inside one flight, false when
 * it ends the flight (a landing, a fuel stop, or simply too long to know).
 *
 * - up to 5 min: one flight (unchanged from before B29);
 * - over 30 min: two flights;
 * - between: one flight when the gap is up to 15 min and both sides are at
 *   or above 1,500 ft, or when flying from `prev` to `next` at the faster
 *   edge ground speed (never below 60 kt) leaves no more than 5 minutes
 *   unaccounted for, so there was no time to land and take off again.
 *   Otherwise two flights.
 */
export function staysOneFlight(prev: GapEdge, next: GapEdge, gapMs: number): boolean {
  if (gapMs <= SESSION_GAP_MS) return true;
  if (gapMs > MAX_BRIDGE_MS) return false;
  if (
    gapMs <= STAYED_UP_MAX_MS &&
    typeof prev.alt === "number" &&
    typeof next.alt === "number" &&
    prev.alt >= STAYED_UP_FT &&
    next.alt >= STAYED_UP_FT
  ) {
    return true;
  }
  const kt = Math.max(ASSUMED_KT, prev.spd ?? 0, next.spd ?? 0);
  const flyingMs = (gapDistanceNm(prev, next) / kt) * 3_600_000;
  return gapMs - flyingMs <= SESSION_GAP_MS;
}

/** One already-cut session, by its first and last sample. */
export type GapLeg = { start_ts: number; end_ts: number; first: GapEdge; last: GapEdge };

/**
 * Fold a tail's sessions (any order) into flights with staysOneFlight.
 * Returns how many flights remain and how many gaps were bridged. Used by
 * the B29 audit on public /api/history sessions.
 */
export function bridgeLegs(legs: ReadonlyArray<GapLeg>): { flights: number; bridged: number } {
  const sorted = [...legs].sort((a, b) => a.start_ts - b.start_ts);
  let flights = 0;
  let bridged = 0;
  let prev: GapLeg | null = null;
  for (const leg of sorted) {
    if (prev && staysOneFlight(prev.last, leg.first, leg.start_ts - prev.end_ts)) bridged++;
    else flights++;
    if (!prev || leg.end_ts >= prev.end_ts) prev = leg;
  }
  return { flights, bridged };
}
