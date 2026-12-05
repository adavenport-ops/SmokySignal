// Drones on ADS-B. The regional circle every tick already returns every
// aircraft the networks hear, tagged with an ADS-B emitter category. B6
// is "unmanned aerial vehicle". This picks those rows out so riders see
// any drone that broadcasts, whoever flies it.
//
// What this cannot see, and why the strip says so (content/help-drones.md):
// - Small drones (Part 107, under 55 lb) may not transmit ADS-B Out
//   without FAA authorisation (14 CFR 107.53), so police quadcopters
//   do not show up here.
// - Remote ID (14 CFR Part 89) is a short-range Bluetooth / Wi-Fi
//   broadcast with no public network feed, and it carries a serial
//   number, not an agency.
// So a B6 row is a large UAV flying with a transponder (federal, military,
// test programmes), not a sheriff's quadcopter. Copy says "drone on
// ADS-B", never whose it is unless the registry says so.
//
// Pure and client-safe.

import type { NormalizedAc, UasContact } from "./types";

/** ADS-B emitter category for an unmanned aerial vehicle. */
export const UAS_CATEGORY = "B6";

export const DRONES_HELP_PATH = "/help/drones";
export const DRONES_HELP_TITLE = "Drones: what SmokySignal can and can't see";
export const DRONES_HELP_DESCRIPTION =
  "Why police drones don't show on the map, what Remote ID is, and the one kind of drone SmokySignal does show: unmanned aircraft that broadcast ADS-B.";

export function isUas(ac: Pick<NormalizedAc, "category">): boolean {
  return typeof ac.category === "string" && ac.category.trim().toUpperCase() === UAS_CATEGORY;
}

/** Every B6 row this tick, positioned ones first, capped. */
export function uasContacts(raw: readonly NormalizedAc[], cap = 10): UasContact[] {
  const out: UasContact[] = [];
  const seen = new Set<string>();
  for (const ac of raw) {
    if (!isUas(ac)) continue;
    const hex = ac.hex.toLowerCase();
    if (seen.has(hex)) continue;
    seen.add(hex);
    const c: UasContact = { hex };
    if (ac.r) c.r = ac.r;
    const flight = ac.flight?.trim();
    if (flight) c.flight = flight;
    if (typeof ac.lat === "number" && typeof ac.lon === "number") {
      c.lat = ac.lat;
      c.lon = ac.lon;
    }
    if (typeof ac.alt_baro === "number") c.altitude_ft = ac.alt_baro;
    if (ac.alt_baro === "ground") c.on_ground = true;
    if (typeof ac.gs === "number") c.ground_speed_kt = ac.gs;
    if (ac.src) c.src = ac.src;
    out.push(c);
  }
  out.sort((a, b) => Number(b.lat !== undefined) - Number(a.lat !== undefined));
  return out.slice(0, cap);
}

/** Display name: registration, else callsign, else hex. */
export function uasName(c: UasContact): string {
  return c.r ?? c.flight ?? c.hex.toUpperCase();
}

/** One rider line per contact. No agency, no guess at who flies it. */
export function uasLine(c: UasContact): string {
  const parts = [uasName(c)];
  if (c.on_ground) parts.push("on the ground");
  else if (typeof c.altitude_ft === "number") parts.push(`${Math.round(c.altitude_ft).toLocaleString("en-US")} ft`);
  if (!c.on_ground && typeof c.ground_speed_kt === "number") parts.push(`${Math.round(c.ground_speed_kt)} kt`);
  if (c.lat === undefined) parts.push("no position");
  return parts.join(" · ");
}

/** Headline for the strip. Null when there is nothing to show. */
export function uasHeadline(contacts: readonly UasContact[]): string | null {
  const airborne = contacts.filter((c) => !c.on_ground).length;
  if (contacts.length === 0) return null;
  if (airborne === 0) return contacts.length === 1 ? "A drone is on ADS-B, on the ground" : `${contacts.length} drones on ADS-B, on the ground`;
  return airborne === 1 ? "A drone is up on ADS-B" : `${airborne} drones up on ADS-B`;
}
