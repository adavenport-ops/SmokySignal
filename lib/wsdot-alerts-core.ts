// WSDOT highway alerts near a circling bird (B67), pure half. A bird
// orbiting over a collision or a closure is likely not working traffic;
// the circling page says it is NEAR a reported alert, never that the
// alert is the reason. lib/wsdot.ts does the IO.

import { haversineNm } from "./geo";
import { parseMsDate } from "./wsdot-passes-core";

export type RawLocation = {
  Description?: string | null;
  Direction?: string | null;
  Latitude?: number | null;
  Longitude?: number | null;
  MilePost?: number | null;
  RoadName?: string | null;
} | null;

export type RawAlert = {
  AlertID?: number;
  County?: string | null;
  EndRoadwayLocation?: RawLocation;
  EndTime?: string | null;
  EventCategory?: string | null;
  EventStatus?: string | null;
  HeadlineDescription?: string | null;
  LastUpdatedTime?: string | null;
  Priority?: string | null;
  StartRoadwayLocation?: RawLocation;
  StartTime?: string | null;
};

export type Alert = {
  id: number;
  category: string;
  road: string | null;
  milepost: number | null;
  start: { lat: number; lon: number };
  end: { lat: number; lon: number } | null;
  startMs: number | null;
  endMs: number | null;
};

/** A circling bird and an alert this close or closer count as near. */
export const NEAR_NM = 1;

function point(l: RawLocation): { lat: number; lon: number } | null {
  if (!l || typeof l.Latitude !== "number" || typeof l.Longitude !== "number") return null;
  if (!Number.isFinite(l.Latitude) || !Number.isFinite(l.Longitude) || (l.Latitude === 0 && l.Longitude === 0)) return null;
  return { lat: l.Latitude, lon: l.Longitude };
}

export function parseAlert(r: RawAlert): Alert | null {
  const start = point(r.StartRoadwayLocation ?? null);
  if (typeof r.AlertID !== "number" || !start) return null;
  const end = point(r.EndRoadwayLocation ?? null);
  const mp = r.StartRoadwayLocation?.MilePost;
  return {
    id: r.AlertID,
    category: (r.EventCategory ?? "").trim() || "Alert",
    road: r.StartRoadwayLocation?.RoadName?.trim() || null,
    milepost: typeof mp === "number" && Number.isFinite(mp) && mp > 0 ? mp : null,
    start,
    end,
    startMs: parseMsDate(r.StartTime),
    endMs: parseMsDate(r.EndTime),
  };
}

/** In effect now: started (or no start), not ended, status not closed. */
export function isOpen(r: RawAlert, a: Alert, nowMs: number): boolean {
  if (/closed|cleared|ended/i.test(r.EventStatus ?? "")) return false;
  if (a.startMs != null && a.startMs > nowMs) return false;
  if (a.endMs != null && a.endMs > 0 && a.endMs < nowMs) return false;
  return true;
}

export function openAlerts(rows: ReadonlyArray<RawAlert>, nowMs: number): Alert[] {
  const out: Alert[] = [];
  for (const r of rows) {
    const a = parseAlert(r);
    if (a && isOpen(r, a, nowMs)) out.push(a);
  }
  return out;
}

/** Distance from p to the alert: its start, or the segment start to end. */
export function alertDistanceNm(p: { lat: number; lon: number }, a: Alert): number {
  if (!a.end) return haversineNm(p.lat, p.lon, a.start.lat, a.start.lon);
  // Local flat projection; fine at these scales.
  const k = Math.cos((p.lat * Math.PI) / 180);
  const ax = a.start.lon * k, ay = a.start.lat;
  const bx = a.end.lon * k, by = a.end.lat;
  const px = p.lon * k, py = p.lat;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const qy = ay + t * dy;
  const qlon = (ax + t * dx) / k;
  return haversineNm(p.lat, p.lon, qy, qlon);
}

export function nearestAlert(p: { lat: number; lon: number }, alerts: ReadonlyArray<Alert>, maxNm = NEAR_NM): Alert | null {
  let best: Alert | null = null;
  let bestD = Infinity;
  for (const a of alerts) {
    const d = alertDistanceNm(p, a);
    if (d <= maxNm && d < bestD) {
      best = a;
      bestD = d;
    }
  }
  return best;
}

const INTERSTATES = new Set([5, 82, 90, 182, 205, 405, 705]);
const US_ROUTES = new Set([2, 12, 97, 101, 195, 395, 730]);

/** WSDOT writes routes as "005"; riders read "I-5", "US 2", "SR 512". */
export function roadLabel(raw: string | null): string | null {
  if (!raw) return null;
  const m = /^0*(\d{1,3})$/.exec(raw.trim());
  if (!m) return raw.trim();
  const n = Number(m[1]);
  if (INTERSTATES.has(n)) return `I-${n}`;
  if (US_ROUTES.has(n)) return `US ${n}`;
  return `SR ${n}`;
}

const CATEGORY_WORDS: Record<string, string> = {
  maintenance: "maintenance crew",
  construction: "work zone",
  "road work": "work zone",
  closure: "closure",
  collision: "collision",
  "disabled vehicle": "disabled vehicle",
  fire: "fire",
  incident: "incident",
};

function categoryWords(c: string): string {
  const k = c.trim().toLowerCase();
  return CATEGORY_WORDS[k] ?? (k && k !== "alert" ? k : "highway alert");
}

/** "Near a reported collision on I-5 at milepost 110, per WSDOT." */
export function alertLine(a: Alert): string {
  const what = categoryWords(a.category);
  const article = /^[aeiou]/.test(what) ? "an" : "a";
  const road = roadLabel(a.road);
  const where = road ? ` on ${road}${a.milepost != null ? ` at milepost ${Math.round(a.milepost)}` : ""}` : "";
  return `Near ${article} reported ${what}${where}, per WSDOT.`;
}
