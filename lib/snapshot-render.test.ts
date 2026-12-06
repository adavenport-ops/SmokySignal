// Run: npx tsx --test lib/snapshot-render.test.ts
//
// Page renders show the last good snapshot (bounded age) instead of
// waiting on a regen; the home context line folds a cached grid.

import { test } from "node:test";
import assert from "node:assert/strict";
import { RENDER_STALE_MAX_MS, usableForRender } from "./snapshot";
import { historicalContextFrom, MIN_EVENTS_FOR_CONTEXT } from "./historical-context";
import type { ForecastGrid } from "./predictor";
import type { Snapshot } from "./types";

const NOW = 1_765_000_000_000;
const snap = (ageMs: number, extra: Partial<Snapshot> = {}): Snapshot =>
  ({ fetched_at: NOW - ageMs, source: "adsbfi", aircraft: [], ...extra }) as unknown as Snapshot;

test("usableForRender: fresh enough good snapshots only", () => {
  assert.equal(usableForRender(null, NOW), false);
  assert.equal(usableForRender(snap(0), NOW), true);
  assert.equal(usableForRender(snap(31_000), NOW), true);
  assert.equal(usableForRender(snap(RENDER_STALE_MAX_MS), NOW), true);
  assert.equal(usableForRender(snap(RENDER_STALE_MAX_MS + 1), NOW), false);
});

test("usableForRender: never a degraded or future-dated snapshot", () => {
  assert.equal(usableForRender(snap(1_000, { degraded: true }), NOW), false);
  assert.equal(usableForRender(snap(-5_000), NOW), false);
});

function grid(total: number, cell: { dow: number; hour: number; probability: number; sample_count: number }): ForecastGrid {
  return {
    total_events: total,
    generated_at: NOW,
    cells: [{ ...cell, common_tails: [] }],
  };
}

test("historicalContextFrom: needs enough events and a sampled bucket", () => {
  const at = { dow: 6, hour: 14 };
  const cell = { ...at, probability: 0.7, sample_count: 9 };
  assert.equal(historicalContextFrom(grid(MIN_EVENTS_FOR_CONTEXT - 1, cell), true, at), null);
  assert.equal(historicalContextFrom(grid(40, { ...cell, sample_count: 0 }), true, at), null);
  assert.equal(historicalContextFrom(grid(40, cell), true, { dow: 5, hour: 14 }), null);
  const up = historicalContextFrom(grid(40, cell), true, at);
  assert.equal(up?.copy, "usually up at this hour. 70% of weeks.");
  const down = historicalContextFrom(grid(40, { ...cell, probability: 0.2 }), false, at);
  assert.equal(down?.copy, "quiet hour. usually clear.");
});
