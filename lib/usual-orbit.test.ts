import { test } from "node:test";
import assert from "node:assert/strict";
import { usualOrbits, usualOrbitLine } from "./usual-orbit";
import type { DailyRollup } from "./rollup-core";

type Corr = { label: string; s: number }[];
function doc(day: string, tails: Record<string, Corr[]>): DailyRollup {
  return {
    v: 1,
    day,
    tails: Object.entries(tails).map(([tail, sessions]) => ({
      tail,
      sessions: sessions.map((corridors, i) => ({
        start_ts: i * 1000,
        end_ts: i * 1000 + 500,
        duration_s: 3600,
        max_alt_ft: 1500,
        orbit_s: corridors.reduce((a, c) => a + c.s, 0),
        corridors,
      })),
    })),
  } as unknown as DailyRollup;
}

test("folds labels on one road into one sample per session", () => {
  const u = usualOrbits([
    doc("20261101", {
      N1: [
        [{ label: "I-5 · Fife", s: 600 }, { label: "I-5 · Federal Way", s: 600 }],
        [{ label: "I-5 · Fife", s: 900 }],
        [{ label: "I-5", s: 1500 }],
      ],
    }),
  ]);
  assert.deepEqual(u.byTail.N1!["I-5"], { medianMin: 20, n: 3 });
  assert.equal(usualOrbitLine(u, "N1", "I-5"), "Usually works I-5 for 20 min, over 3 orbits.");
});

test("falls back to every tail, then to nothing", () => {
  const u = usualOrbits([
    doc("20261101", {
      N1: [[{ label: "SR-512 · Parkland", s: 600 }]],
      N2: [[{ label: "SR-512 · Puyallup", s: 1200 }], [{ label: "SR-512", s: 900 }]],
    }),
  ]);
  assert.equal(u.byTail.N1, undefined);
  assert.equal(usualOrbitLine(u, "N1", "SR-512"), "Birds usually work SR-512 for 15 min, over 3 orbits.");
  assert.equal(usualOrbitLine(u, "N1", "I-90"), null);
  assert.equal(usualOrbitLine(u, "N1", null), null);
});

test("skips short passes and sessions without corridor detail", () => {
  const u = usualOrbits([
    doc("20261101", {
      N1: [[{ label: "I-5", s: 30 }], [{ label: "I-5", s: 45 }], [{ label: "I-5", s: 50 }], []],
    }),
  ]);
  assert.deepEqual(u, { byTail: {}, byRoad: {} });
});
