import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TAKEOVER_COOLDOWN_MS,
  fmtRangeNm,
  shouldTakeover,
  takeoverReadout,
  type TakeoverInput,
} from "./bird-up-takeover";

const base: TakeoverInput = {
  prev: "clear",
  next: "alert",
  leadTail: "N2446X",
  visible: true,
  now: 1_000_000,
  shown: new Map(),
};

test("fires on clear to up while visible", () => {
  assert.equal(shouldTakeover(base), true);
});

test("fires when the feed comes back with a bird up", () => {
  assert.equal(shouldTakeover({ ...base, prev: "feed_down" }), true);
});

test("never on first paint with the bird already up", () => {
  assert.equal(shouldTakeover({ ...base, prev: null }), false);
});

test("never while already up, or on any non-up status", () => {
  assert.equal(shouldTakeover({ ...base, prev: "alert" }), false);
  assert.equal(shouldTakeover({ ...base, next: "clear" }), false);
  assert.equal(shouldTakeover({ ...base, next: "feed_down" }), false);
});

test("never while the page is hidden or without a lead", () => {
  assert.equal(shouldTakeover({ ...base, visible: false }), false);
  assert.equal(shouldTakeover({ ...base, leadTail: null }), false);
});

test("same tail inside the cooldown stays quiet; after it, fires again", () => {
  const shown = new Map([["N2446X", base.now - 60_000]]);
  assert.equal(shouldTakeover({ ...base, shown }), false);
  assert.equal(shouldTakeover({ ...base, shown, leadTail: "N207HB" }), true);
  assert.equal(shouldTakeover({ ...base, shown, now: base.now - 60_000 + TAKEOVER_COOLDOWN_MS }), true);
});

test("range format: one decimal under 10 nm, whole miles beyond, capped", () => {
  assert.equal(fmtRangeNm(0.04), "0.0");
  assert.equal(fmtRangeNm(4.26), "4.3");
  assert.equal(fmtRangeNm(9.94), "9.9");
  assert.equal(fmtRangeNm(9.96), "10");
  assert.equal(fmtRangeNm(12.6), "13");
  assert.equal(fmtRangeNm(4321), "999");
});

test("readout with both fixes gives range, bearing and a compass line", () => {
  // Rider in Tumwater, bird about 10 nm due north.
  const r = takeoverReadout({ lat: 46.97, lon: -122.9 }, { lat: 47.1367, lon: -122.9 });
  assert.equal(r.unit, "NM");
  assert.equal(r.value, "10");
  assert.equal(r.compass, "N");
  assert.ok(r.bearing != null && (r.bearing < 1 || r.bearing > 359));
  assert.equal(r.line, "10 nautical miles north of you.");
});

test("readout without a rider fix or bird position falls back to UP", () => {
  for (const r of [
    takeoverReadout(null, { lat: 47, lon: -122 }),
    takeoverReadout({ lat: 47, lon: -122 }, { lat: null, lon: null }),
    takeoverReadout({ lat: 47, lon: -122 }, null),
  ]) {
    assert.equal(r.value, "UP");
    assert.equal(r.unit, null);
    assert.equal(r.bearing, null);
    assert.match(r.line, /^No fix on you\./);
  }
});
