// Run: npx tsx --test lib/archive-reconcile.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEDUPE_S, reconcilableDate, reconcileDay } from "./archive-reconcile";
import type { TrackPoint } from "./track-point";

const pt = (ts: number, src?: "fi" | "lol"): TrackPoint => ({
  lat: 47 + ts / 1e6,
  lon: -122,
  alt: 1500,
  spd: 100,
  trk: 90,
  ts,
  ...(src ? { src } : {}),
});

test("fills a gap inside the day, keeps every live point", () => {
  const live = [pt(1000, "fi"), pt(1030, "fi"), /* gap */ pt(1600, "fi")];
  const archive = [1000, 1030, 1060, 1090, 1120, 1600].map((t) => pt(t, "lol"));
  const r = reconcileDay(live, archive);
  assert.equal(r.added, 3);
  assert.equal(r.duplicate, 3);
  assert.deepEqual(r.merged.map((p) => p.ts), [1000, 1030, 1060, 1090, 1120, 1600]);
  // Live points are the same objects, untouched.
  for (const l of live) assert.ok(r.merged.includes(l));
});

test("dedupes within 15 s of a live point, on either side", () => {
  const live = [pt(1000, "fi")];
  const archive = [pt(1000 - DEDUPE_S), pt(1000 + DEDUPE_S), pt(1000 + DEDUPE_S + 1)];
  const r = reconcileDay(live, archive);
  assert.equal(r.added, 1);
  assert.deepEqual(r.merged.map((p) => p.ts), [1000, 1016]);
});

test("a second pass adds nothing", () => {
  const live = [pt(1000, "fi"), pt(2000, "fi")];
  const archive = [1000, 1300, 1330, 1360, 2000].map((t) => pt(t, "lol"));
  const once = reconcileDay(live, archive);
  const twice = reconcileDay(once.merged, archive);
  assert.equal(twice.added, 0);
  assert.equal(twice.merged.length, once.merged.length);
});

test("empty live day takes the whole archive, thinned and ordered", () => {
  const archive = [1090, 1000, 1005, 1060].map((t) => pt(t, "lol"));
  const r = reconcileDay([], archive);
  assert.deepEqual(r.merged.map((p) => p.ts), [1000, 1060, 1090]);
  assert.equal(r.duplicate, 1);
});

test("unordered live input comes out ordered; ties keep live first", () => {
  const a = pt(1500, "fi");
  const r = reconcileDay([pt(2000, "fi"), a], [pt(1500 + 60, "lol")]);
  assert.deepEqual(r.merged.map((p) => p.ts), [1500, 1560, 2000]);
  assert.equal(r.merged[0], a);
});

test("non-finite archive ts is dropped", () => {
  const r = reconcileDay([], [pt(Number.NaN), pt(1000)]);
  assert.equal(r.added, 1);
});

test("only closed UTC days are reconcilable", () => {
  const now = Date.UTC(2026, 11, 5, 8, 0, 0);
  assert.equal(reconcilableDate("2026-12-04", now), true);
  assert.equal(reconcilableDate("2026-12-05", now), false);
  assert.equal(reconcilableDate("2026-12-06", now), false);
  assert.equal(reconcilableDate("12/04/2026", now), false);
});
