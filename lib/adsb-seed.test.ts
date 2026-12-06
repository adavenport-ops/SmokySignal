import { test } from "node:test";
import assert from "node:assert/strict";
import { resetSeenForTest, seedSeenFromSnapshot } from "./adsb";
import type { Aircraft } from "./types";

test("seeds time aloft once from the last good snapshot", () => {
  resetSeenForTest();
  const aircraft = [
    { tail: "N1", icao24: "A1B2C3", airborne: true, time_aloft_min: 40 },
    { tail: "N2", icao24: "a00002", airborne: false },
    { tail: "N3", airborne: true, time_aloft_min: 5 },
  ] as unknown as Aircraft[];
  assert.equal(seedSeenFromSnapshot({ fetched_at: 1_000_000_000, aircraft }), 1);
  // Second call is a no-op: the map is warm.
  assert.equal(seedSeenFromSnapshot({ fetched_at: 1_000_000_000, aircraft }), 0);
  assert.equal(seedSeenFromSnapshot(null), 0);
  resetSeenForTest();
});
