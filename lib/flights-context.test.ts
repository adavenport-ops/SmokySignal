// Run: npx tsx --test lib/flights-context.test.ts
//
// The /flights summary line never claims distance it cannot measure.

import { test } from "node:test";
import assert from "node:assert/strict";
import { FLIGHTS_NEAR_NM, contextLineText, type ContextLineInput } from "./flights-context";

const base: ContextLineInput = {
  statusKind: "clear",
  airborneCount: 0,
  riderHasFix: true,
  nearestSmokey: null,
  smokeyUnplaced: false,
};
const smokey = (d: number) => ({ plane: { tail: "N2446X", nickname: "Smokey 3" }, distanceNm: d });

test("heads up only for a Smokey-class tail inside the ring", () => {
  const t = contextLineText({ ...base, statusKind: "alert", airborneCount: 1, nearestSmokey: smokey(3.24), nameOf: (p) => p.nickname ?? p.tail });
  assert.deepEqual(t, { text: "Heads up · Smokey 3 3.2nm away", tone: "warn" });
  const far = contextLineText({ ...base, statusKind: "alert", airborneCount: 1, nearestSmokey: smokey(FLIGHTS_NEAR_NM + 0.1) });
  assert.equal(far?.text, `Smokey up · none within ${FLIGHTS_NEAR_NM} nm`);
});

test("no 'not nearby' claim without the rider's fix or with an unplaced Smokey", () => {
  assert.equal(contextLineText({ ...base, statusKind: "alert", airborneCount: 1, riderHasFix: false }), null);
  assert.equal(contextLineText({ ...base, statusKind: "alert", airborneCount: 2, nearestSmokey: smokey(20), smokeyUnplaced: true }), null);
});

test("other aircraft up is not Smokey up", () => {
  assert.deepEqual(contextLineText({ ...base, airborneCount: 2 }), { text: "All clear · only non-patrol aircraft up", tone: "clear" });
  assert.deepEqual(contextLineText(base), { text: "Clear skies", tone: "clear" });
});

test("nothing during a feed outage", () => {
  assert.equal(contextLineText({ ...base, statusKind: "feed_down", airborneCount: 3, nearestSmokey: smokey(1) }), null);
});
