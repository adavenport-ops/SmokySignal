import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PASS_EXPIRE_MS,
  REARM_FACTOR,
  clampNm,
  effectiveRings,
  parseNm,
  parsePassState,
  planProximityTiers,
  proximityCopy,
  type PassState,
} from "./proximity-tiers";

const T0 = 1_800_000_000_000;

function step(state: PassState, d: number, nowMs = T0, aheadNm = 5, closeNm = 2) {
  return planProximityTiers({ candidates: [{ tail: "N305DK", distanceNm: d }], aheadNm, closeNm, state, nowMs });
}

test("a bird flying straight in fires ahead then close, once each", () => {
  let s: PassState = {};
  const tiers: string[] = [];
  for (const d of [9, 6, 4.8, 4, 3, 1.9, 1, 1.5, 2.5, 4]) {
    const r = step(s, d);
    tiers.push(...r.fire.map((f) => f.tier));
    s = r.state;
  }
  assert.deepEqual(tiers, ["ahead", "close"]);
});

test("a bird that appears inside the close ring skips ahead", () => {
  const r = step({}, 1.2);
  assert.deepEqual(r.fire.map((f) => f.tier), ["close"]);
});

test("orbiting on the outer ring edge fires once", () => {
  let s: PassState = {};
  let fires = 0;
  for (const d of [4.9, 5.2, 4.95, 5.6, 4.8, 6.0]) {
    const r = step(s, d);
    fires += r.fire.length;
    s = r.state;
  }
  assert.equal(fires, 1);
});

test("leaving past the re-arm distance starts a new pass", () => {
  let s = step({}, 4).state;
  s = step(s, 5 * REARM_FACTOR + 0.1).state;
  assert.deepEqual(s, {});
  const r = step(s, 4);
  assert.deepEqual(r.fire.map((f) => f.tier), ["ahead"]);
});

test("a pass expires when the bird drops out of the feed", () => {
  const s = step({}, 1).state;
  const held = planProximityTiers({ candidates: [], aheadNm: 5, closeNm: 2, state: s, nowMs: T0 + PASS_EXPIRE_MS });
  assert.ok(held.state.N305DK, "still held at the limit");
  const gone = planProximityTiers({ candidates: [], aheadNm: 5, closeNm: 2, state: s, nowMs: T0 + PASS_EXPIRE_MS + 1 });
  assert.deepEqual(gone.state, {});
});

test("close set above ahead collapses to one tier", () => {
  assert.deepEqual(effectiveRings(3, 8), { ahead: 3, close: 3 });
  const r = step({}, 2.9, T0, 3, 8);
  assert.deepEqual(r.fire.map((f) => f.tier), ["close"]);
});

test("does not mutate the state it was given", () => {
  const s: PassState = { N305DK: { tier: "ahead", lastInsideMs: T0 } };
  const frozen = JSON.stringify(s);
  step(s, 1, T0 + 1000);
  assert.equal(JSON.stringify(s), frozen);
});

test("tracks several tails independently", () => {
  const r = planProximityTiers({
    candidates: [
      { tail: "A", distanceNm: 4 },
      { tail: "B", distanceNm: 1 },
      { tail: "C", distanceNm: 20 },
    ],
    aheadNm: 5,
    closeNm: 2,
    state: {},
    nowMs: T0,
  });
  assert.deepEqual(r.fire.map((f) => `${f.tail}:${f.tier}`), ["A:ahead", "B:close"]);
  assert.deepEqual(Object.keys(r.state).sort(), ["A", "B"]);
});

test("parseNm and clampNm keep distances in range", () => {
  assert.equal(parseNm(null, 5), 5);
  assert.equal(parseNm("0", 5), 5);
  assert.equal(parseNm("51", 5), 5);
  assert.equal(parseNm("junk", 2), 2);
  assert.equal(parseNm("3", 5), 3);
  assert.equal(clampNm(0.2), 1);
  assert.equal(clampNm(80), 50);
  assert.equal(clampNm(2.6), 3);
});

test("parsePassState drops malformed entries", () => {
  assert.deepEqual(parsePassState("not json"), {});
  assert.deepEqual(parsePassState("[1,2]"), {});
  assert.deepEqual(
    parsePassState(JSON.stringify({ A: { tier: "close", lastInsideMs: 5 }, B: { tier: "far", lastInsideMs: 5 }, C: 3 })),
    { A: { tier: "close", lastInsideMs: 5 } },
  );
});

test("copy differs per tier and keeps the voice rules", () => {
  const ahead = proximityCopy({ name: "Smokey 4", tier: "ahead", distanceNm: 4.84, wsp: true });
  assert.deepEqual(ahead, {
    title: "Smokey 4 in the area",
    body: "4.8 nm out.",
    speech: "Heads up. Smokey 4 in the area. 4.8 nm out.",
    earcon: "ahead",
  });
  const close = proximityCopy({ name: "Smokey 4", tier: "close", distanceNm: 1.62, wsp: true });
  assert.equal(close.title, "Smokey 4 close");
  assert.equal(close.body, "1.6 nm out. Watching.");
  assert.equal(close.earcon, "near");
  const heli = proximityCopy({ name: "Guardian 2", tier: "close", distanceNm: 1, wsp: false });
  assert.equal(heli.body, "1.0 nm out.");
  for (const c of [ahead, close, heli]) {
    assert.ok(!/[!]/.test(c.title + c.body + c.speech));
  }
});
