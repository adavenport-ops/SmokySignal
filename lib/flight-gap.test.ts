// Run: npx tsx --test lib/flight-gap.test.ts
//
// Pins the B29 gap rule: a receiver gap stays inside one flight, a fuel
// stop or a landing splits it, and sessionsFromDay plus the rollup stitch
// both follow it.

import { test } from "node:test";
import assert from "node:assert";
import {
  MAX_BRIDGE_MS,
  bridgeLegs,
  SESSION_GAP_MS,
  gapDistanceNm,
  staysOneFlight,
  type GapEdge,
} from "./flight-gap";
import { sessionsFromDay } from "./flights";
import { buildRollupDoc, stitchSessions } from "./rollup-core";
import type { TrackPoint } from "./tracks";
import type { FleetEntry } from "./types";

const MIN = 60_000;
const OLY: GapEdge = { lat: 46.9694, lon: -122.9025, alt: 300 };

function at(lat: number, lon: number, alt: number | null, spd: number | null = null): GapEdge {
  return { lat, lon, alt, spd };
}

test("gapDistanceNm: one degree of latitude is 60 nm", () => {
  assert.ok(Math.abs(gapDistanceNm(at(47, -122, 0), at(48, -122, 0)) - 60) < 0.2);
});

test("up to 5 min is always one flight, over 30 min always two", () => {
  assert.equal(staysOneFlight(OLY, OLY, SESSION_GAP_MS), true);
  const high = at(47.2, -122.4, 9_000);
  assert.equal(staysOneFlight(high, high, MAX_BRIDGE_MS + 1), false);
});

test("receiver gap at altitude: 12 min orbiting at 2,400 ft stays one flight", () => {
  const a = at(47.85, -122.2, 2_400, 90);
  const b = at(47.851, -122.201, 2_350, 88);
  assert.equal(staysOneFlight(a, b, 12 * MIN), true);
});

test("receiver gap down low: 13 nm in 8 min at 600 ft could not include a stop", () => {
  // N741C, 2026-10: 600 ft, then 975 ft 14 nm on, 8 minutes later.
  const a = at(47.0, -122.5, 600, 110);
  const b = at(47.2, -122.6, 975, 105);
  assert.equal(staysOneFlight(a, b, 8 * MIN), true);
});

test("fuel stop: down to the field, 15 min, back up from the same spot is two flights", () => {
  const down = at(46.9694, -122.9025, 250, 65);
  const up = at(46.972, -122.905, 350, 70);
  assert.equal(staysOneFlight(down, up, 15 * MIN), false);
});

test("a low gap with an unknown altitude never counts as staying up", () => {
  assert.equal(staysOneFlight(at(47, -122, null), at(47, -122, 3_000), 10 * MIN), false);
});

test("no speed reported: 60 kt is assumed, so 6 nm in 8 min is one flight, 1 nm is a stop", () => {
  // 6 nm at 60 kt = 6 min flying, 2 min unaccounted for: one flight.
  // 1 nm = 1 min flying, 7 min unaccounted for: room to land, so a stop.
  assert.equal(staysOneFlight(at(47, -122, 400), at(47.1, -122, 400), 8 * MIN), true);
  assert.equal(staysOneFlight(at(47, -122, 400), at(47.0167, -122, 400), 8 * MIN), false);
});

// ─── sessionsFromDay and the rollup follow the rule ──────────────────

const ENTRY = { tail: "N305DK", nickname: "Smokey 5" } as FleetEntry;

/** Samples every 30 s from t0 for `minutes`, at a fixed spot and altitude. */
function run(t0Ms: number, minutes: number, alt: number, lat = 47.2, lon = -122.4): TrackPoint[] {
  const out: TrackPoint[] = [];
  for (let t = 0; t <= minutes * 60; t += 30) {
    out.push({ lat, lon, alt, spd: 90, trk: 0, ts: Math.floor(t0Ms / 1000) + t });
  }
  return out;
}

test("sessionsFromDay: a 10 min receiver gap at 3,000 ft is one flight", () => {
  const t0 = Date.UTC(2026, 10, 25, 18, 0);
  const pts = [...run(t0, 20, 3_000), ...run(t0 + 30 * MIN, 20, 3_000)];
  const s = sessionsFromDay(ENTRY, "20261125", pts);
  assert.equal(s.length, 1);
  assert.equal(s[0]!.duration_s, 50 * 60);
});

test("sessionsFromDay: a 20 min stop at 200 ft is two flights", () => {
  const t0 = Date.UTC(2026, 10, 25, 18, 0);
  const pts = [...run(t0, 20, 200), ...run(t0 + 40 * MIN, 20, 200)];
  assert.equal(sessionsFromDay(ENTRY, "20261125", pts).length, 2);
});

test("rollup docs keep each session's end samples", () => {
  const t0 = Date.UTC(2026, 10, 25, 18, 0);
  const doc = buildRollupDoc("20261125", [{ entry: ENTRY, samples: run(t0, 20, 3_000, 47.21234, -122.45678) }], 0);
  const ends = doc.tails[0]!.sessions[0]!.ends!;
  assert.deepEqual(ends.s, { lat: 47.2123, lon: -122.4568, alt: 3_000, spd: 90 });
  assert.equal(ends.e.alt, 3_000);
});

test("stitchSessions: a receiver gap across 00:00 UTC joins when both halves carry ends", () => {
  const midnight = Date.UTC(2026, 10, 26, 0, 0);
  const up = { lat: 47.2, lon: -122.4, alt: 3_000 };
  const a = { start_ts: midnight - 40 * MIN, end_ts: midnight - 5 * MIN, duration_s: 35 * 60, max_alt_ft: 3_000, ends: { s: up, e: up } };
  const b = { start_ts: midnight + 6 * MIN, end_ts: midnight + 30 * MIN, duration_s: 24 * 60, max_alt_ft: 3_200, ends: { s: up, e: { ...up, alt: 800 } } };
  const s = stitchSessions("N305DK", null, [b, a]);
  assert.equal(s.length, 1);
  assert.equal(s[0]!.duration_s, 70 * 60);
  assert.equal(s[0]!.ends!.e.alt, 800);
});

test("stitchSessions: docs without ends keep the 5 min rule", () => {
  const midnight = Date.UTC(2026, 10, 26, 0, 0);
  const a = { start_ts: midnight - 40 * MIN, end_ts: midnight - 5 * MIN, duration_s: 35 * 60, max_alt_ft: 3_000 };
  const b = { start_ts: midnight + 6 * MIN, end_ts: midnight + 30 * MIN, duration_s: 24 * 60, max_alt_ft: 3_200 };
  assert.equal(stitchSessions("N305DK", null, [a, b]).length, 2);
});

test("bridgeLegs: a receiver gap folds, a stop does not", () => {
  const up = at(47.2, -122.4, 3_000);
  const low = at(46.97, -122.9, 200);
  const legs = [
    { start_ts: 0, end_ts: 20 * MIN, first: low, last: up },
    { start_ts: 30 * MIN, end_ts: 60 * MIN, first: up, last: low },
    { start_ts: 80 * MIN, end_ts: 100 * MIN, first: low, last: low },
  ];
  assert.deepEqual(bridgeLegs(legs), { flights: 2, bridged: 1 });
});
