// Run: npx tsx --test lib/push/weekend-push.test.ts
//
// Friday weekend push (B55): the send window, the id, opt-in audience and
// copy within the announcement limits and brand voice.

import { test } from "node:test";
import assert from "node:assert";
import {
  wantsWeekendPush,
  weekendAnnouncementId,
  weekendPushCopy,
  weekendPushWindow,
} from "./weekend-push";
import { ANNOUNCE_ID_RE, BODY_MAX, voiceProblems } from "./announce";
import type { WeekendDayOutlook } from "../weekend-outlook";
import { validatePrefsInput } from "./validate";

const pst = (s: string) => Date.parse(`${s}-08:00`);

test("window: Friday 18:00 to 21:00 Pacific only", () => {
  assert.strictEqual(weekendPushWindow(pst("2026-12-11T18:00:00")), "2026-12-11");
  assert.strictEqual(weekendPushWindow(pst("2026-12-11T20:59:00")), "2026-12-11");
  assert.strictEqual(weekendPushWindow(pst("2026-12-11T17:59:00")), null);
  assert.strictEqual(weekendPushWindow(pst("2026-12-11T21:00:00")), null);
  assert.strictEqual(weekendPushWindow(pst("2026-12-12T18:30:00")), null); // Saturday
  // PDT: 2026-07-10 is a Friday; 18:30 PDT = 01:30 UTC Saturday.
  assert.strictEqual(weekendPushWindow(Date.parse("2026-07-11T01:30:00Z")), "2026-07-10");
});

test("id fits the announcement id rule; one per Friday", () => {
  assert.match(weekendAnnouncementId("2026-12-11"), ANNOUNCE_ID_RE);
});

test("audience is opt-in only", () => {
  const base = { id: "x", sub: { endpoint: "e" }, savedAt: 0 };
  const prefs = { tier: "alert_only" as const, zones: "any" as const, quiet_start_h: 23, quiet_end_h: 6, tz: "UTC" };
  assert.strictEqual(wantsWeekendPush({ ...base, prefs }), false);
  assert.strictEqual(wantsWeekendPush({ ...base, prefs: { ...prefs, weekend: true } }), true);
});

function day(kind: "sat" | "sun", flew: number, n: number, hour?: number): WeekendDayOutlook {
  return {
    kind,
    nextDate: "2026-12-12",
    isToday: false,
    isTomorrow: false,
    past: Array.from({ length: n }, (_, i) => ({ date: `2026-11-${10 + i}`, hasData: true, flew: i < flew, flights: 0, airborneMin: 0 })),
    flewDays: flew,
    avgMin: 0,
    topHours: hour === undefined ? [] : [{ hour, minutes: 60 }],
    topRoads: [],
  };
}

test("copy: counts, busiest hour in 24-hour time, voice clean, within limits", () => {
  const c = weekendPushCopy({ sat: day("sat", 7, 8, 13), sun: day("sun", 0, 8) });
  assert.strictEqual(c.title, "Weekend outlook");
  assert.strictEqual(c.body, "Sat: up 7 of the last 8, busiest 13:00. Sun: up 0 of the last 8. History, not a promise.");
  assert.ok(c.body.length <= BODY_MAX);
  assert.deepStrictEqual(voiceProblems(c.title + " " + c.body), []);
  const empty = weekendPushCopy({ sat: day("sat", 0, 0), sun: day("sun", 0, 0) });
  assert.match(empty.body, /no data yet/);
});

test("prefs validation accepts a boolean weekend flag only", () => {
  const ok = validatePrefsInput({ weekend: true });
  assert.ok(ok.ok && ok.prefs.weekend === true);
  assert.strictEqual(validatePrefsInput({ weekend: "yes" }).ok, false);
});
