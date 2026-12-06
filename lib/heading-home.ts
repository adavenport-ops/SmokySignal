// Heading-home cue (B63). A bird in a sustained descent pointed at its
// home field is probably wrapping up. Pure, so the rule is tested; the
// lead card calls it with the live row.
//
// Rule: airborne, descending 300 ft/min or more (baro rate, else
// geometric), track within 25 degrees of the bearing to the home field,
// and more than 1 nm out. Never an estimated landing time, and the status
// stays SMOKEY UP while airborne: this only adds a line.

import { airportById, type Airport } from "./airports";
import { bearingDeg, haversineNm } from "./geo";
import type { TrackCapture } from "./track-point";

export const DESCENT_FPM = 300;
export const TRACK_TOLERANCE_DEG = 25;
export const MIN_DIST_NM = 1;

/** Home field from the registry's base text ("KOLM Olympia"). */
export function homeField(base: string | null | undefined): Airport | null {
  if (!base) return null;
  const id = base.trim().split(/\s+/)[0]?.toUpperCase();
  return id ? airportById(id) : null;
}

function angleDiff(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

export type HeadingHome = { field: Airport; distanceNm: number };

export function headingHome(a: {
  airborne: boolean;
  lat?: number;
  lon?: number;
  heading?: number;
  base?: string;
  obs?: TrackCapture;
}): HeadingHome | null {
  if (!a.airborne || a.lat == null || a.lon == null || typeof a.heading !== "number") return null;
  const vr = typeof a.obs?.vr === "number" ? a.obs.vr : typeof a.obs?.vg === "number" ? a.obs.vg : null;
  if (vr == null || vr > -DESCENT_FPM) return null;
  const field = homeField(a.base);
  if (!field) return null;
  const distanceNm = haversineNm(a.lat, a.lon, field.lat, field.lon);
  if (distanceNm <= MIN_DIST_NM) return null;
  const toField = bearingDeg(a.lat, a.lon, field.lat, field.lon);
  if (angleDiff(a.heading, toField) > TRACK_TOLERANCE_DEG) return null;
  return { field, distanceNm };
}

/** "Heading home to Olympia Regional, 12 nm" */
export function headingHomeLine(h: HeadingHome): string {
  const d = h.distanceNm < 10 ? h.distanceNm.toFixed(1) : String(Math.round(h.distanceNm));
  return `Descending toward ${h.field.name}, ${d} nm`;
}
