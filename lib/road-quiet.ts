// Quiet streak on a road page (B52): how many Pacific days since a Smokey
// (mission "police") pass over the corridor, and the longest run of days
// without one inside the digest window. Pure; folded into RoadSummary by
// summarizeRoad(). The window is what the digest reads (30 days), so the
// copy says "in the last 30 days" and never claims more.

import type { Mission } from "./types";

const PT_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const DAY_MS = 86_400_000;

export function ptDay(tsMs: number): string {
  return PT_DATE.format(new Date(tsMs));
}

/** Whole calendar days from date a to date b (YYYY-MM-DD). */
export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

export type RoadQuiet = {
  /** End of the newest Smokey pass in the window, ms; null when none. */
  lastSmokeyMs: number | null;
  /** Pacific calendar days since that pass: 0 = today. Null when none in the window. */
  daysSinceSmokey: number | null;
  /** Longest run of whole Pacific days with no Smokey pass, inside the window (today included). */
  longestQuietDays: number;
};

export function roadQuiet(
  passes: ReadonlyArray<{ mission: Mission; startTs: number; endTs: number }>,
  nowMs: number,
  windowDays: number,
): RoadQuiet {
  const today = ptDay(nowMs);
  const worked = new Set<string>();
  let last: number | null = null;
  const since = nowMs - windowDays * DAY_MS;
  for (const p of passes) {
    if (p.mission !== "police" || p.endTs < since || p.startTs > nowMs) continue;
    worked.add(ptDay(p.startTs));
    worked.add(ptDay(p.endTs));
    if (last == null || p.endTs > last) last = p.endTs;
  }
  let longest = 0;
  let run = 0;
  // Walk the window's calendar days oldest to newest by noon steps, so a
  // DST shift never skips or repeats a date.
  const days: string[] = [];
  for (let i = windowDays - 1; i >= 0; i--) {
    const d = ptDay(nowMs - i * DAY_MS);
    if (days[days.length - 1] !== d) days.push(d);
  }
  if (days[days.length - 1] !== today) days.push(today);
  for (const d of days) {
    if (worked.has(d)) run = 0;
    else run += 1;
    if (run > longest) longest = run;
  }
  return {
    lastSmokeyMs: last,
    daysSinceSmokey: last == null ? null : dayDiff(ptDay(last), today),
    longestQuietDays: longest,
  };
}

/** Big-number line for the tile: "Today", "1 day", "9 days", "30+ days". */
export function quietHeadline(q: RoadQuiet, windowDays: number): string {
  if (q.daysSinceSmokey == null) return `${windowDays}+ days`;
  if (q.daysSinceSmokey === 0) return "Today";
  return `${q.daysSinceSmokey} day${q.daysSinceSmokey === 1 ? "" : "s"}`;
}
