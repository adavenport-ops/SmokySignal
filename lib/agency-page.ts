// /agency/[slug] (B42): one page per agency we track. Fleet (active
// first), flights and hours by month, where it flies (departure fields
// and roads worked, from its own tracks), busiest hours, and whether it
// times speed from the air, with a source.
//
// Pure. The page reads rollup docs (the same permanent daily log /stats,
// /data and the logbook read) and hands them here.

import { AGENCY, NO_SPEED_RECORD, agencyName, type SpeedEnforcement } from "./agencies";
import { airportById } from "./airports";
import { corridorsByRoad, peakWindow, type CorridorWorked } from "./logbook";
import { distributeMinutes, stitchSessions, type DailyRollup, type RollupSession } from "./rollup-core";
import { dedupeSessions, lastMonths, ptMonth } from "./rollup-sessions";
import type { CorridorTime } from "./flight-detail";
import { isRotorcraftModel } from "./mission";
import type { FleetEntry } from "./types";

export const AGENCY_MONTHS = 12;
export const AGENCY_ROADS = 5;
export const AGENCY_FIELDS = 3;
const DAY_MS = 86_400_000;

export type AgencyAircraft = {
  tail: string;
  nickname: string | null;
  model: string;
  role: FleetEntry["role"];
  last_flew_ts: number | null;
  flights_30d: number;
};

export type AgencySummary = {
  code: string;
  name: string;
  area: string;
  slug: string;
  speed: SpeedEnforcement;
  fleet: AgencyAircraft[];
  /** Oldest first, AGENCY_MONTHS long, ending this Pacific month. */
  months: { month: string; flights: number; hours: number }[];
  totals: { flights: number; hours: number; active_30d: number };
  fields: { id: string; name: string; count: number }[];
  roads: CorridorWorked[];
  peak_hours: { start: number; end: number } | null;
};

/** Every agency with a page, for the sitemap and llms text. */
export function agencySlugs(): { code: string; slug: string }[] {
  return Object.entries(AGENCY).map(([code, a]) => ({ code, slug: a.slug }));
}

export function agencySummary(input: {
  code: string;
  fleet: ReadonlyArray<FleetEntry>;
  docs: ReadonlyArray<DailyRollup>;
  nowMs: number;
}): AgencySummary | null {
  const { code, nowMs } = input;
  const info = AGENCY[code];
  if (!info) return null;
  const fleet = input.fleet.filter((e) => e.operator === code);
  const tails = new Set(fleet.map((e) => e.tail));

  const raw = new Map<string, RollupSession[]>();
  for (const doc of input.docs) {
    for (const t of doc.tails) {
      if (!tails.has(t.tail)) continue;
      const list = raw.get(t.tail) ?? [];
      list.push(...t.sessions);
      raw.set(t.tail, list);
    }
  }

  const since30 = nowMs - 30 * DAY_MS;
  const monthKeys = lastMonths(ptMonth(nowMs), AGENCY_MONTHS);
  const months = new Map<string, { flights: number; s: number }>(monthKeys.map((m) => [m, { flights: 0, s: 0 }]));
  const hourMin = Array<number>(24).fill(0);
  const fieldCount = new Map<string, number>();
  const corridors: CorridorTime[] = [];
  let flights = 0;
  let seconds = 0;

  const aircraft: AgencyAircraft[] = fleet.map((e) => {
    const sessions = stitchSessions(e.tail, e.nickname, dedupeSessions(raw.get(e.tail) ?? []));
    let last: number | null = null;
    let n30 = 0;
    for (const s of sessions) {
      if (s.start_ts > nowMs) continue;
      last = Math.max(last ?? 0, s.end_ts);
      if (s.start_ts >= since30) n30++;
      flights++;
      seconds += s.duration_s;
      const m = months.get(ptMonth(s.start_ts));
      if (m) {
        m.flights++;
        m.s += s.duration_s;
      }
      distributeMinutes(s.start_ts, s.end_ts, (pt, min) => {
        hourMin[pt.hour] = (hourMin[pt.hour] ?? 0) + min;
      });
      if (s.dep) fieldCount.set(s.dep, (fieldCount.get(s.dep) ?? 0) + 1);
      if (s.corridors) corridors.push(...s.corridors);
    }
    return { tail: e.tail, nickname: e.nickname, model: e.model, role: e.role, last_flew_ts: last, flights_30d: n30 };
  });

  // Active first: most recent flight first, then never-seen by tail.
  aircraft.sort(
    (a, b) =>
      (b.last_flew_ts ?? -1) - (a.last_flew_ts ?? -1) || a.tail.localeCompare(b.tail),
  );

  const fields = [...fieldCount.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, AGENCY_FIELDS)
    .map(([id, count]) => ({ id, name: airportById(id)?.name ?? id, count }));
  const peak = peakWindow(hourMin);

  return {
    code,
    name: info.name,
    area: info.area,
    slug: info.slug,
    speed: info.speed ?? NO_SPEED_RECORD,
    fleet: aircraft,
    months: monthKeys.map((m) => {
      const v = months.get(m)!;
      return { month: m, flights: v.flights, hours: Math.round(v.s / 360) / 10 };
    }),
    totals: {
      flights,
      hours: Math.round(seconds / 360) / 10,
      active_30d: aircraft.filter((a) => a.flights_30d > 0).length,
    },
    fields,
    roads: corridorsByRoad(corridors).filter((r) => r.s >= 60).slice(0, AGENCY_ROADS),
    peak_hours: peak ? { start: peak.start, end: peak.end } : null,
  };
}

/** Meta description, ≤160 characters in practice. */
/**
 * What the fleet is, in the words people search with: "all helicopters",
 * "all fixed-wing", "5 fixed-wing, 2 helicopters". Empty for no aircraft.
 */
export function fleetKinds(models: readonly string[]): string {
  if (models.length === 0) return "";
  const rotor = models.filter((m) => isRotorcraftModel(m)).length;
  const fixed = models.length - rotor;
  if (rotor === 0) return models.length === 1 ? "a fixed-wing plane" : "all fixed-wing";
  if (fixed === 0) return models.length === 1 ? "a helicopter" : "all helicopters";
  return `${fixed} fixed-wing, ${rotor} helicopter${rotor === 1 ? "" : "s"}`;
}

/**
 * Distinct models, most common first, the first three named. Registry
 * notes in parentheses ("(FLIR)", "(Textron, 2015)") are dropped so the
 * list can sit inside a parenthesis of its own.
 */
export function modelList(models: readonly string[], max = 3): string {
  const counts = new Map<string, number>();
  for (const raw of models) {
    const m = raw.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
    if (m) counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  const names = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([m]) => m);
  if (names.length <= max) return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
}

/**
 * The agency lede and JSON-LD description, answer first: how many
 * aircraft, what kind and which models, then flights on file and the
 * speed-enforcement finding.
 */
export function agencyDescription(s: AgencySummary): string {
  const n = s.fleet.length;
  const models = s.fleet.map((a) => a.model).filter(Boolean);
  const kinds = fleetKinds(models);
  const what = kinds ? ` (${kinds}: ${modelList(models)})` : "";
  const lead = `${s.name}: ${n} aircraft we track${what}`;
  const act = s.totals.flights > 0 ? `, ${s.totals.flights} flights on file` : "";
  const speed = s.speed.status === "yes" ? ". Flies aerial speed enforcement" : "";
  return `${lead}${act}${speed}. Fleet, monthly activity and where it flies, with sources.`;
}

export function agencyTitleName(code: string): string {
  return agencyName(code).replace(/\s*\(.*\)$/, "");
}
