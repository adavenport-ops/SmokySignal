import { test } from "node:test";
import assert from "node:assert/strict";
import { clockHour, clockWord, nextRideHeading, whereWords, HEADING_MAX_AGE_MS } from "./ride-callouts";
import {
  INITIAL_CALLOUT_STATE as S0,
  MIN_GAP_MS,
  compassWord,
  milesWords,
  noteSpoken,
  parseRepeat,
  planCallout,
  type CalloutBird,
  type CalloutState,
} from "./ride-callouts";

const bird = (miles: number, compass = "N", tail = "N2446X", name = "Smokey 3"): CalloutBird => ({ tail, name, miles, compass });
const MIN = 60_000;

function run(steps: { t: number; b: CalloutBird | null }[], repeat: 0 | 2 | 5 = 2) {
  let st: CalloutState = S0;
  const said: string[] = [];
  for (const s of steps) {
    const p = planCallout(st, s.b, s.t, repeat);
    st = p.state;
    if (p.say) said.push(`${s.t / 1000}s ${p.say}`);
  }
  return said;
}

test("words", () => {
  assert.equal(compassWord("NNE"), "north");
  assert.equal(compassWord("SW"), "southwest");
  assert.equal(milesWords(0.4), "under a mile");
  assert.equal(milesWords(1.2), "1 mile");
  assert.equal(milesWords(3.4), "3 miles");
  assert.equal(parseRepeat("5"), 5);
  assert.equal(parseRepeat("0"), 0);
  assert.equal(parseRepeat(null), 2);
});

test("entry, repeat with trend, clear", () => {
  const said = run([
    { t: 0, b: bird(14) }, // outside: nothing
    { t: 15_000, b: bird(9.6, "NE") }, // entry
    { t: 30_000, b: bird(8) },
    { t: 2 * MIN + 15_000, b: bird(6.2, "NE") }, // repeat, closing
    { t: 4 * MIN + 15_000, b: bird(6.3, "E") }, // holding
    { t: 6 * MIN + 15_000, b: bird(9, "E") }, // opening
    { t: 7 * MIN + 30_000, b: bird(11) }, // between rings: still tracked
    { t: 8 * MIN + 30_000, b: bird(13) }, // clear
  ]);
  assert.deepEqual(said, [
    "15s Smokey 3, 10 miles northeast.",
    "135s Smokey 3, 6 miles northeast, closing.",
    "255s Smokey 3, 6 miles east, holding.",
    "375s Smokey 3, 9 miles east, opening.",
    "510s Smokey 3 clear.",
  ]);
});

test("off: entry and clear only", () => {
  const said = run(
    [
      { t: 0, b: bird(5) },
      { t: 10 * MIN, b: bird(4) },
      { t: 11 * MIN, b: null },
    ],
    0,
  );
  assert.deepEqual(said, ["0s Smokey 3, 5 miles north.", "660s Smokey 3 clear."]);
});

test("never more than once a minute, nothing queued", () => {
  const said = run([
    { t: 0, b: bird(5) },
    { t: 20_000, b: null }, // leaves 20 s later: too soon, held
    { t: 40_000, b: null },
    { t: MIN_GAP_MS, b: null }, // now it can go
    { t: MIN_GAP_MS + 10_000, b: bird(3) }, // back inside 10 s later: held
    { t: 2 * MIN_GAP_MS + 1, b: bird(2.6) },
  ]);
  assert.deepEqual(said, ["0s Smokey 3, 5 miles north.", "60s Smokey 3 clear.", "120.001s Smokey 3, 3 miles north."]);
});

test("a different nearest bird: clear the old one first, then call the new one", () => {
  const said = run([
    { t: 0, b: bird(5, "N") },
    { t: MIN, b: bird(4, "S", "N422CT", "Guardian One") },
    { t: 2 * MIN, b: bird(4, "S", "N422CT", "Guardian One") },
  ]);
  assert.deepEqual(said, ["0s Smokey 3, 5 miles north.", "60s Smokey 3 clear.", "120s Guardian One, 4 miles south."]);
});

test("a status line spoken elsewhere counts toward the gap", () => {
  const st = noteSpoken(S0, 0);
  assert.equal(planCallout(st, bird(5), 30_000, 2).say, null);
  assert.equal(planCallout(st, bird(5), 60_000, 2).say, "Smokey 3, 5 miles north.");
});

test("no exclamation marks, no bare coordinates", () => {
  const said = run([{ t: 0, b: bird(0.2, "WNW") }, { t: 3 * MIN, b: bird(0.1, "W") }, { t: 4 * MIN, b: null }]);
  for (const s of said) {
    assert.doesNotMatch(s, /!|\d+\.\d{3,}/);
  }
  assert.deepEqual(said, ["0s Smokey 3, under a mile west.", "180s Smokey 3, under a mile west, holding.", "240s Smokey 3 clear."]);
});

test("the start line is not cut off: first callout waits a few seconds", async () => {
  const { rideStartState, START_LINE_MS } = await import("./ride-callouts");
  const st = rideStartState(1_000_000);
  assert.equal(planCallout(st, bird(3), 1_000_000 + 1000, 2).say, null);
  assert.equal(planCallout(st, bird(3), 1_000_000 + START_LINE_MS, 2).say, "Smokey 3, 3 miles north.");
});

// ─── B56 clock callouts ──────────────────────────────────────────────

test("clockHour maps relative bearing to the clock", () => {
  assert.equal(clockHour(0, 0), 12);
  assert.equal(clockHour(90, 0), 3);
  assert.equal(clockHour(180, 0), 6);
  assert.equal(clockHour(330, 0), 11);
  assert.equal(clockHour(10, 350), 1); // wraps across north
  assert.equal(clockHour(344, 0), 11);
  assert.equal(clockHour(346, 0), 12);
  assert.equal(clockWord(225, 45), "six o'clock");
});

test("nextRideHeading needs speed and distance, and expires", () => {
  const minMi = 0.03;
  // 0.1 mi in 10 s = 36 mph: valid.
  const h = nextRideHeading(null, { bearingDeg: 90, miles: 0.1, seconds: 10 }, 1000, minMi);
  assert.deepEqual(h, { deg: 90, at: 1000 });
  // Walking pace keeps the old heading while fresh.
  const slow = nextRideHeading(h, { bearingDeg: 200, miles: 0.04, seconds: 30 }, 5000, minMi);
  assert.deepEqual(slow, h);
  // GPS jitter under the distance floor: same.
  assert.deepEqual(nextRideHeading(h, { bearingDeg: 270, miles: 0.005, seconds: 1 }, 6000, minMi), h);
  // Stale: dropped.
  assert.equal(nextRideHeading(h, null, 1000 + HEADING_MAX_AGE_MS + 1, minMi), null);
  // No fix history: null.
  assert.equal(nextRideHeading(null, null, 0, minMi), null);
});

test("whereWords uses the clock with a heading, compass without", () => {
  const bird = { tail: "N1", name: "Smokey 4", miles: 4.2, compass: "NW", bearingDeg: 300 };
  assert.equal(whereWords(bird, 0), "Smokey 4, ten o'clock, 4 miles");
  assert.equal(whereWords(bird, null), "Smokey 4, 4 miles northwest");
  assert.equal(whereWords({ ...bird, bearingDeg: undefined }, 0), "Smokey 4, 4 miles northwest");
});

test("planCallout speaks clock positions when given a heading", () => {
  const bird = { tail: "N1", name: "Smokey 4", miles: 4, compass: "S", bearingDeg: 180 };
  const p = planCallout(S0, bird, 100_000, 2, 0);
  assert.equal(p.say, "Smokey 4, six o'clock, 4 miles.");
});
