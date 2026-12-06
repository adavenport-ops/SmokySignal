import { test } from "node:test";
import assert from "node:assert/strict";
import { headingHome, headingHomeLine, homeField } from "./heading-home";
import { usualFlights, usualLine } from "./usual-flight";
import type { DailyRollup } from "./rollup-core";

// About 10 nm north of KOLM (46.9694, -122.9025), pointing south.
const north = { airborne: true, lat: 47.136, lon: -122.9025, heading: 180, base: "KOLM Olympia" };

test("home field parses the registry base text", () => {
  assert.equal(homeField("KOLM Olympia")?.name, "Olympia Regional");
  assert.equal(homeField("kolm")?.id, "KOLM");
  assert.equal(homeField(""), null);
  assert.equal(homeField("ZZZZ Nowhere"), null);
});

test("sustained descent toward base reads heading home", () => {
  const h = headingHome({ ...north, obs: { vr: -500 } });
  assert.ok(h);
  assert.equal(h!.field.id, "KOLM");
  assert.ok(Math.abs(h!.distanceNm - 10) < 0.3);
  assert.equal(headingHomeLine(h!), "Descending toward Olympia Regional, 10 nm");
});

test("level, climbing, slow descent or wrong way: no cue", () => {
  assert.equal(headingHome({ ...north, obs: { vr: 0 } }), null);
  assert.equal(headingHome({ ...north, obs: { vr: 800 } }), null);
  assert.equal(headingHome({ ...north, obs: { vr: -299 } }), null);
  assert.equal(headingHome({ ...north, heading: 150, obs: { vr: -600 } }), null);
  assert.ok(headingHome({ ...north, heading: 160, obs: { vr: -600 } }));
  assert.equal(headingHome({ ...north, obs: {} }), null);
  assert.equal(headingHome({ ...north, airborne: false, obs: { vr: -600 } }), null);
});

test("geometric rate stands in when baro rate is missing", () => {
  assert.ok(headingHome({ ...north, obs: { vg: -400 } }));
});

test("over the field already: no cue", () => {
  assert.equal(headingHome({ ...north, lat: 46.975, obs: { vr: -600 } }), null);
});

function doc(date: string, tails: Array<[string, number[]]>): DailyRollup {
  return {
    v: 1,
    date,
    built_at: 0,
    registry_size: 0,
    sample_count: 0,
    tails: tails.map(([tail, durs]) => ({
      tail,
      nickname: null,
      operator: "x",
      role: "police",
      flights: durs.length,
      airborne_s: 0,
      max_alt_ft: 0,
      first_takeoff_ts: null,
      last_takeoff_ts: null,
      sessions: durs.map((d) => ({ start_ts: 0, end_ts: d * 1000, duration_s: d, max_alt_ft: 0 })),
    })),
    totals: { flights: 0, airborne_s: 0, max_alt_ft: 0, tails_flown: 0 },
    pt_hour_minutes: [],
  } as DailyRollup;
}

test("usual flight is the median of sorties, short noise dropped, three or more", () => {
  const u = usualFlights([
    doc("20261101", [["N1", [3600, 7800, 120]], ["N2", [3600, 3600]]]),
    doc("20261102", [["N1", [9000]]]),
  ]);
  assert.deepEqual(u.N1, { medianMin: 130, n: 3 });
  assert.equal(u.N2, undefined);
});

test("usual line", () => {
  assert.equal(usualLine({ medianMin: 45, n: 3 }), "Usually up 45 min, over 3 flights");
  assert.equal(usualLine({ medianMin: 130, n: 14 }), "Usually up 2 h 10, over 14 flights");
});
