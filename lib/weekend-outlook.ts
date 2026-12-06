// Weekend outlook (B53). Pure: folds daily rollup docs into "how did the
// last eight Saturdays and Sundays go", so /weekend can set expectations
// before a ride. No Redis, no clock reads; lib/weekend-outlook.test.ts
// pins it.
//
// A weekend day counts only when the rollup index has data for it (both
// UTC docs a Pacific day touches, or at least one), so a receiver outage
// is "no data", not "quiet". Today is never counted: it is still being
// written.

import { addDays, ptRangeMs } from "./pt-range";
import { dashedDate, distributeMinutes, ptParts, stitchSessions, type DailyRollup, type RollupSession } from "./rollup-core";

export const WEEKEND_LOOKBACK = 8;
export const WEEKEND_TOP_HOURS = 3;
export const WEEKEND_TOP_ROADS = 3;

export type WeekendDayKind = "sat" | "sun";

export type WeekendDayRecord = {
  date: string; // Pacific YYYY-MM-DD
  hasData: boolean;
  flew: boolean;
  flights: number;
  airborneMin: number;
};

export type WeekendDayOutlook = {
  kind: WeekendDayKind;
  /** The coming Saturday or Sunday (today when today is that day). */
  nextDate: string;
  /** True when nextDate is today (Pacific). */
  isToday: boolean;
  /** True when nextDate is tomorrow (Pacific): Sunday seen from a Saturday. */
  isTomorrow: boolean;
  /** Newest first, at most WEEKEND_LOOKBACK, only days with data. */
  past: WeekendDayRecord[];
  /** Days out of `past.length` that saw at least one flight. */
  flewDays: number;
  /** Mean airborne minutes per counted day. */
  avgMin: number;
  /** Busiest Pacific hours by summed airborne minutes, busiest first. */
  topHours: { hour: number; minutes: number }[];
  /** Roads by summed orbit seconds, busiest first. */
  topRoads: { label: string; minutes: number }[];
};

export type WeekendOutlook = { sat: WeekendDayOutlook; sun: WeekendDayOutlook };

const DOW: Record<WeekendDayKind, number> = { sat: 6, sun: 0 };

/** The coming date (today included) whose Pacific weekday is `dow`. */
export function nextWeekday(todayPt: string, todayDow: number, dow: number): string {
  return addDays(todayPt, (dow - todayDow + 7) % 7);
}

/**
 * The last `n` Pacific dates with weekday `dow`, strictly before today,
 * newest first.
 */
export function pastWeekdays(todayPt: string, todayDow: number, dow: number, n: number): string[] {
  const back = (todayDow - dow + 7) % 7 || 7;
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(addDays(todayPt, -(back + 7 * i)));
  return out;
}

/** UTC rollup keys the outlook needs: every UTC day the candidate dates touch. */
export function utcDaysForWeekend(nowMs: number, lookback = WEEKEND_LOOKBACK): string[] {
  const t = ptParts(nowMs);
  const keys = new Set<string>();
  for (const k of ["sat", "sun"] as const) {
    for (const d of pastWeekdays(t.date, t.dow, DOW[k], lookback)) {
      keys.add(d.replace(/-/g, ""));
      keys.add(addDays(d, 1).replace(/-/g, ""));
    }
  }
  return [...keys].sort();
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function summarizeWeekend(
  docs: DailyRollup[],
  indexDates: string[],
  nowMs: number,
  tails: ReadonlySet<string> | null = null,
  lookback = WEEKEND_LOOKBACK,
): WeekendOutlook {
  const today = ptParts(nowMs);
  const have = new Set(indexDates.map(dashedDate));

  // Stitch every tail's sessions once across all loaded docs.
  const raw = new Map<string, { nickname: string | null; sessions: RollupSession[] }>();
  for (const doc of docs) {
    for (const t of doc.tails) {
      if (tails && !tails.has(t.tail)) continue;
      const e = raw.get(t.tail) ?? { nickname: t.nickname, sessions: [] };
      e.sessions.push(...t.sessions);
      raw.set(t.tail, e);
    }
  }
  const sessions = [...raw].flatMap(([tail, e]) => stitchSessions(tail, e.nickname, e.sessions));

  const build = (kind: WeekendDayKind): WeekendDayOutlook => {
    const dow = DOW[kind];
    const hours = new Array<number>(24).fill(0);
    const roads = new Map<string, number>();
    const past: WeekendDayRecord[] = [];
    for (const date of pastWeekdays(today.date, today.dow, dow, lookback)) {
      // The Pacific day touches the UTC doc of its own date (from 16:00 or
      // 17:00 PT back to midnight) and the next one. Either is enough to
      // call the day observed; a day with neither is skipped.
      const hasData = have.has(date) || have.has(addDays(date, 1));
      if (!hasData) continue;
      const { startMs, endMs } = ptRangeMs(date, date);
      let flights = 0;
      let minutes = 0;
      for (const s of sessions) {
        const a = Math.max(s.start_ts, startMs);
        const b = Math.min(s.end_ts, endMs);
        if (b <= a) continue;
        if (s.start_ts >= startMs && s.start_ts < endMs) flights++;
        distributeMinutes(a, b, (pt, min) => {
          hours[pt.hour]! += min;
          minutes += min;
        });
        // Orbit time by road; clip proportionally when the session spills
        // over midnight.
        const share = s.end_ts > s.start_ts ? (b - a) / (s.end_ts - s.start_ts) : 1;
        for (const c of s.corridors ?? []) {
          roads.set(c.label, (roads.get(c.label) ?? 0) + (c.s * share) / 60);
        }
      }
      past.push({ date, hasData, flew: minutes > 0, flights, airborneMin: round1(minutes) });
    }
    const total = past.reduce((m, d) => m + d.airborneMin, 0);
    return {
      kind,
      nextDate: nextWeekday(today.date, today.dow, dow),
      isToday: today.dow === dow,
      isTomorrow: (today.dow + 1) % 7 === dow,
      past,
      flewDays: past.filter((d) => d.flew).length,
      avgMin: past.length ? round1(total / past.length) : 0,
      topHours: hours
        .map((minutes, hour) => ({ hour, minutes: round1(minutes) }))
        .filter((h) => h.minutes > 0)
        .sort((x, y) => y.minutes - x.minutes || x.hour - y.hour)
        .slice(0, WEEKEND_TOP_HOURS),
      topRoads: [...roads]
        .map(([label, minutes]) => ({ label, minutes: round1(minutes) }))
        .filter((r) => r.minutes >= 1)
        .sort((x, y) => y.minutes - x.minutes || x.label.localeCompare(y.label))
        .slice(0, WEEKEND_TOP_ROADS),
    };
  };

  return { sat: build("sat"), sun: build("sun") };
}

/** "13:00–14:00" for an hour index. */
export function hourSpan(hour: number): string {
  const p = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;
  return `${p(hour)}–${p(hour + 1)}`;
}

/** One-line read for a day: answer first. */
export function weekendHeadline(d: WeekendDayOutlook): string {
  const n = d.past.length;
  const one = d.kind === "sat" ? "Saturday" : "Sunday";
  if (n === 0) return `No ${one}s on record yet.`;
  if (d.flewDays === 0) return n === 1 ? `Quiet last ${one}.` : `Quiet on each of the last ${n} ${one}s.`;
  if (n === 1) return `Smokey flew last ${one}.`;
  return `Smokey flew on ${d.flewDays} of the last ${n} ${one}s.`;
}
