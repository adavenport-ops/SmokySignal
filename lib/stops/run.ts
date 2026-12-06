// Traffic stops (B60c): the daily read. One Socrata query per city for the
// last STOPS_WINDOW_DAYS of officer-initiated traffic stops, folded into
// cells (core.ts) and written to KV stops:v1. Called by /api/cron/stops
// once a day. Cost: one function call and two fetches of a few hundred KB.
// A city whose read fails, or comes back empty, keeps its stored cells.

import { getRedis, cacheGet, cacheSet } from "../cache";
import { STOPS_KEY } from "../storage-keys";
import { addDays } from "../pt-range";
import { ptParts } from "../rollup-core";
import {
  foldStops,
  latestDay,
  mergeCityCells,
  parseEverettRows,
  parseSeattleRows,
  STOP_CALL_TYPES,
  STOP_CITIES,
  STOPS_WINDOW_DAYS,
  type StopCell,
  type StopCity,
  type StopCityId,
  type StopCityStatus,
  type StopRow,
  type StopsDoc,
} from "./core";

const UA = "SmokySignal/1.0 (+https://www.smokysignal.app/help/announced)";
const FETCH_TIMEOUT_MS = 25_000;
const MAX_BODY = 12_000_000;
const ROW_LIMIT = 50_000;
const FALLBACK_TTL_S = 60 * 60 * 24 * 30;

/** The SoQL query for one city's rows on or after `since` (Pacific YYYY-MM-DD). */
export function stopsQueryUrl(city: StopCity, since: string): string {
  const params =
    city.id === "seattle"
      ? {
          $select: "dispatch_latitude,dispatch_longitude,cad_event_original_time_queued",
          $where: `final_call_type in (${STOP_CALL_TYPES.map((t) => `'${t}'`).join(",")}) AND cad_event_original_time_queued >= '${since}T00:00:00'`,
          $order: "cad_event_original_time_queued DESC",
        }
      : {
          $select: "datetimereceived,geomcoordinate",
          $where: `incidenttype = 'TRAFFIC' AND howreceived = 'OFFICER-INITIATED' AND datetimereceived >= '${since}T00:00:00'`,
          $order: "datetimereceived DESC",
        };
  return `${city.source.api}?${new URLSearchParams({ ...params, $limit: String(ROW_LIMIT) }).toString()}`;
}

function parseCity(id: StopCityId, json: unknown, maxDay: string): StopRow[] {
  return id === "seattle" ? parseSeattleRows(json, maxDay) : parseEverettRows(json, maxDay);
}

async function readCity(city: StopCity, since: string, maxDay: string): Promise<StopRow[]> {
  const res = await fetch(stopsQueryUrl(city, since), {
    headers: { "user-agent": UA, accept: "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_BODY) throw new Error("body too large");
  return parseCity(city.id, JSON.parse(text), maxDay);
}

async function readDoc(): Promise<StopsDoc | null> {
  const r = await getRedis();
  const v = r ? await r.get<StopsDoc>(STOPS_KEY) : await cacheGet<StopsDoc>(STOPS_KEY);
  return v && Array.isArray(v.cells) ? v : null;
}

export type StopsRunResult = {
  ok: boolean;
  at: string;
  dryRun: boolean;
  cities: Partial<Record<StopCityId, StopCityStatus>>;
  cells: number;
};

export async function runStops({ dryRun = false, now = Date.now() }: { dryRun?: boolean; now?: number } = {}): Promise<StopsRunResult> {
  const at = new Date(now).toISOString();
  const today = ptParts(now).date;
  const since = addDays(today, -STOPS_WINDOW_DAYS);
  const prev = await readDoc().catch(() => null);
  const fresh: Partial<Record<StopCityId, StopCell[]>> = {};
  const cities: Partial<Record<StopCityId, StopCityStatus>> = {};
  await Promise.all(
    STOP_CITIES.map(async (city) => {
      const old = prev?.cities?.[city.id];
      try {
        const rows = await readCity(city, since, today);
        // An empty answer is more likely an outage than a quiet quarter.
        if (!rows.length) throw new Error("no rows");
        fresh[city.id] = foldStops(rows, city.id);
        cities[city.id] = { ok: true, built_at: at, since, through: latestDay(rows), rows: rows.length };
      } catch (e) {
        cities[city.id] = {
          ok: false,
          built_at: old?.built_at ?? null,
          since: old?.since ?? since,
          through: old?.through ?? null,
          rows: old?.rows ?? 0,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    }),
  );
  const doc: StopsDoc = { built_at: at, window_days: STOPS_WINDOW_DAYS, cities, cells: mergeCityCells(prev?.cells ?? [], fresh) };
  if (!dryRun && Object.keys(fresh).length > 0) {
    const r = await getRedis();
    if (r) await r.set(STOPS_KEY, doc as never);
    else await cacheSet(STOPS_KEY, doc, FALLBACK_TTL_S);
  }
  return { ok: Object.values(cities).every((c) => c?.ok), at, dryRun, cities, cells: doc.cells.length };
}
