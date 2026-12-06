// Traffic stops (B60c). Pure and client-safe: parse rows from the two city
// open datasets that publish officer-initiated traffic stops with a place
// (Seattle "Call Data", Everett "Police Incidents"), fold them into ~450 m
// grid cells, and word one tapped cell. IO lives in lib/stops/run.ts; the
// radar layer is components/StopsLayer.tsx.
//
// Seattle: final call type moving violation or school-zone enforcement.
// Everett: incident type TRAFFIC, received as officer-initiated. Both cities
// publish points at block level and days late, so this says where stops
// have happened, never where anyone is.

export const STOPS_WINDOW_DAYS = 90;

/** Seattle final_call_type values kept. Parking, collisions and DUI are left out. */
export const STOP_CALL_TYPES = ["TRAFFIC - MOVING VIOLATION", "TRAFFIC - SCHOOL ZONE ENFORCEMENT"] as const;

/** Cell size: 0.004 deg lat by 0.006 deg lon, about 450 m square at Seattle. */
export const STOP_CELL_LAT = 0.004;
export const STOP_CELL_LON = 0.006;

export type Bounds = { south: number; north: number; west: number; east: number };

/** Seattle city limits, loosely. Rows outside (or redacted to 0/-1) are dropped. */
export const SEATTLE_BOUNDS: Bounds = { south: 47.48, north: 47.74, west: -122.46, east: -122.22 };
/** Everett city limits, loosely. */
export const EVERETT_BOUNDS: Bounds = { south: 47.85, north: 48.04, west: -122.32, east: -122.12 };

export type StopCityId = "seattle" | "everett";

export type StopCity = {
  id: StopCityId;
  name: string;
  bounds: Bounds;
  source: { name: string; url: string; api: string };
};

export const STOP_CITIES: readonly StopCity[] = [
  {
    id: "seattle",
    name: "Seattle",
    bounds: SEATTLE_BOUNDS,
    source: {
      name: "City of Seattle, Call Data",
      url: "https://data.seattle.gov/Public-Safety/Call-Data/33kz-ixgy",
      api: "https://data.seattle.gov/resource/33kz-ixgy.json",
    },
  },
  {
    id: "everett",
    name: "Everett",
    bounds: EVERETT_BOUNDS,
    source: {
      name: "City of Everett, Police Incidents",
      url: "https://data.everettwa.gov/d/f6vp-3svh",
      api: "https://data.everettwa.gov/resource/f6vp-3svh.json",
    },
  },
];

export function stopCity(id: string): StopCity | undefined {
  return STOP_CITIES.find((c) => c.id === id);
}

export type StopRow = {
  lat: number;
  lon: number;
  /** Pacific wall clock as the city publishes it, "YYYY-MM-DDTHH:mm:ss". */
  at: string;
};

export type StopCell = {
  id: string;
  city: StopCityId;
  /** Cell centre. */
  lat: number;
  lon: number;
  count: number;
  /** Latest stop in the cell, Pacific YYYY-MM-DD. */
  last: string;
  /** Pacific hour (0-23) with the most stops in the cell. */
  peak: number;
};

export type StopCityStatus = {
  ok: boolean;
  /** When this city's cells were last rebuilt. */
  built_at: string | null;
  /** First Pacific date asked for. */
  since: string;
  /** Latest Pacific date present in the data; null when no rows. */
  through: string | null;
  rows: number;
  error?: string;
};

export type StopsDoc = {
  built_at: string;
  window_days: number;
  cities: Partial<Record<StopCityId, StopCityStatus>>;
  cells: StopCell[];
};

const AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function keep(lat: number, lon: number, at: string, b: Bounds, maxDay?: string): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !AT_RE.test(at)) return false;
  if (lat < b.south || lat > b.north || lon < b.west || lon > b.east) return false;
  // Everett has a few rows dated weeks ahead; a stop cannot be in the future.
  return !maxDay || at.slice(0, 10) <= maxDay;
}

/** Seattle Socrata rows to StopRows. Drops rows without a usable point or time. */
export function parseSeattleRows(json: unknown, maxDay?: string): StopRow[] {
  if (!Array.isArray(json)) return [];
  const out: StopRow[] = [];
  for (const r of json as Array<Record<string, unknown>>) {
    const lat = Number(r?.dispatch_latitude);
    const lon = Number(r?.dispatch_longitude);
    const at = typeof r?.cad_event_original_time_queued === "string" ? r.cad_event_original_time_queued : "";
    if (keep(lat, lon, at, SEATTLE_BOUNDS, maxDay)) out.push({ lat, lon, at });
  }
  return out;
}

/** Everett Socrata rows (geomcoordinate point, datetimereceived) to StopRows. */
export function parseEverettRows(json: unknown, maxDay?: string): StopRow[] {
  if (!Array.isArray(json)) return [];
  const out: StopRow[] = [];
  for (const r of json as Array<Record<string, unknown>>) {
    const g = r?.geomcoordinate as { coordinates?: unknown } | undefined;
    const c = Array.isArray(g?.coordinates) ? (g.coordinates as unknown[]) : [];
    const lon = Number(c[0]);
    const lat = Number(c[1]);
    const at = typeof r?.datetimereceived === "string" ? r.datetimereceived : "";
    if (keep(lat, lon, at, EVERETT_BOUNDS, maxDay)) out.push({ lat, lon, at });
  }
  return out;
}

function round(n: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

/** Rows into grid cells, busiest first. */
export function foldStops(rows: ReadonlyArray<StopRow>, city: StopCityId): StopCell[] {
  const cells = new Map<string, { i: number; j: number; count: number; last: string; hours: number[] }>();
  for (const r of rows) {
    const i = Math.floor(r.lat / STOP_CELL_LAT);
    const j = Math.floor(r.lon / STOP_CELL_LON);
    const id = `${city}:${i}:${j}`;
    let c = cells.get(id);
    if (!c) {
      c = { i, j, count: 0, last: "", hours: new Array<number>(24).fill(0) };
      cells.set(id, c);
    }
    c.count += 1;
    const day = r.at.slice(0, 10);
    if (day > c.last) c.last = day;
    const h = Number(r.at.slice(11, 13));
    if (h >= 0 && h < 24) c.hours[h] = (c.hours[h] ?? 0) + 1;
  }
  const out: StopCell[] = [];
  for (const [id, c] of cells) {
    let peak = 0;
    for (let h = 1; h < 24; h++) if ((c.hours[h] ?? 0) > (c.hours[peak] ?? 0)) peak = h;
    out.push({
      id,
      city,
      lat: round((c.i + 0.5) * STOP_CELL_LAT, 5),
      lon: round((c.j + 0.5) * STOP_CELL_LON, 5),
      count: c.count,
      last: c.last,
      peak,
    });
  }
  return out.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

/** Latest Pacific date among the rows, or null. */
export function latestDay(rows: ReadonlyArray<StopRow>): string | null {
  let best = "";
  for (const r of rows) {
    const d = r.at.slice(0, 10);
    if (d > best) best = d;
  }
  return best || null;
}

/** Cells as GeoJSON points for the radar layer. Drops junk rows. */
export function stopsGeoJson(cells: ReadonlyArray<StopCell>): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
  for (const c of cells) {
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon) || !(c.count > 0)) continue;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [c.lon, c.lat] },
      properties: { id: c.id, city: c.city, count: c.count, last: c.last, peak: c.peak },
    });
  }
  return { type: "FeatureCollection", features };
}

const DAY_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

function hh(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

/**
 * One line for a tapped cell: "23 traffic stops within a few blocks in 90
 * days, most around 16:00. Latest Dec 1."
 */
export function stopCellLine(cell: Pick<StopCell, "count" | "last" | "peak">, days = STOPS_WINDOW_DAYS): string {
  const n = cell.count === 1 ? "1 traffic stop" : `${cell.count} traffic stops`;
  const peak = cell.count >= 5 ? `, most around ${hh(cell.peak)}` : "";
  const last = /^\d{4}-\d{2}-\d{2}$/.test(cell.last) ? ` Latest ${DAY_FMT.format(new Date(`${cell.last}T12:00:00Z`))}.` : "";
  return `${n} within a few blocks in ${days} days${peak}.${last}`;
}

/** Keep a city's old cells when its read failed this time. */
export function mergeCityCells(
  prev: ReadonlyArray<StopCell>,
  fresh: Partial<Record<StopCityId, StopCell[]>>,
): StopCell[] {
  const out: StopCell[] = [];
  for (const c of STOP_CITIES) {
    const f = fresh[c.id];
    out.push(...(f ?? prev.filter((p) => p.city === c.id)));
  }
  return out.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}
