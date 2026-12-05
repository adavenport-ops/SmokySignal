// Pure core of the monthly data report (scripts/blog-monthly.ts, B44). No
// IO, no clock: the script fetches public /api/history bodies and hands
// them here. lib/blog-monthly.test.ts pins the fold and the markdown.
//
// A DRAFT: the script writes content/blog-drafts/, which the blog does not
// read. A person edits it, then moves it to content/blog/ to publish
// (kind: note). Counts only; no claim about why a number moved.
//
// Voice (design/BRAND.md §3): history, not a forecast, never advice about
// speed. No exclamation marks, no emoji, none of the voice-gate words:
// department names are folded to "PD" and everything is scrubbed.

import type { HistoryBody } from "./history-core";
import { addDays, isPtDate } from "./pt-range";
import { hourWindow, hours1, plural, voiceScrub, yamlString } from "./blog-weekly";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;
const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export type MonthRange = { month: string; from: string; to: string; prevMonth: string; prevFrom: string; prevTo: string };

export function isMonth(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

function prevMonthOf(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

function lastDay(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return addDays(next, -1);
}

/** First and last Pacific day of a month and of the month before it. */
export function monthRange(month: string): MonthRange {
  if (!isMonth(month) || !isPtDate(`${month}-01`)) throw new Error(`bad month ${month}`);
  const prev = prevMonthOf(month);
  return { month, from: `${month}-01`, to: lastDay(month), prevMonth: prev, prevFrom: `${prev}-01`, prevTo: lastDay(prev) };
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export type HistoryLike = Pick<HistoryBody, "range" | "sessions" | "summary">;

export type MonthInput = {
  month: string;
  /** /api/history for the month, no mission filter. */
  all: HistoryLike;
  /** /api/history for the month, mission=police (the Smokey class). */
  smokey: HistoryLike;
  prevAll: HistoryLike;
  prevSmokey: Pick<HistoryBody, "summary">;
};

export type Delta = { now: number; prev: number; diff: number };
export type TailRow = { tail: string; name: string; flights: number; hours: number };
export type AgencyRow = { operator: string; tails: number; flights: number; hours: number };
export type StateRow = { state: string; tails: number; flights: number; hours: number };

export type MonthStats = {
  month: string;
  from: string;
  to: string;
  prevMonth: string;
  all: { flights: number; hours: number; tails: number; days: number };
  smokey: { flights: number; hours: number; tails: number; maxAltFt: number };
  deltas: { allHours: Delta; allFlights: Delta; smokeyHours: Delta; smokeyFlights: Delta };
  states: StateRow[];
  busiestTails: TailRow[];
  agencies: AgencyRow[];
  busiestDay: { date: string; hours: number; flights: number } | null;
  busiestHour: { dow: number; hour: number; minutes: number } | null;
  newTails: TailRow[];
  idleTails: TailRow[];
};

export const TOP_TAILS = 5;
export const TOP_AGENCIES = 6;
export const LIST_CAP = 10;

function delta(now: number, prev: number, digits = 0): Delta {
  const diff = digits ? Number((now - prev).toFixed(digits)) : now - prev;
  return { now, prev, diff };
}

/** "Lakewood Police Department" reads as "Lakewood PD"; anything left over is scrubbed. */
export function operatorLabel(raw: string | null | undefined): string {
  const s = (raw ?? "").trim();
  if (!s) return "Unlisted";
  const folded = s.replace(/\s+Police(?:\s+(?:Department|Dept\.?|Services))?(?=\s|,|$)/gi, " PD");
  return voiceScrub(folded) || "Unlisted";
}

function tailRow(t: { tail: string; nickname: string | null; flights: number; airborne_s: number }): TailRow {
  return { tail: t.tail, name: t.nickname?.trim() || t.tail, flights: t.flights, hours: hours1(t.airborne_s) };
}

export function foldMonth(input: MonthInput): MonthStats {
  const r = monthRange(input.month);
  const a = input.all.summary;
  const s = input.smokey.summary;
  const pa = input.prevAll.summary;
  const ps = input.prevSmokey.summary;

  const byOp = new Map<string, { tails: Set<string>; flights: number; seconds: number }>();
  for (const sess of input.all.sessions) {
    const op = operatorLabel(sess.operator);
    const row = byOp.get(op) ?? { tails: new Set<string>(), flights: 0, seconds: 0 };
    row.tails.add(sess.tail);
    row.flights += 1;
    row.seconds += sess.duration_s;
    byOp.set(op, row);
  }
  const agencies: AgencyRow[] = [...byOp]
    .map(([operator, v]) => ({ operator, tails: v.tails.size, flights: v.flights, hours: hours1(v.seconds) }))
    .sort((x, y) => y.hours - x.hours || y.flights - x.flights || x.operator.localeCompare(y.operator))
    .slice(0, TOP_AGENCIES);

  const thisTails = new Map(a.per_tail.filter((t) => t.flights > 0).map((t) => [t.tail, t]));
  const prevTails = new Map(pa.per_tail.filter((t) => t.flights > 0).map((t) => [t.tail, t]));
  const byHours = (x: TailRow, y: TailRow) => y.hours - x.hours || y.flights - x.flights || x.tail.localeCompare(y.tail);

  return {
    month: input.month,
    from: r.from,
    to: r.to,
    prevMonth: r.prevMonth,
    all: { flights: a.flights, hours: hours1(a.airborne_s), tails: a.tails_flown, days: a.days_with_data },
    smokey: { flights: s.flights, hours: hours1(s.airborne_s), tails: s.tails_flown, maxAltFt: s.max_alt_ft },
    deltas: {
      allHours: delta(hours1(a.airborne_s), hours1(pa.airborne_s), 1),
      allFlights: delta(a.flights, pa.flights),
      smokeyHours: delta(hours1(s.airborne_s), hours1(ps.airborne_s), 1),
      smokeyFlights: delta(s.flights, ps.flights),
    },
    // One region is live today. The table is per state so it grows with
    // the region config (B34), not with this file.
    states: [{ state: "Washington", tails: a.tails_flown, flights: a.flights, hours: hours1(a.airborne_s) }],
    busiestTails: [...thisTails.values()].map(tailRow).sort(byHours).slice(0, TOP_TAILS),
    agencies,
    busiestDay: s.busiest_day
      ? { date: s.busiest_day.date, hours: hours1(s.busiest_day.airborne_s), flights: s.busiest_day.flights }
      : null,
    busiestHour: s.busiest_hour,
    newTails: [...thisTails.values()].filter((t) => !prevTails.has(t.tail)).map(tailRow).sort(byHours).slice(0, LIST_CAP),
    idleTails: [...prevTails.values()].filter((t) => !thisTails.has(t.tail)).map(tailRow).sort(byHours).slice(0, LIST_CAP),
  };
}

function f1(n: number): string {
  return n.toFixed(1);
}

function signed(n: number, digits = 0): string {
  const v = digits ? Number(n.toFixed(digits)) : Math.round(n);
  if (v === 0) return digits ? (0).toFixed(digits) : "0";
  const s = digits ? Math.abs(v).toFixed(digits) : String(Math.abs(v));
  return v > 0 ? `+${s}` : `−${s}`;
}

function calDow(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function tailLink(t: TailRow): string {
  const label = t.name === t.tail ? t.tail : `${t.name} (${t.tail})`;
  return `[${label}](/plane/${t.tail})`;
}

export type MonthlyMeta = { generatedOn: string; sourceHost: string };

export function monthlySlug(month: string): string {
  return `${month}-monthly-report`;
}

export function renderMonthlyMarkdown(stats: MonthStats, meta: MonthlyMeta): string {
  const label = monthLabel(stats.month);
  const prevLabel = monthLabel(stats.prevMonth);
  const quiet = stats.all.flights === 0;
  const title = quiet
    ? `${label}: quiet skies`
    : `${label}: ${plural(stats.all.flights, "flight")}, ${f1(stats.all.hours)} hours aloft`;
  const summary = quiet
    ? `Who flew in ${label}: no flights on record.`
    : `Who flew in ${label}: ${plural(stats.all.flights, "flight")} by ${plural(stats.all.tails, "tracked tail")}, ${f1(stats.all.hours)} hours aloft.`;

  const out: string[] = [
    "---",
    `title: ${yamlString(title)}`,
    `date: ${stats.to}`,
    `summary: ${yamlString(summary)}`,
    `tags: [monthly, stats]`,
    `kind: note`,
    `hero_value: ${yamlString(`${f1(stats.all.hours)} h`)}`,
    `hero_label: ${yamlString(`aloft, every tracked tail, ${label}`)}`,
    `related: [/stats, /forecast, /flights, /data]`,
    "---",
    "",
    `<!-- DRAFT generated ${meta.generatedOn} from ${meta.sourceHost}. Edit, then move to content/blog/ to publish. -->`,
    "",
    `${label}, Pacific time, 24-hour clock. History, not a forecast. Counts come from the public [flight dataset](/data); the method is at the end.`,
    "",
  ];

  if (quiet) {
    out.push("No flights on record this month. Quiet skies, or quiet receivers: low-level coverage can miss aircraft.", "");
  } else {
    const d = stats.deltas;
    out.push(
      "## The month in numbers",
      "",
      `| | ${label} | ${prevLabel} | Change |`,
      "|---|---:|---:|---:|",
      `| Flights, every tracked tail | ${d.allFlights.now} | ${d.allFlights.prev} | ${signed(d.allFlights.diff)} |`,
      `| Hours aloft, every tracked tail | ${f1(d.allHours.now)} | ${f1(d.allHours.prev)} | ${signed(d.allHours.diff, 1)} |`,
      `| Smokey flights | ${d.smokeyFlights.now} | ${d.smokeyFlights.prev} | ${signed(d.smokeyFlights.diff)} |`,
      `| Smokey hours aloft | ${f1(d.smokeyHours.now)} | ${f1(d.smokeyHours.prev)} | ${signed(d.smokeyHours.diff, 1)} |`,
      "",
      "## By state",
      "",
      "| State | Tails flown | Flights | Hours aloft |",
      "|---|---:|---:|---:|",
      ...stats.states.map((x) => `| ${x.state} | ${x.tails} | ${x.flights} | ${f1(x.hours)} |`),
      "",
    );

    if (stats.busiestTails.length > 0) {
      out.push("## Busiest aircraft", "", "| Aircraft | Flights | Hours aloft |", "|---|---:|---:|");
      for (const t of stats.busiestTails) out.push(`| ${tailLink(t)} | ${t.flights} | ${f1(t.hours)} |`);
      out.push("");
    }
    if (stats.agencies.length > 0) {
      out.push("## Busiest agencies", "", "| Agency | Tails | Flights | Hours aloft |", "|---|---:|---:|---:|");
      for (const g of stats.agencies) out.push(`| ${g.operator} | ${g.tails} | ${g.flights} | ${f1(g.hours)} |`);
      out.push("");
    }

    const bullets: string[] = [];
    if (stats.busiestDay) {
      bullets.push(
        `- **Busiest Smokey day:** ${stats.busiestDay.date}, ${f1(stats.busiestDay.hours)} h aloft across ${plural(stats.busiestDay.flights, "flight")}.`,
      );
    }
    if (stats.busiestHour) {
      bullets.push(
        `- **Busiest Smokey hour:** ${DOW_LONG[stats.busiestHour.dow]} ${hourWindow(stats.busiestHour.hour)}, ${Math.round(stats.busiestHour.minutes)} min of Smokey time.`,
      );
    }
    bullets.push(`- **Top altitude, Smokey class:** ${stats.smokey.maxAltFt.toLocaleString("en-US")} ft.`);
    out.push("## Highlights", "", ...bullets, "");
  }

  out.push("## New and quiet tails", "");
  out.push(
    stats.newTails.length > 0
      ? `**Flew in ${label}, not in ${prevLabel}:** ${stats.newTails.map(tailLink).join(", ")}.`
      : `No tail flew in ${label} that did not also fly in ${prevLabel}.`,
    "",
  );
  out.push(
    stats.idleTails.length > 0
      ? `**Flew in ${prevLabel}, not in ${label}:** ${stats.idleTails.map(tailLink).join(", ")}.`
      : `Every tail that flew in ${prevLabel} flew again in ${label}.`,
    "",
    "A tail missing from a month is a count, not a reason: it may be in the hangar, flying low behind a ridge, or out of receiver range.",
    "",
    "## Method",
    "",
    `Flights are sessions of ADS-B position reports from the public networks adsb.fi and adsb.lol, grouped per tail and per Pacific day by the rules in the [flight dataset notes](/data), pulled from ${meta.sourceHost} on ${meta.generatedOn}. Hours are time airborne. "Smokey" is the speed-enforcement class; every other row counts every tail on the registry. Receivers miss low aircraft, so every number here is a floor.`,
    "",
  );
  return out.join("\n");
}
