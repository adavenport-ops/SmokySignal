// The Ride-mode camera list kept on the phone (B57). Pure.
//
// SR-410 past Greenwater, US-2 past Index and Hood Canal lose signal for
// half an hour. Camera callouts (lib/camera-callouts.ts) need the speed and
// red-light camera list in hand when that happens, including after the page
// is reopened or CAMERAS ON is tapped with no signal. So the /glance screen
// keeps the last list it fetched in localStorage, stamped with the OSM
// fetch date, and uses it whenever /api/cameras cannot be reached. A newer
// dataset (a different fetch date) replaces it.
//
// Only fixed cameras live here. Aircraft and status JSON are never kept:
// a stored sky served as live is worse than no sky (public/sw.js). The
// list holds no rider data; it is the same public OSM file every rider
// gets.

import type { Camera } from "./cameras";

export const CAMERA_STORE_KEY = "ss_ride_cameras_v1";

export type StoredCameras = {
  /** OSM fetch time of the dataset, ISO 8601. */
  fetched: string;
  /** Speed and red-light cameras only; plate readers are never called out. */
  cameras: Camera[];
};

type Feature = {
  properties?: { id?: unknown; kind?: unknown; dirs?: unknown };
  geometry?: { coordinates?: unknown };
};

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function isIso(v: unknown): v is string {
  return typeof v === "string" && v.length >= 10 && Number.isFinite(Date.parse(v));
}

function callable(kind: unknown): kind is "speed" | "red_light" {
  return kind === "speed" || kind === "red_light";
}

/** One callable camera from a stored or fetched row, or null when malformed. */
function cameraOf(id: unknown, kind: unknown, lat: unknown, lon: unknown, dir: unknown): Camera | null {
  if (typeof id !== "string" || !id || !callable(kind) || !isNum(lat) || !isNum(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const cam: Camera = { id, kind, lat, lon };
  if (typeof dir === "string" && dir) cam.direction = dir;
  return cam;
}

/**
 * The callable list out of the /api/cameras body. Null when the body is
 * not the camera GeoJSON or carries no fetch date (an unstamped list could
 * never be told apart from a newer one).
 */
export function callableFromGeoJson(body: unknown): StoredCameras | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { features?: unknown; fetched?: unknown };
  if (!Array.isArray(b.features) || !isIso(b.fetched)) return null;
  const cameras: Camera[] = [];
  for (const raw of b.features as Feature[]) {
    const c = raw?.geometry?.coordinates;
    if (!Array.isArray(c)) continue;
    // dirs is "0;180" in degrees; parseDirections reads it back for "facing you" (B48).
    const cam = cameraOf(raw.properties?.id, raw.properties?.kind, c[1], c[0], raw.properties?.dirs);
    if (cam) cameras.push(cam);
  }
  // An empty list or the epoch fallback (lib/cameras-data.ts, no dated
  // file) must never overwrite a good copy: callouts would go quiet.
  if (cameras.length === 0 || Date.parse(b.fetched) <= 0) return null;
  return { fetched: b.fetched, cameras };
}

/** What goes into localStorage. */
export function serializeStored(s: StoredCameras): string {
  return JSON.stringify({
    fetched: s.fetched,
    cameras: s.cameras.map((c) => (c.direction ? [c.id, c.kind, c.lat, c.lon, c.direction] : [c.id, c.kind, c.lat, c.lon])),
  });
}

/** Read the stored list back; null for anything missing, old-shaped or damaged. */
export function parseStored(raw: string | null): StoredCameras | null {
  if (!raw) return null;
  let j: unknown;
  try {
    j = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object") return null;
  const o = j as { fetched?: unknown; cameras?: unknown };
  if (!isIso(o.fetched) || !Array.isArray(o.cameras)) return null;
  const cameras: Camera[] = [];
  for (const row of o.cameras) {
    if (!Array.isArray(row)) return null;
    const cam = cameraOf(row[0], row[1], row[2], row[3], row[4]);
    if (!cam) return null;
    cameras.push(cam);
  }
  return { fetched: o.fetched, cameras };
}

/**
 * A fetched list replaces the stored one when its dataset is newer. An
 * older one (a stale CDN copy) never rolls the phone back.
 */
export function shouldReplace(stored: StoredCameras | null, fresh: StoredCameras): boolean {
  return !stored || Date.parse(fresh.fetched) > Date.parse(stored.fetched);
}

/** How long Ride mode waits for /api/cameras before using the phone copy, ms. */
export const CAMERA_FETCH_TIMEOUT_MS = 8000;

/** Shown when there is no signal and no copy on the phone yet. */
export const NO_CAMERA_LIST_LINE = "No signal and no camera map on this phone yet. Camera callouts start once the map loads.";

const PT_DATE = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * The line under CAMERAS ON. Says which map the callouts are working from
 * and, when the network could not be reached, that it is the copy on the
 * phone.
 */
export function cameraListLine(s: StoredCameras, fromPhone: boolean): string {
  const date = PT_DATE.format(new Date(s.fetched));
  if (fromPhone) return `No signal. Calling out from the camera map of ${date} on this phone.`;
  return `Camera map of ${date}: ${s.cameras.length} speed and red-light, kept on this phone for dead zones.`;
}
