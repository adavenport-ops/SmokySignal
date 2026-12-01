// Takeoff alert copy for a locked phone (B24). Pure: no I/O, no clock.
//
// A lock screen shows the title first and Siri announces title then body,
// so the title carries who and how far, the body carries where and how high:
//
//   title  "Smokey 4 up · 6 mi from Home"
//   body   "I-5 near Fife. 3,500 ft."
//
// Distance is to the centre of the rider's nearest saved zone, banded, and
// only when the rider has saved zones and the takeoff has a fix. Riders with
// no saved zones get the bare title. Non-police missions name themselves in
// the title and say they are not Smokey in the body.
//
// Every alert for a tail shares one tag, and renotify is on, so a second
// alert for the same aircraft replaces the first on the lock screen and
// still sounds, instead of stacking.

import { haversineNm } from "../geo";
import { normalizeMission } from "../mission";
import { spokenPlace } from "../bots/spoken";
import type { Mission, PoliceUnit } from "../types";
import type { UserZoneSpec } from "./types";

export const MAX_TITLE_CHARS = 60;
export const MAX_BODY_CHARS = 140;
/** Zone labels are rider text; keep the lock-screen title short. */
export const MAX_ZONE_LABEL_CHARS = 20;
/** Long aircraft names are clipped so the distance always fits the title. */
export const MAX_NAME_CHARS = 24;
const MI_PER_NM = 1.150779;

export type AlertCopyInput = {
  tail: string;
  nickname: string | null;
  role: Mission | string;
  policeUnit?: PoliceUnit;
  lat: number | null;
  lon: number | null;
  alt_ft: number | null;
};

export type AlertBase = {
  /** Title without the per-rider distance. */
  title: string;
  body: string;
  tag: string;
  mission: Mission;
};

export type AlertPayload = {
  title: string;
  body: string;
  tag: string;
  renotify: true;
  data: { url: string; tail: string; role: Mission };
};

/** Short title word for missions that are not Smokey. Police has none. */
const MISSION_TITLE: Record<Mission, string | null> = {
  police: null,
  federal_le: "Federal",
  sar: "Rescue",
  wildfire: "Fire",
  medevac: "Medevac",
  survey: "Survey",
  transport: "Transport",
  unknown: "Unconfirmed",
};

/** Body sentence for missions that are not Smokey. */
const MISSION_BODY: Record<Mission, string | null> = {
  police: null,
  federal_le: "Federal, not Smokey",
  sar: "Rescue run, not Smokey",
  wildfire: "Fire run, not Smokey",
  medevac: "Medical run, not Smokey",
  survey: "Survey work, not Smokey",
  transport: "Transport, not Smokey",
  unknown: "Not confirmed as Smokey",
};

/** Clip by code point, so an emoji or accent is never cut in half. */
function clip(s: string, max: number): string {
  const cps = Array.from(s);
  return cps.length <= max ? s : cps.slice(0, max - 1).join("").trimEnd() + "…";
}

function capitalize(s: string): string {
  return s.length > 0 ? s[0]!.toUpperCase() + s.slice(1) : s;
}

/** "3,500 ft", nearest hundred. Null when unknown or on the ground. */
export function altitudeText(altFt: number | null | undefined): string | null {
  if (typeof altFt !== "number" || !Number.isFinite(altFt) || altFt <= 0) return null;
  const r = Math.max(100, Math.round(altFt / 100) * 100);
  return `${r.toLocaleString("en-US")} ft`;
}

/**
 * Who is up, as the lock screen should lead. A police aircraft whose
 * nickname already says Smokey ("Smokey 4") reads as itself; any other
 * police name ("Guardian One", a bare tail) gets "Smokey" in front so the
 * lock screen still says Smokey. Other missions put the mission first,
 * and a nickname that says Smokey is replaced by the tail: only police
 * read as Smokey.
 */
export function alertWho(nickname: string | null, tail: string, mission: Mission): string {
  const word = MISSION_TITLE[mission];
  let name = clip((nickname ?? "").trim(), MAX_NAME_CHARS);
  if (!name || (word && /smokey/i.test(name))) name = tail.toUpperCase();
  if (word) return `${word} up · ${name}`;
  return /^smokey\b/i.test(name) ? `${name} up` : `Smokey up · ${name}`;
}

/** Everything that is the same for every rider. */
export function alertBase(a: AlertCopyInput): AlertBase {
  const mission = normalizeMission(a.role);
  const place = spokenPlace(a.lat, a.lon);
  const parts = [
    MISSION_BODY[mission],
    place ? capitalize(place.phrase) : null,
    altitudeText(a.alt_ft),
  ].filter((p): p is string => typeof p === "string" && p.length > 0);
  const body = parts.length > 0 ? parts.map((p) => `${p}.`).join(" ") : "Airborne.";
  return {
    title: alertWho(a.nickname, a.tail, mission),
    body: clip(body, MAX_BODY_CHARS),
    tag: `smokey-${a.tail.toUpperCase()}`,
    mission,
  };
}

/**
 * Distance band in statute miles: "under 1 mi", whole miles to 10, then
 * the nearest 5. Coarse on purpose: a lock screen needs "close" or "not
 * close", and the takeoff fix is up to a tick old.
 */
export function distanceBand(nm: number): string {
  const mi = nm * MI_PER_NM;
  if (mi < 1) return "under 1 mi";
  if (mi < 10) return `${Math.round(mi)} mi`;
  return `${Math.round(mi / 5) * 5} mi`;
}

/** Rider label for a zone, short and plain; "your zone" when empty. */
export function zoneName(
  label: string | null | undefined,
  max: number = MAX_ZONE_LABEL_CHARS,
): string {
  const clean = (label ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "your zone";
  return clip(clean, Math.min(MAX_ZONE_LABEL_CHARS, max));
}

/** Nearest saved zone to the fix and its distance, or null. */
export function nearestZone(
  lat: number | null,
  lon: number | null,
  zones: readonly UserZoneSpec[] | undefined,
): { zone: UserZoneSpec; nm: number } | null {
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  let best: { zone: UserZoneSpec; nm: number } | null = null;
  for (const z of zones ?? []) {
    if (!Number.isFinite(z.lat) || !Number.isFinite(z.lon)) continue;
    const nm = haversineNm(lat, lon, z.lat, z.lon);
    if (!best || nm < best.nm) best = { zone: z, nm };
  }
  return best;
}

/** The payload one rider receives. */
export function alertForRider(
  base: AlertBase,
  a: Pick<AlertCopyInput, "tail" | "lat" | "lon">,
  zones?: readonly UserZoneSpec[],
): AlertPayload {
  const near = nearestZone(a.lat, a.lon, zones);
  let title = base.title;
  if (near) {
    // The label takes what is left of the title budget (at least 8), so
    // the distance band is never the part that gets cut.
    const lead = `${base.title} · ${distanceBand(near.nm)} from `;
    const room = Math.max(8, MAX_TITLE_CHARS - Array.from(lead).length);
    title = lead + zoneName(near.zone.label, room);
  }
  return {
    title: clip(title, MAX_TITLE_CHARS),
    body: base.body,
    tag: base.tag,
    renotify: true,
    data: { url: `/plane/${a.tail}`, tail: a.tail, role: base.mission },
  };
}
