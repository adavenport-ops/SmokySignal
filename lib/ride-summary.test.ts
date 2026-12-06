import { test } from "node:test";
import assert from "node:assert/strict";
import { foldRideSample, ptClock, rideDuration, rideSummaryView, startRideSummary } from "./ride-summary";
import type { Camera } from "./cameras";

const T0 = Date.parse("2026-12-05T22:00:00Z"); // 14:00 PT
const MIN = 60_000;

test("duration copy", () => {
  assert.equal(rideDuration(48 * MIN), "48 min");
  assert.equal(rideDuration(102 * MIN), "1 h 42");
  assert.equal(ptClock(T0), "14:00");
});

test("distance ignores jitter and bad jumps", () => {
  let s = startRideSummary(T0);
  s = foldRideSample(s, { nowMs: T0, rider: { lat: 47.0, lon: -122.0 }, birds: [] });
  s = foldRideSample(s, { nowMs: T0 + MIN, rider: { lat: 47.0001, lon: -122.0 }, birds: [] }); // ~7 m jitter
  s = foldRideSample(s, { nowMs: T0 + 2 * MIN, rider: { lat: 47.1, lon: -122.0 }, birds: [] }); // ~6.9 mi
  assert.ok(Math.abs(s.miles) < 0.001, "jitter skipped, 6.9 mi jump treated as a bad fix");
  s = foldRideSample(s, { nowMs: T0 + 3 * MIN, rider: { lat: 47.12, lon: -122.0 }, birds: [] }); // ~1.4 mi
  assert.ok(s.miles > 1.3 && s.miles < 1.5, String(s.miles));
});

test("birds: time up across sightings, closest approach and when", () => {
  let s = startRideSummary(T0);
  const rider = { lat: 47.0, lon: -122.0 };
  for (let i = 0; i <= 10; i++) {
    s = foldRideSample(s, {
      nowMs: T0 + i * MIN,
      rider,
      birds: [{ tail: "N305DK", name: "Smokey 4", lat: 47.0 + (i === 6 ? 0.03 : 0.1), lon: -122.0 }],
    });
  }
  const v = rideSummaryView(s, T0 + 60 * MIN);
  assert.equal(v.headline, "RIDE · 1 h 00");
  assert.equal(v.birds.length, 1);
  assert.equal(v.birds[0], "Smokey 4 · up 10 min of it · closest 2 mi at 14:06");
  assert.equal(v.cameras, null, "no camera line when cameras were never loaded");
});

test("a long gap does not count as time up", () => {
  let s = startRideSummary(T0);
  const b = [{ tail: "A", name: "A", lat: null, lon: null }];
  s = foldRideSample(s, { nowMs: T0, rider: null, birds: b });
  s = foldRideSample(s, { nowMs: T0 + 30 * MIN, rider: null, birds: b });
  assert.equal(s.birds.A?.upMs, 0);
  assert.equal(rideSummaryView(s, T0 + 31 * MIN).birds[0], "A · up briefly");
});

test("cameras passed, plate readers never counted", () => {
  const cams: Camera[] = [
    { id: "n1", kind: "speed", lat: 47.0005, lon: -122.0 },
    { id: "n2", kind: "red_light", lat: 47.0, lon: -122.0008 },
    { id: "n3", kind: "alpr", lat: 47.0, lon: -122.0 },
    { id: "n4", kind: "speed", lat: 47.2, lon: -122.0 },
  ];
  let s = startRideSummary(T0);
  s = foldRideSample(s, { nowMs: T0, rider: { lat: 47.0, lon: -122.0 }, birds: [], cameras: cams });
  s = foldRideSample(s, { nowMs: T0 + MIN, rider: { lat: 47.0, lon: -122.0 }, birds: [], cameras: cams });
  assert.equal(rideSummaryView(s, T0 + 2 * MIN).cameras, "Cameras passed: 1 speed, 1 red-light");
  const quiet = foldRideSample(startRideSummary(T0), { nowMs: T0, rider: { lat: 46, lon: -121 }, birds: [], cameras: cams });
  assert.equal(rideSummaryView(quiet, T0 + MIN).cameras, "No mapped speed or red-light cameras on your route.");
});

test("copy keeps the voice rules", () => {
  let s = startRideSummary(T0);
  s = foldRideSample(s, { nowMs: T0, rider: { lat: 47, lon: -122 }, birds: [{ tail: "A", name: "Smokey 2", lat: 47.01, lon: -122 }] });
  const v = rideSummaryView(s, T0 + 5 * MIN);
  const all = [v.headline, ...v.birds, v.cameras ?? ""].join(" ");
  assert.ok(!/!/.test(all));
  assert.ok(!/\b(police|cop|evade)\b/i.test(all));
});
