import { test } from "node:test";
import assert from "node:assert/strict";
import { dayDiff, ptDay, quietHeadline, roadQuiet } from "./road-quiet";

// 2026-12-05 20:00 PT = 2026-12-06T04:00Z
const NOW = Date.parse("2026-12-06T04:00:00Z");
const at = (iso: string) => Date.parse(iso);
const pass = (iso: string, mission: "police" | "sar" = "police") => ({ mission, startTs: at(iso), endTs: at(iso) + 20 * 60_000 });

test("ptDay and dayDiff use the Pacific calendar", () => {
  assert.equal(ptDay(NOW), "2026-12-05");
  assert.equal(ptDay(at("2026-12-05T07:59:00Z")), "2026-12-04");
  assert.equal(dayDiff("2026-11-29", "2026-12-05"), 6);
});

test("days since the last Smokey pass, other missions ignored", () => {
  const q = roadQuiet([pass("2026-11-29T18:00:00Z"), pass("2026-12-04T18:00:00Z", "sar")], NOW, 30);
  assert.equal(q.daysSinceSmokey, 6);
  assert.equal(quietHeadline(q, 30), "6 days");
});

test("a pass today reads Today, and none reads 30+", () => {
  assert.equal(quietHeadline(roadQuiet([pass("2026-12-05T20:00:00Z")], NOW, 30), 30), "Today");
  const none = roadQuiet([], NOW, 30);
  assert.equal(none.daysSinceSmokey, null);
  assert.equal(none.longestQuietDays, 30);
  assert.equal(quietHeadline(none, 30), "30+ days");
  assert.equal(quietHeadline(roadQuiet([pass("2026-12-04T20:00:00Z")], NOW, 30), 30), "1 day");
});

test("longest quiet run counts whole days between passes", () => {
  // Passes on 11-10, 11-20 and 12-03 (PT). Window 30 days ends 12-05.
  const q = roadQuiet(
    [pass("2026-11-10T20:00:00Z"), pass("2026-11-20T20:00:00Z"), pass("2026-12-03T20:00:00Z")],
    NOW,
    30,
  );
  // 11-21 .. 12-02 = 12 days quiet.
  assert.equal(q.longestQuietDays, 12);
  assert.equal(q.daysSinceSmokey, 2);
});

test("passes outside the window do not count", () => {
  const q = roadQuiet([pass("2026-10-01T20:00:00Z")], NOW, 30);
  assert.equal(q.daysSinceSmokey, null);
});
