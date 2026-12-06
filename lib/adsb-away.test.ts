// Run: npx tsx --test lib/adsb-away.test.ts
//
// B34b: tails only the adsb.fi hex list saw are "away" (outside the
// Washington circle) and never count as live.

import { test } from "node:test";
import assert from "node:assert";
import { splitLiveAway } from "./adsb";
import type { NormalizedAc } from "./types";

const ac = (hex: string, src: "fi" | "lol", sources?: ("fi" | "lol")[]): NormalizedAc =>
  ({ hex, src, ...(sources ? { sources } : {}), lat: 44, lon: -116 }) as NormalizedAc;

test("list-only rows are away; circle rows and cross-confirmed rows are live; non-fleet dropped", () => {
  const fleet = new Set(["aaaaaa", "bbbbbb", "cccccc"]);
  const raw = [ac("aaaaaa", "fi"), ac("bbbbbb", "fi"), ac("cccccc", "fi", ["fi", "lol"]), ac("dddddd", "fi")];
  const { live, away } = splitLiveAway(raw, fleet, ["BBBBBB", "cccccc"]);
  assert.deepStrictEqual([...live.keys()].sort(), ["aaaaaa", "cccccc"]);
  assert.deepStrictEqual([...away.keys()], ["bbbbbb"]);
});

test("no list: everything in the fleet is live", () => {
  const { live, away } = splitLiveAway([ac("aaaaaa", "lol")], new Set(["aaaaaa"]), []);
  assert.strictEqual(live.size, 1);
  assert.strictEqual(away.size, 0);
});
