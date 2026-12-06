// Fixed cameras: automated plate readers (Flock and others), speed
// cameras and red-light cameras in Washington, from OpenStreetMap.
// Static data in data/cameras/wa.json, refreshed with `npm run cameras`
// (scripts/cameras.ts queries the Overpass API). Most plate-reader
// points were mapped by DeFlock contributors (deflock.me), who tag them
// in OSM; corrections go to OSM, not to us.
//
// Licence: OpenStreetMap data is ODbL 1.0. Every surface that shows the
// points credits "© OpenStreetMap contributors" and links the copyright
// page. The derived file stays ODbL.
//
// Crowd-mapped: a missing camera is not proof there is none, and a point
// may have been moved or removed since it was mapped. Copy says so.
//
// Pure and client-safe.

import { haversineNm } from "./geo";

export type CameraKind = "alpr" | "speed" | "red_light";

export type Camera = {
  /** OSM id with type prefix: n123, w456, r789. */
  id: string;
  kind: CameraKind;
  lat: number;
  lon: number;
  /** manufacturer / brand tag, e.g. "Flock Safety". */
  brand?: string;
  /** operator tag, e.g. "City of Lakewood". */
  operator?: string;
  /** direction tag, degrees or cardinal, as mapped. */
  direction?: string;
  /** Set when files are merged (lib/cameras-data.ts); not stored in the per-state file. */
  state?: CameraState;
};

/** States with a camera file. Bounds are a loose box around the state, for sanity checks. */
export type CameraState = "WA" | "OR";
export const CAMERA_STATES: Record<CameraState, { iso: string; name: string; box: [number, number, number, number] }> = {
  // [minLat, maxLat, minLon, maxLon]
  WA: { iso: "US-WA", name: "Washington", box: [45.4, 49.1, -125, -116.8] },
  OR: { iso: "US-OR", name: "Oregon", box: [41.9, 46.4, -124.8, -116.4] },
};

export function isCameraState(v: string): v is CameraState {
  return v === "WA" || v === "OR";
}

function inBox(lat: number, lon: number, box: readonly [number, number, number, number]): boolean {
  return lat > box[0] && lat < box[1] && lon > box[2] && lon < box[3];
}

export type CameraFile = {
  region: string;
  /** When we ran the query (ISO). */
  fetched: string;
  /** Overpass osm_base timestamp: how fresh the OSM copy was. */
  osm_base: string | null;
  source: { name: string; url: string; license: string; license_url: string };
  cameras: Camera[];
};

export const CAMERAS_PATH = "/cameras";
// Title fits the audit's 65-character cap with the " · SmokySignal" suffix
// and leads with the words people search ("flock cameras washington").
export const CAMERAS_TITLE = "Flock and speed cameras in Washington and Oregon";
export const CAMERAS_DESCRIPTION =
  "Where Flock and other plate readers, speed cameras and red-light cameras sit in Washington and Oregon, from OpenStreetMap. Counts by state, town and operator.";

export const OSM_SOURCE = {
  name: "OpenStreetMap contributors",
  url: "https://www.openstreetmap.org/copyright",
  license: "ODbL 1.0",
  license_url: "https://opendatacommons.org/licenses/odbl/1-0/",
} as const;

export const KIND_LABEL: Record<CameraKind, string> = {
  alpr: "Plate readers",
  speed: "Speed cameras",
  red_light: "Red-light cameras",
};

export const KIND_ONE: Record<CameraKind, string> = {
  alpr: "Plate reader",
  speed: "Speed camera",
  red_light: "Red-light camera",
};

/** Map dot colours. Not brand semantics: alert orange stays for live aircraft. */
export const KIND_COLOR: Record<CameraKind, string> = {
  alpr: "#B79CFF",
  speed: "#FFD166",
  red_light: "#FF6B6B",
};

export const KINDS: readonly CameraKind[] = ["alpr", "speed", "red_light"];

type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

/** Which kind an OSM element is, or null to skip it. */
export function cameraKind(tags: Record<string, string> | undefined): CameraKind | null {
  if (!tags) return null;
  if ((tags["surveillance:type"] ?? "").toUpperCase() === "ALPR") return "alpr";
  if (tags.highway === "speed_camera") return "speed";
  if (tags.type === "enforcement") {
    if (tags.enforcement === "maxspeed" || tags.enforcement === "average_speed") return "speed";
    if (tags.enforcement === "traffic_signals") return "red_light";
  }
  return null;
}

const clean = (v: string | undefined, max = 60): string | undefined => {
  const s = v?.trim();
  return s && s.length <= max ? s : undefined;
};

/** Overpass JSON elements to cameras: positioned, inside WA's box, deduped. */
export function camerasFromOverpass(elements: readonly OverpassElement[], state: CameraState = "WA"): Camera[] {
  const box = CAMERA_STATES[state].box;
  const out: Camera[] = [];
  const seen = new Set<string>();
  for (const e of elements) {
    const kind = cameraKind(e.tags);
    if (!kind) continue;
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    if (typeof lat !== "number" || typeof lon !== "number") continue;
    if (!inBox(lat, lon, box)) continue;
    const id = `${e.type[0]}${e.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const t = e.tags ?? {};
    const c: Camera = { id, kind, lat: round6(lat), lon: round6(lon) };
    const brand = brandName(clean(t.manufacturer ?? t.brand));
    if (brand) c.brand = brand;
    const operator = clean(t.operator);
    if (operator) c.operator = operator;
    const direction = clean(t.direction ?? t["camera:direction"] ?? t["surveillance:direction"], 20);
    if (direction) c.direction = direction;
    out.push(c);
  }
  out.sort((a, b) => a.id.localeCompare(b.id));
  return out;
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/**
 * Operator as shown. Brand voice keeps "police" out of rider copy, so a
 * department reads as its PD ("Lakewood Police Department" -> "Lakewood
 * PD"), which also folds "Everett Police" and "Everett Police Department"
 * together. A name that still holds a banned word is dropped.
 */
export function operatorName(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const s = raw
    .replace(/\s+Police(?:\s+(?:Department|Dept\.?|Services))?(?=\s|,|$)/gi, " PD")
    .replace(/\s+/g, " ")
    .trim();
  if (/\b(?:police|cops?|law enforcement)\b/i.test(s)) return undefined;
  return s || undefined;
}

/** Problems with a camera file; empty when it is fine to ship. */
export function validateCameras(f: CameraFile, state: CameraState = "WA"): string[] {
  const box = CAMERA_STATES[state].box;
  const out: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}T/.test(f.fetched)) out.push("fetched is not an ISO time");
  if (f.source.license !== "ODbL 1.0") out.push("source licence must be ODbL 1.0");
  const ids = new Set<string>();
  for (const c of f.cameras) {
    if (ids.has(c.id)) out.push(`${c.id}: duplicate`);
    ids.add(c.id);
    if (!/^[nwr]\d+$/.test(c.id)) out.push(`${c.id}: bad id`);
    if (!KINDS.includes(c.kind)) out.push(`${c.id}: bad kind`);
    if (!inBox(c.lat, c.lon, box)) out.push(`${c.id}: outside ${state}`);
  }
  return out;
}

/** Per-state counts, in CAMERA_STATES order, states with no cameras left out. */
export function countByState(cams: readonly Camera[]): Array<{ state: CameraState; name: string; counts: Record<CameraKind, number>; total: number }> {
  return (Object.keys(CAMERA_STATES) as CameraState[])
    .map((st) => {
      const counts = countByKind(cams.filter((c) => (c.state ?? "WA") === st));
      return { state: st, name: CAMERA_STATES[st].name, counts, total: counts.alpr + counts.speed + counts.red_light };
    })
    .filter((r) => r.total > 0);
}

export function countByKind(cams: readonly Camera[]): Record<CameraKind, number> {
  const out: Record<CameraKind, number> = { alpr: 0, speed: 0, red_light: 0 };
  for (const c of cams) out[c.kind] += 1;
  return out;
}

/** Most common values of a field, largest first, ties by name. "Not tagged" rows are left out. */
export function topValues(
  cams: readonly Camera[],
  field: "brand" | "operator",
  n = 10,
): Array<{ name: string; count: number }> {
  const m = new Map<string, number>();
  for (const c of cams) {
    const v = field === "operator" ? operatorName(c.operator) : c[field];
    if (v) m.set(v, (m.get(v) ?? 0) + 1);
  }
  return [...m.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, n);
}

/** Cameras within radiusNm of a point. */
export function camerasNear(cams: readonly Camera[], lat: number, lon: number, radiusNm: number): Camera[] {
  return cams.filter((c) => haversineNm(lat, lon, c.lat, c.lon) <= radiusNm);
}

/** Per-town counts, busiest first; towns with none are left out. */
export function townCounts(
  cams: readonly Camera[],
  towns: ReadonlyArray<{ name: string; slug: string; lat: number; lon: number }>,
  radiusNm: number,
): Array<{ name: string; slug: string; counts: Record<CameraKind, number>; total: number }> {
  return towns
    .map((t) => {
      const counts = countByKind(camerasNear(cams, t.lat, t.lon, radiusNm));
      return { name: t.name, slug: t.slug, counts, total: counts.alpr + counts.speed + counts.red_light };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/** GeoJSON for the radar layer. Properties stay small: kind, brand, operator. */
export function camerasGeoJson(cams: readonly Camera[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: cams.map((c) => ({
      type: "Feature",
      id: c.id,
      geometry: { type: "Point", coordinates: [c.lon, c.lat] },
      properties: {
        id: c.id,
        kind: c.kind,
        ...(c.brand ? { brand: c.brand } : {}),
        ...(operatorName(c.operator) ? { operator: operatorName(c.operator) } : {}),
        ...(parseDirections(c.direction).length ? { dirs: parseDirections(c.direction).join(";") } : {}),
      },
    })),
  };
}

const COMPASS_16 = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
] as const;

/**
 * Which way a camera faces, in degrees from north, from the OSM
 * `direction` value: "90", "90;270", "NE", "SSW". OSM documents the tag
 * on speed cameras and surveillance points as the way the camera faces.
 * Relative values ("forward", "backward") need the road's way, which we
 * do not fetch, so they read as unknown, and so does anything unparsed.
 */
export function parseDirections(raw: string | undefined): number[] {
  if (!raw) return [];
  const out: number[] = [];
  for (const part of raw.split(";")) {
    const v = part.trim().toUpperCase();
    if (v === "") continue;
    let deg: number | null = null;
    if (/^-?\d+(\.\d+)?$/.test(v)) deg = Number(v);
    else {
      const i = (COMPASS_16 as readonly string[]).indexOf(v);
      if (i >= 0) deg = i * 22.5;
    }
    if (deg == null || !Number.isFinite(deg)) return [];
    out.push(((deg % 360) + 360) % 360);
  }
  return out;
}

/** Half-angle of a drawn cone, degrees. Most fixed cameras see 40 to 60 degrees across. */
export const CONE_HALF_DEG = 25;
/** Cone length on the map, metres. A sketch of which way it looks, not its range. */
export const CONE_LENGTH_M = 70;

/** A camera's view wedge as a GeoJSON ring: apex at the camera, arc in front. */
export function conePolygon(
  lat: number,
  lon: number,
  dirDeg: number,
  lengthM = CONE_LENGTH_M,
  halfDeg = CONE_HALF_DEG,
  steps = 6,
): GeoJSON.Polygon {
  const mPerDegLat = 111_320;
  const mPerDegLon = 111_320 * Math.cos((lat * Math.PI) / 180);
  const ring: [number, number][] = [[lon, lat]];
  for (let i = 0; i <= steps; i++) {
    const b = ((dirDeg - halfDeg + (2 * halfDeg * i) / steps) * Math.PI) / 180;
    ring.push([
      round6(lon + (lengthM * Math.sin(b)) / mPerDegLon),
      round6(lat + (lengthM * Math.cos(b)) / mPerDegLat),
    ]);
  }
  ring.push([lon, lat]);
  return { type: "Polygon", coordinates: [ring] };
}

/** View wedges for every camera with a parseable direction. */
export function cameraConesGeoJson(
  points: readonly { lat: number; lon: number; kind: CameraKind; dirs: readonly number[] }[],
): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  const features: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
  for (const p of points) {
    for (const d of p.dirs) {
      features.push({ type: "Feature", geometry: conePolygon(p.lat, p.lon, d), properties: { kind: p.kind } });
    }
  }
  return { type: "FeatureCollection", features };
}

/** One tap-card line: "Plate reader · Flock Safety · City of Lakewood". */
export function cameraLine(c: Pick<Camera, "kind" | "brand" | "operator">): string {
  return [KIND_ONE[c.kind], c.brand, operatorName(c.operator)].filter(Boolean).join(" · ");
}

/** Link to the point on OpenStreetMap, where corrections go. */
export function osmUrl(id: string): string {
  const type = id[0] === "n" ? "node" : id[0] === "w" ? "way" : "relation";
  return `https://www.openstreetmap.org/${type}/${id.slice(1)}`;
}

/** The overpass query scripts/cameras.ts runs. Exported so tests pin it. */
/** The Overpass query scripts/cameras.ts runs for a state. Exported so tests pin it. */
export function overpassQuery(state: CameraState): string {
  return `[out:json][timeout:90];
area["ISO3166-2"="${CAMERA_STATES[state].iso}"]->.st;
(
  nwr["surveillance:type"="ALPR"](area.st);
  node["highway"="speed_camera"](area.st);
  relation["type"="enforcement"]["enforcement"~"^(maxspeed|average_speed|traffic_signals)$"](area.st);
);
out center tags;`;
}

export const OVERPASS_QUERY = overpassQuery("WA");

/**
 * One spelling per maker. OSM mappers write "Flock", "flock" and "Flock
 * Safety" for the same company, which split the maker list from the lede's
 * Flock count. Applied when parsing Overpass and when loading the
 * committed files (lib/cameras-data.ts), so old files fold too.
 */
export function brandName(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  if (/^flock\b/i.test(raw.trim())) return "Flock Safety";
  return raw;
}

/** Plate readers made by Flock Safety. */
export function flockCount(cams: readonly Camera[]): number {
  return cams.filter((c) => c.kind === "alpr" && brandName(c.brand) === "Flock Safety").length;
}

function plural(n: number, one: string): string {
  return `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;
}

/**
 * The answer-first lines on /cameras: how many of each kind are mapped,
 * then the split by state with the Flock share, so a reader (or an answer
 * engine) gets the numbers before the map. Counts only; the page says
 * separately that the map is crowd-sourced.
 */
export function camerasLede(cams: readonly Camera[]): string {
  const n = countByKind(cams);
  const flock = flockCount(cams);
  const states = countByState(cams);
  const area = states.map((s) => s.name).join(" and ") || "Washington";
  const fmt = (x: number) => x.toLocaleString("en-US");
  const alpr = `${plural(n.alpr, "automated plate reader")}${flock > 0 ? ` (${fmt(flock)} of them Flock Safety)` : ""}`;
  const head = `OpenStreetMap shows ${fmt(cams.length)} fixed cameras in ${area}: ${alpr}, ${plural(n.speed, "speed camera")} and ${plural(n.red_light, "red-light camera")}.`;
  if (states.length < 2) return head;
  const split = states.map((s) => {
    const f = flockCount(cams.filter((c) => (c.state ?? "WA") === s.state));
    return `${s.name} has ${fmt(s.total)}${f > 0 ? ` (${fmt(f)} Flock)` : ""}`;
  });
  return `${head} ${split.join("; ")}.`;
}

/** A state's loose box as a schema.org GeoShape box: "minLat minLon maxLat maxLon". */
export function cameraStateBox(state: CameraState): string {
  const [minLat, maxLat, minLon, maxLon] = CAMERA_STATES[state].box;
  return `${minLat} ${minLon} ${maxLat} ${maxLon}`;
}
