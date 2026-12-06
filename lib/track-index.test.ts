// Run: npx tsx --test lib/track-index.test.ts
//
// The track-date index behind listTrackKeys(): one keyspace scan folded
// per tail, the days to probe since that scan, and the merge.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_PROBE_DAYS,
  buildTrackDateIndex,
  mergeTrackDates,
  probeDays,
  utcDateKey,
} from "./track-index";
import { trackKey } from "./storage-keys";

test("buildTrackDateIndex folds keys per tail, newest first", () => {
  const idx = buildTrackDateIndex(
    [
      trackKey("N305DK", "20261204"),
      trackKey("N305DK", "20261206"),
      trackKey("N2446X", "20261101"),
      trackKey("N305DK", "20261205"),
      trackKey("N305DK", "20261206"),
    ],
    123,
  );
  assert.equal(idx.builtAt, 123);
  assert.deepEqual(idx.dates.N305DK, ["20261206", "20261205", "20261204"]);
  assert.deepEqual(idx.dates.N2446X, ["20261101"]);
});

test("buildTrackDateIndex skips other regions and odd shapes", () => {
  const idx = buildTrackDateIndex(
    [
      trackKey("N1", "20261201", "spokane"),
      "tracks:N1:2026120",
      "tracks:N1:20261201:extra",
      "spots:20261201:abc",
      trackKey("N1", "20261202"),
    ],
    0,
  );
  assert.deepEqual(idx.dates, { N1: ["20261202"] });
});

test("probeDays covers the day before the scan through today", () => {
  const built = Date.UTC(2026, 11, 6, 3, 0, 0);
  const now = Date.UTC(2026, 11, 6, 9, 30, 0);
  assert.deepEqual(probeDays(built, now), ["20261205", "20261206"]);
});

test("probeDays crosses UTC midnight and month ends", () => {
  const built = Date.UTC(2026, 10, 30, 23, 59, 0);
  const now = Date.UTC(2026, 11, 1, 0, 1, 0);
  assert.deepEqual(probeDays(built, now), ["20261129", "20261130", "20261201"]);
});

test("probeDays gives up past MAX_PROBE_DAYS so the caller rescans", () => {
  const built = Date.UTC(2026, 10, 1, 12);
  const now = built + (MAX_PROBE_DAYS + 1) * 86_400_000;
  assert.equal(probeDays(built, now), null);
  const justInside = built + (MAX_PROBE_DAYS - 2) * 86_400_000;
  assert.equal(probeDays(built, justInside)!.length, MAX_PROBE_DAYS);
});

test("mergeTrackDates unions, dedupes, newest first", () => {
  assert.deepEqual(
    mergeTrackDates(["20261204", "20261203"], ["20261206", "20261204"], []),
    ["20261206", "20261204", "20261203"],
  );
});

test("utcDateKey is the UTC day", () => {
  assert.equal(utcDateKey(Date.UTC(2026, 0, 2, 23, 59)), "20260102");
});
