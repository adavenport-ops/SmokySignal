import { test } from "node:test";
import assert from "node:assert/strict";
import {
  foldMonth,
  isMonth,
  monthLabel,
  monthRange,
  monthlySlug,
  operatorLabel,
  renderMonthlyMarkdown,
  type HistoryLike,
} from "./blog-monthly";
import { voiceViolations } from "./blog-weekly";

type PerTail = { tail: string; nickname: string | null; flights: number; airborne_s: number; max_alt_ft: number };

function body(opts: {
  flights: number;
  hours: number;
  perTail: PerTail[];
  sessions?: Array<{ tail: string; operator: string; duration_s: number }>;
  busiestDay?: boolean;
}): HistoryLike {
  return {
    range: { from: "", to: "", days: 30, tz: "America/Los_Angeles", start_ts: 0, end_ts: 0, includes_today: false },
    sessions: (opts.sessions ?? []) as unknown as HistoryLike["sessions"],
    summary: {
      flights: opts.flights,
      airborne_s: opts.hours * 3600,
      tails_flown: opts.perTail.filter((t) => t.flights > 0).length,
      max_alt_ft: 5200,
      points_read: 0,
      vertices: 0,
      tolerance_deg: 0,
      days_with_data: 28,
      busiest_day: opts.busiestDay ? { date: "2026-11-18", airborne_s: 5 * 3600, flights: 4 } : null,
      busiest_hour: opts.busiestDay ? { dow: 3, hour: 10, minutes: 140 } : null,
      per_tail: opts.perTail,
    },
  };
}

const T = (tail: string, flights: number, h: number, nickname: string | null = null): PerTail => ({
  tail,
  nickname,
  flights,
  airborne_s: h * 3600,
  max_alt_ft: 4000,
});

test("month ranges: leap February, December, January rollover", () => {
  assert.deepEqual(monthRange("2026-11"), {
    month: "2026-11", from: "2026-11-01", to: "2026-11-30",
    prevMonth: "2026-10", prevFrom: "2026-10-01", prevTo: "2026-10-31",
  });
  assert.equal(monthRange("2028-02").to, "2028-02-29");
  assert.equal(monthRange("2026-12").to, "2026-12-31");
  assert.equal(monthRange("2027-01").prevMonth, "2026-12");
  assert.equal(monthRange("2027-03").prevTo, "2027-02-28");
  assert.ok(isMonth("2026-11") && !isMonth("2026-13") && !isMonth("2026-1") && !isMonth(undefined));
  assert.equal(monthLabel("2026-11"), "November 2026");
  assert.equal(monthlySlug("2026-11"), "2026-11-monthly-report");
  assert.throws(() => monthRange("2026-00"));
});

test("operator names fold to PD and never carry a banned word", () => {
  assert.equal(operatorLabel("Lakewood Police Department"), "Lakewood PD");
  assert.equal(operatorLabel("Everett Police"), "Everett PD");
  assert.equal(operatorLabel("Washington State Patrol"), "Washington State Patrol");
  assert.equal(operatorLabel("  "), "Unlisted");
  assert.equal(operatorLabel(undefined), "Unlisted");
  assert.deepEqual(voiceViolations(operatorLabel("Oregon Law Enforcement Aviation")), []);
});

const FIXTURE = foldMonth({
  month: "2026-11",
  all: body({
    flights: 120,
    hours: 140.26,
    perTail: [T("N305DK", 30, 40, "Smokey 4"), T("N2446X", 25, 31), T("N9446P", 2, 3), T("N11NEW", 4, 6), T("N0IDLE", 0, 0)],
    sessions: [
      { tail: "N305DK", operator: "WSP", duration_s: 7200 },
      { tail: "N2446X", operator: "WSP", duration_s: 3600 },
      { tail: "N9446P", operator: "Lakewood Police Department", duration_s: 1800 },
    ],
  }),
  smokey: body({ flights: 90, hours: 100, perTail: [T("N305DK", 30, 40)], busiestDay: true }),
  prevAll: body({ flights: 100, hours: 120, perTail: [T("N305DK", 28, 38), T("N2446X", 20, 25), T("N9446P", 3, 4), T("N77OLD", 5, 9)] }),
  prevSmokey: body({ flights: 70, hours: 80, perTail: [] }),
});

test("fold: totals, deltas, ranking, new and idle tails", () => {
  assert.deepEqual(FIXTURE.all, { flights: 120, hours: 140.3, tails: 4, days: 28 });
  assert.deepEqual(FIXTURE.deltas.allFlights, { now: 120, prev: 100, diff: 20 });
  assert.equal(FIXTURE.deltas.allHours.diff, 20.3);
  assert.equal(FIXTURE.deltas.smokeyFlights.diff, 20);
  assert.deepEqual(FIXTURE.busiestTails.map((t) => t.tail), ["N305DK", "N2446X", "N11NEW", "N9446P"]);
  assert.equal(FIXTURE.busiestTails[0]?.name, "Smokey 4");
  assert.deepEqual(FIXTURE.newTails.map((t) => t.tail), ["N11NEW"]);
  assert.deepEqual(FIXTURE.idleTails.map((t) => t.tail), ["N77OLD"]);
  assert.deepEqual(FIXTURE.agencies.map((a) => a.operator), ["WSP", "Lakewood PD"]);
  assert.equal(FIXTURE.agencies[0]?.tails, 2);
  assert.deepEqual(FIXTURE.states, [{ state: "Washington", tails: 4, flights: 120, hours: 140.3 }]);
  assert.equal(FIXTURE.busiestDay?.date, "2026-11-18");
});

test("markdown: frontmatter, sections, links, draft marker, voice clean", () => {
  const md = renderMonthlyMarkdown(FIXTURE, { generatedOn: "2026-12-05", sourceHost: "smokysignal.app" });
  assert.match(md, /^---\ntitle: "November 2026: 120 flights, 140\.3 hours aloft"\ndate: 2026-11-30\n/);
  assert.match(md, /kind: note/);
  assert.match(md, /<!-- DRAFT generated 2026-12-05 from smokysignal\.app\./);
  for (const h of ["## The month in numbers", "## By state", "## Busiest aircraft", "## Busiest agencies", "## Highlights", "## New and quiet tails", "## Method"]) {
    assert.ok(md.includes(h), h);
  }
  assert.match(md, /\| \[Smokey 4 \(N305DK\)\]\(\/plane\/N305DK\) \| 30 \| 40\.0 \|/);
  assert.match(md, /\| Washington \| 4 \| 120 \| 140\.3 \|/);
  assert.match(md, /\| Lakewood PD \|/);
  assert.match(md, /Flew in November 2026, not in October 2026:\*\* \[N11NEW\]/);
  assert.match(md, /Flew in October 2026, not in November 2026:\*\* \[N77OLD\]/);
  const bad = md.split("\n").filter((l) => l !== "---").flatMap((l) => voiceViolations(l));
  assert.deepEqual(bad, []);
});

test("a quiet month says so and still renders the tail sections and method", () => {
  const empty = body({ flights: 0, hours: 0, perTail: [] });
  const stats = foldMonth({ month: "2026-02", all: empty, smokey: empty, prevAll: empty, prevSmokey: empty });
  const md = renderMonthlyMarkdown(stats, { generatedOn: "2026-03-02", sourceHost: "smokysignal.app" });
  assert.match(md, /title: "February 2026: quiet skies"/);
  assert.match(md, /No flights on record this month/);
  assert.match(md, /## Method/);
  assert.ok(!md.includes("## By state"));
  assert.deepEqual(md.split("\n").filter((l) => l !== "---").flatMap((l) => voiceViolations(l)), []);
});
