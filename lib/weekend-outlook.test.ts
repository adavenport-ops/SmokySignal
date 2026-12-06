// Run: npx tsx --test lib/weekend-outlook.test.ts
//
// Weekend outlook (B53): last eight Saturdays and Sundays from rollups,
// no-data days skipped, today never counted, hours and roads ranked.

import { test } from "node:test";
import assert from "node:assert";
import {
  hourSpan,
  nextWeekday,
  pastWeekdays,
  summarizeWeekend,
  utcDaysForWeekend,
  weekendHeadline,
} from "./weekend-outlook";
import type { DailyRollup, RollupSession } from "./rollup-core";

function doc(date: string, sessions: RollupSession[], tail = "N305DK"): DailyRollup {
  return {
    v: 1,
    date,
    built_at: 0,
    registry_size: 1,
    sample_count: 10,
    tails: sessions.length
      ? [
          {
            tail,
            nickname: "Smokey 5",
            operator: "WSP",
            role: "police",
            flights: sessions.length,
            airborne_s: sessions.reduce((n, s) => n + s.duration_s, 0),
            max_alt_ft: 3000,
            first_takeoff_ts: sessions[0]!.start_ts,
            last_takeoff_ts: sessions[sessions.length - 1]!.start_ts,
            sessions,
          },
        ]
      : [],
    totals: { flights: 0, airborne_s: 0, max_alt_ft: 0, tails_flown: 0 },
    pt_hour_minutes: new Array(24).fill(0),
  };
}

// PST (UTC-8) in December.
const pt = (date: string, hh: number, mm = 0) => Date.parse(`${date}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00-08:00`);
const sess = (a: number, b: number, corridors?: { label: string; s: number }[]): RollupSession => ({
  start_ts: a,
  end_ts: b,
  duration_s: (b - a) / 1000,
  max_alt_ft: 3000,
  ...(corridors ? { orbit_s: corridors.reduce((n, c) => n + c.s, 0), corridors } : {}),
});

test("date helpers: next and past weekdays around today", () => {
  // 2026-12-09 is a Wednesday (dow 3).
  assert.strictEqual(nextWeekday("2026-12-09", 3, 6), "2026-12-12");
  assert.strictEqual(nextWeekday("2026-12-09", 3, 0), "2026-12-13");
  assert.strictEqual(nextWeekday("2026-12-12", 6, 6), "2026-12-12"); // today is Saturday
  assert.deepStrictEqual(pastWeekdays("2026-12-09", 3, 6, 2), ["2026-12-05", "2026-11-28"]);
  // On a Saturday, the last Saturday is a week ago (today is excluded).
  assert.deepStrictEqual(pastWeekdays("2026-12-12", 6, 6, 1), ["2026-12-05"]);
  assert.strictEqual(hourSpan(13), "13:00–14:00");
  assert.strictEqual(hourSpan(23), "23:00–00:00");
});

test("utcDaysForWeekend covers each weekend day and the UTC day after it", () => {
  const keys = utcDaysForWeekend(pt("2026-12-09", 12), 1);
  assert.deepStrictEqual(keys, ["20261205", "20261206", "20261207"]);
});

test("summarizeWeekend: flown, quiet and no-data days; hours and roads", () => {
  const now = pt("2026-12-09", 12);
  const docs = [
    // Sat 2026-12-05 10:00–11:30 PT = 18:00–19:30 UTC on the 5th.
    doc("20261205", [sess(pt("2026-12-05", 10), pt("2026-12-05", 11, 30), [{ label: "I-5 JBLM", s: 3600 }])]),
    // Sun 2026-12-06 has data but no flights.
    doc("20261206", []),
    doc("20261207", []),
    // Sat 2026-11-28 13:00–14:00 PT.
    doc("20261128", [sess(pt("2026-11-28", 13), pt("2026-11-28", 14), [{ label: "SR 18", s: 1800 }])]),
  ];
  const index = ["20261128", "20261205", "20261206", "20261207"];
  const w = summarizeWeekend(docs, index, now, null, 3);

  assert.strictEqual(w.sat.nextDate, "2026-12-12");
  assert.strictEqual(w.sun.nextDate, "2026-12-13");
  assert.strictEqual(w.sat.isToday, false);
  assert.strictEqual(summarizeWeekend([], [], pt("2026-12-12", 9)).sat.isToday, true);
  // Saturday: Sunday is tomorrow, Saturday is not.
  const onSat = summarizeWeekend([], [], pt("2026-12-12", 9));
  assert.strictEqual(onSat.sun.isTomorrow, true);
  assert.strictEqual(onSat.sat.isTomorrow, false);
  // Friday: Saturday is tomorrow.
  assert.strictEqual(summarizeWeekend([], [], pt("2026-12-11", 9)).sat.isTomorrow, true);
  assert.strictEqual(w.sun.isTomorrow, false);
  // Saturdays: 12-05 flew, 11-28 flew, 11-21 has no data (skipped).
  assert.deepStrictEqual(w.sat.past.map((d) => d.date), ["2026-12-05", "2026-11-28"]);
  assert.strictEqual(w.sat.flewDays, 2);
  assert.strictEqual(w.sat.past[0]!.flights, 1);
  assert.strictEqual(w.sat.past[0]!.airborneMin, 90);
  assert.strictEqual(w.sat.avgMin, 75);
  assert.deepStrictEqual(w.sat.topHours.map((h) => h.hour), [10, 13, 11]);
  assert.deepStrictEqual(w.sat.topRoads, [
    { label: "I-5 JBLM", minutes: 60 },
    { label: "SR 18", minutes: 30 },
  ]);
  // Sundays: 12-06 observed and quiet; 11-29 has no doc for either UTC day.
  assert.deepStrictEqual(w.sun.past.map((d) => [d.date, d.flew]), [["2026-12-06", false]]);
  assert.strictEqual(weekendHeadline(w.sat), "Smokey flew on 2 of the last 2 Saturdays.");
  assert.strictEqual(weekendHeadline(w.sun), "Quiet last Sunday.");
});

test("summarizeWeekend: tail filter and a flight crossing midnight", () => {
  const now = pt("2026-12-09", 12);
  // Fri 23:00 → Sat 01:00 PT: 60 min on Saturday, takeoff on Friday.
  const late = sess(pt("2026-12-04", 23), pt("2026-12-05", 1));
  const docs = [doc("20261205", [late]), doc("20261205", [sess(pt("2026-12-05", 9), pt("2026-12-05", 10))], "N790RJ")];
  const w = summarizeWeekend(docs, ["20261205"], now, new Set(["N305DK"]), 1);
  assert.strictEqual(w.sat.past[0]!.airborneMin, 60);
  assert.strictEqual(w.sat.past[0]!.flights, 0);
  assert.deepStrictEqual(w.sat.topHours.map((h) => h.hour), [0]);
});

test("weekendHeadline with nothing on record", () => {
  const w = summarizeWeekend([], [], pt("2026-12-09", 12));
  assert.strictEqual(weekendHeadline(w.sun), "No Sundays on record yet.");
});
