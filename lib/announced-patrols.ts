// Announced emphasis patrols (B60). Pure and client-safe: the entries
// come from data/announced-patrols.json, which a person fills from public
// WSP and WTSC releases. /weekend and home show any entry live in the
// next ANNOUNCED_WINDOW_DAYS; expired entries drop off on their own.
// lib/announced-patrols.test.ts validates the shipped file.

import raw from "../data/announced-patrols.json";
import { addDays } from "./pt-range";
import type { Focus } from "./agency-watch/extract";

export const ANNOUNCED_WINDOW_DAYS = 7;

export type AnnouncedPatrol = {
  id: string;
  agency: string;
  title: string;
  /** Pacific YYYY-MM-DD, inclusive. */
  start: string;
  end: string;
  roads: string[];
  counties: string[];
  /** True only when the release names the aviation unit or aircraft. */
  aircraft: boolean;
  source: string;
  published: string;
  /** Agencies across the state (feed entries; the file always names a place). */
  statewide?: boolean;
  /** What the release says the patrol looks for (feed entries). */
  focus?: Focus[];
  /** "file": hand-filled in data/announced-patrols.json. "feed": the daily agency watch (lib/agency-watch/). */
  origin?: "file" | "feed";
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validDate(s: unknown): s is string {
  return typeof s === "string" && DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));
}

/** Problems with the file, empty when it is good. */
export function validateAnnouncedPatrols(data: unknown): string[] {
  const errs: string[] = [];
  const list = (data as { patrols?: unknown })?.patrols;
  if (!Array.isArray(list)) return ["patrols must be an array"];
  const ids = new Set<string>();
  list.forEach((p: Record<string, unknown>, i) => {
    const at = `patrols[${i}]${typeof p?.id === "string" ? ` (${p.id})` : ""}`;
    for (const k of ["id", "agency", "title", "source"] as const) {
      if (typeof p?.[k] !== "string" || !(p[k] as string).trim()) errs.push(`${at}: ${k} missing`);
    }
    if (typeof p?.id === "string") {
      if (ids.has(p.id)) errs.push(`${at}: duplicate id`);
      ids.add(p.id);
    }
    for (const k of ["start", "end", "published"] as const) {
      if (!validDate(p?.[k])) errs.push(`${at}: ${k} must be YYYY-MM-DD`);
    }
    if (validDate(p?.start) && validDate(p?.end) && p.end < p.start) errs.push(`${at}: end before start`);
    if (validDate(p?.published) && validDate(p?.start) && p.published > p.start) {
      errs.push(`${at}: published after start (announced means ahead of time)`);
    }
    if (typeof p?.aircraft !== "boolean") errs.push(`${at}: aircraft must be true or false`);
    const roads = Array.isArray(p?.roads) ? p.roads : null;
    const counties = Array.isArray(p?.counties) ? p.counties : null;
    if (!roads || !counties) errs.push(`${at}: roads and counties must be arrays`);
    else if (roads.length + counties.length === 0) errs.push(`${at}: needs a road or a county`);
    if (typeof p?.source === "string" && !/^https:\/\/[^\s]+$/.test(p.source)) errs.push(`${at}: source must be https`);
  });
  return errs;
}

export const ANNOUNCED_PATROLS: readonly AnnouncedPatrol[] = (raw as { patrols: AnnouncedPatrol[] }).patrols;

/** Feed entry ids (from /api/announced) a person keeps off the site. */
export const ANNOUNCED_HIDE: readonly string[] = (raw as { hide?: string[] }).hide ?? [];

/** Entries overlapping [today, today + days - 1], soonest first. `todayPt` is Pacific YYYY-MM-DD. */
export function upcomingPatrols(
  todayPt: string,
  list: readonly AnnouncedPatrol[] = ANNOUNCED_PATROLS,
  days = ANNOUNCED_WINDOW_DAYS,
): AnnouncedPatrol[] {
  const last = addDays(todayPt, days - 1);
  return list
    .filter((p) => p.end >= todayPt && p.start <= last)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

const FMT = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const fmt = (d: string) => FMT.format(new Date(`${d}T12:00:00Z`));

/** "Tue, Dec 15" or "Fri, Dec 12 to Thu, Jan 1"; "today" when it is live now. */
export function patrolWhen(p: AnnouncedPatrol, todayPt: string): string {
  if (p.start <= todayPt && p.end >= todayPt) return p.start === p.end ? "Today" : `Now to ${fmt(p.end)}`;
  return p.start === p.end ? fmt(p.start) : `${fmt(p.start)} to ${fmt(p.end)}`;
}

/** "I-5 mileposts 100 to 111 · Thurston County" */
export function patrolWhere(p: AnnouncedPatrol): string {
  const counties = p.counties.length
    ? `${p.counties.join(", ")} ${p.counties.length === 1 ? "County" : "counties"}`
    : "";
  const where = [...p.roads, counties].filter(Boolean).join(" · ");
  if (p.statewide) return where ? `Statewide · ${where}` : "Statewide";
  return where;
}

/**
 * One agency's entries that ended within the last `days` or are still ahead,
 * latest start first. For /agency/[slug]; `code` is the registry code ("WSP").
 */
export function agencyPatrols(
  code: string,
  todayPt: string,
  list: readonly AnnouncedPatrol[] = ANNOUNCED_PATROLS,
  days = 365,
): AnnouncedPatrol[] {
  const since = addDays(todayPt, -days);
  return list
    .filter((p) => p.agency === code && p.end >= since)
    .sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id));
}
