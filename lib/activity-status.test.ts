// Run: npx tsx --test lib/activity-status.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_DAYS, activityStatus, isListed, lastFlewDate } from "./activity-status";
import { filterAircraft, type AircraftRow } from "./aircraft-list";

const NOW = Date.UTC(2026, 11, 5, 1, 0, 0);
const DAY = 86_400_000;

test("status: up wins, then the 60-day window, then unseen", () => {
  assert.equal(activityStatus({ up: true, last_flew_ts: null }, NOW), "up");
  assert.equal(activityStatus({ up: true, last_flew_ts: NOW - 400 * DAY }, NOW), "up", "any flight makes it active at once");
  assert.equal(activityStatus({ up: false, last_flew_ts: NOW - 59 * DAY }, NOW), "active");
  assert.equal(activityStatus({ up: false, last_flew_ts: NOW - ACTIVE_DAYS * DAY }, NOW), "active", "boundary is inclusive");
  assert.equal(activityStatus({ up: false, last_flew_ts: NOW - ACTIVE_DAYS * DAY - 1 }, NOW), "idle");
  assert.equal(activityStatus({ up: false, last_flew_ts: null }, NOW), "unseen");
  assert.equal(activityStatus({ up: false, last_flew_ts: Number.NaN }, NOW), "unseen");
});

test("listed: up and active only", () => {
  assert.deepEqual((["up", "active", "idle", "unseen"] as const).map(isListed), [true, true, false, false]);
});

test("last flew date is the Pacific calendar day", () => {
  // 2026-12-05 01:00 UTC is 2026-12-04 17:00 PT.
  assert.equal(lastFlewDate(NOW), "2026-12-04");
});

const row = (tail: string, up: boolean, last: number | null): AircraftRow => ({
  tail,
  nickname: null,
  operator: "WSP",
  agency: "Washington State Patrol",
  model: "C206",
  mission: "police",
  last_flew_ts: last,
  flights_30d: 0,
  up,
});

test("filterAircraft hides idle and unseen unless asked, and never hides one that is up", () => {
  const rows = [
    row("N1", false, NOW - 2 * DAY),
    row("N2", false, NOW - 90 * DAY),
    row("N3", false, null),
    row("N4", true, null),
  ];
  const base = { q: "", mission: "all" as const, sort: "tail" as const };
  assert.deepEqual(filterAircraft(rows, { ...base, showIdle: false }, NOW).map((r) => r.tail), ["N1", "N4"]);
  assert.deepEqual(filterAircraft(rows, { ...base, showIdle: true }, NOW).map((r) => r.tail), ["N1", "N2", "N3", "N4"]);
  // Callers that pass no clock keep the old behaviour (everything).
  assert.equal(filterAircraft(rows, base).length, 4);
});
