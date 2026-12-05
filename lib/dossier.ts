// Aircraft dossiers (B40). One reviewed file per aircraft in
// data/dossiers/<tail>.json, written by scripts/dossier.ts from the
// hand-built list (data/wa-gov-aircraft.json) and the FAA releasable
// database, then read by /plane/[tail] next to the logbook.
//
// Pure: no KV, no fs. The script builds files here; the page folds a file,
// the registry entry and the logbook into the card it shows.
//
// Agency and aircraft facts only. Never crew: no names, no pilots, no
// deputies. docs/dossiers.md has the review checklist.

import { agencyName, agencyPath } from "./agencies";
import { airportById } from "./airports";
import type { Logbook } from "./logbook";
import type { FleetEntry } from "./types";

export const DOSSIER_VERSION = 1;
/** Fewest known departures before we name a base from the tracks. */
export const BASE_MIN_DEPARTURES = 3;
/** Share of known departures one field needs to be called the base. */
export const BASE_MIN_SHARE = 0.5;
export const MAX_FACTS = 5;
/** Months shown on the card (the logbook has the full run). */
export const CARD_MONTHS = 3;

export type DossierFact = {
  text: string;
  source: string;
  /** "script" facts are rebuilt each run; "hand" facts are kept as written. */
  by: "script" | "hand";
};

export type DossierFile = {
  version: number;
  tail: string;
  /** Unit as the list names it, e.g. "WSP Aviation Section". */
  unit: string | null;
  /** Base on the list (ICAO), from agency sources or the FAA address. */
  registry_base: string | null;
  faa: {
    model: string | null;
    year: number | null;
    serial: string | null;
    owner: string | null;
    owner_city_state: string | null;
    status: string | null;
    /** ISO dates, null when the FAA file was not on hand. */
    cert_issued: string | null;
    last_action: string | null;
    expires: string | null;
    url: string;
  };
  facts: DossierFact[];
  /** Set by a person after the docs/dossiers.md checklist. */
  reviewed: boolean;
  /** ISO date the script last wrote this file. */
  built: string;
};

/** The fields of a data/wa-gov-aircraft.json row the script reads. */
export type DossierListRow = {
  tail: string;
  faa_model?: string | null;
  year_mfr?: number | null;
  serial?: string | null;
  faa_owner?: string | null;
  faa_owner_city_state?: string | null;
  faa_status?: string | null;
  faa_expiration?: string | null;
  operator?: string | null;
  base_icao?: string | null;
  patrol_areas?: string | null;
  patrol_area_sources?: string[] | null;
};

/** FAA MASTER dates for one tail (YYYYMMDD or ""). */
export type DossierFaaDates = { certIssue: string; lastAction: string; expiration: string };

// Brand voice (design/BRAND.md §3). Owner names and list text can carry
// words the product never prints; a fact that would is dropped or reworded.
const BANNED = /\b(?:police|cops?|law enforcement|drones?|surveil\w*)\b/i;
/** Crew words: a fact that mentions people flying it is not ours to print. */
const CREW = /\b(?:pilot|deputy|deputies|officer|trooper|sergeant|sgt|crew|tfo)\b/i;

export function faaUrl(tail: string): string {
  return `https://registry.faa.gov/AircraftInquiry/Search/NNumberResult?nNumberTxt=${tail.toUpperCase()}`;
}

/** "20190314" → "2019-03-14"; "09/30/2029" → "2029-09-30"; else null. */
export function isoDate(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[1]}-${m[2]}`;
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? s : null;
}

/** "WASHINGTON STATE PATROL" → "Washington State Patrol". Keeps short acronyms. */
export function titleCase(s: string): string {
  const keep = new Set(["WA", "OR", "ID", "US", "USA", "DNR", "FD", "LLC", "USDA", "FEPP", "DHS", "II", "III", "AMO"]);
  const small = new Set(["of", "and", "the", "for", "de"]);
  return s
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => {
      if (keep.has(w.toUpperCase()) || /\d/.test(w)) return w.toUpperCase();
      if (i > 0 && small.has(w)) return w;
      return w.replace(/(^|[-/])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());
    })
    .join(" ");
}

/** "OLYMPIA WA" → "Olympia, WA". */
export function cityState(s: string): string {
  const m = /^(.*\S)\s+([A-Z]{2})$/.exec(s.trim());
  return m ? `${titleCase(m[1]!)}, ${m[2]}` : titleCase(s);
}

/** "2026-11-05" → "5 November 2026". */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  return `${d} ${months[(m ?? 1) - 1]} ${y}`;
}

/** First clause of the list's patrol-area text, if it reads cleanly. */
export function firstClause(text: string | null | undefined, max = 150): string | null {
  const s = (text ?? "").trim();
  if (!s) return null;
  const cut = s
    .split(/(?<=[.;])\s/)[0]!
    .replace(/[.;]$/, "")
    .replace(/\s*\([^)]*\)/g, "")
    .trim();
  if (cut.length < 8 || cut.length > max) return null;
  return cut;
}

function clean(text: string): boolean {
  return !BANNED.test(text) && !CREW.test(text) && !/!/.test(text);
}

/** Facts the script can stand behind, each from a source we can cite. */
export function scriptFacts(row: DossierListRow, faa: DossierFile["faa"]): DossierFact[] {
  const out: DossierFact[] = [];
  const add = (text: string, source: string | null | undefined) => {
    if (source && /^https:\/\//.test(source) && clean(text)) out.push({ text, source, by: "script" });
  };
  const where = faa.owner_city_state ? cityState(faa.owner_city_state) : null;
  if (faa.owner && !BANNED.test(faa.owner)) {
    add(`The FAA registry lists ${titleCase(faa.owner)}${where ? ` of ${where}` : ""} as the registered owner.`, faa.url);
  } else if (where) {
    // Owner names we don't print: say where it is registered instead.
    add(`The FAA registry has it registered to the agency in ${where}.`, faa.url);
  }
  if (faa.model) {
    const what = [faa.year ? String(faa.year) : null, titleCase(faa.model)].filter(Boolean).join(" ");
    add(`Built as a ${what}${faa.serial ? `, serial ${faa.serial}` : ""}.`, faa.url);
  }
  if (faa.cert_issued && faa.expires) {
    add(
      `Its current FAA registration was issued ${longDate(faa.cert_issued)} and runs to ${longDate(faa.expires)}.`,
      faa.url,
    );
  } else if (faa.expires) {
    add(`Its FAA registration runs to ${longDate(faa.expires)}.`, faa.url);
  }
  const area = firstClause(row.patrol_areas);
  const src = row.patrol_area_sources?.find((u) => /^https:\/\//.test(u));
  if (area && src) add(`Where it works, per public reporting: ${area}.`, src);
  return out;
}

/**
 * Build (or rebuild) one tail's file. Hand facts and the reviewed flag
 * from the previous file survive; script facts are rebuilt. A rebuild
 * that changes any script fact clears `reviewed`.
 */
export function buildDossierFile(input: {
  entry: Pick<FleetEntry, "tail" | "operator">;
  row: DossierListRow;
  dates: DossierFaaDates | null;
  prev: DossierFile | null;
  today: string;
}): DossierFile {
  const { entry, row, dates, prev, today } = input;
  const tail = entry.tail.toUpperCase();
  const faa: DossierFile["faa"] = {
    model: row.faa_model ?? null,
    year: row.year_mfr ?? null,
    serial: row.serial ?? null,
    owner: row.faa_owner ?? null,
    owner_city_state: row.faa_owner_city_state ?? null,
    status: row.faa_status ?? null,
    cert_issued: isoDate(dates?.certIssue) ?? prev?.faa.cert_issued ?? null,
    last_action: isoDate(dates?.lastAction) ?? prev?.faa.last_action ?? null,
    expires: isoDate(dates?.expiration) ?? isoDate(row.faa_expiration) ?? null,
    url: faaUrl(tail),
  };
  const fresh = scriptFacts(row, faa);
  const hand = (prev?.facts ?? []).filter((f) => f.by === "hand");
  const facts = [...fresh, ...hand].slice(0, MAX_FACTS);
  const prevScript = JSON.stringify((prev?.facts ?? []).filter((f) => f.by === "script"));
  const same = prevScript === JSON.stringify(fresh);
  return {
    version: DOSSIER_VERSION,
    tail,
    unit: row.operator ?? null,
    registry_base: row.base_icao ?? null,
    faa,
    facts,
    reviewed: Boolean(prev?.reviewed && same),
    built: today,
  };
}

/** Problems that keep a file off the page. Empty = fine. */
export function validateDossier(f: DossierFile): string[] {
  const out: string[] = [];
  if (!/^N[0-9A-Z]{1,5}$/.test(f.tail)) out.push(`bad tail ${f.tail}`);
  if (f.facts.length < 2) out.push(`${f.tail}: ${f.facts.length} facts, need 2 to ${MAX_FACTS}`);
  if (f.facts.length > MAX_FACTS) out.push(`${f.tail}: ${f.facts.length} facts, at most ${MAX_FACTS}`);
  for (const fact of f.facts) {
    if (!/^https:\/\//.test(fact.source)) out.push(`${f.tail}: fact without an https source`);
    if (!clean(fact.text)) out.push(`${f.tail}: fact breaks the voice or crew rule: ${fact.text}`);
  }
  return out;
}

// ------------------------------------------------------------------ card

export type DossierView = {
  tail: string;
  agency: string;
  /** /agency/<slug>, null when the agency has no page. */
  agencyHref: string | null;
  unit: string | null;
  type: string;
  year: number | null;
  /** Base on file (registry entry), e.g. "KOLM Olympia". */
  baseOnFile: string | null;
  /** Base from the aircraft's own takeoffs, when the tracks say so. */
  baseFromTracks: { id: string; name: string; count: number; of: number } | null;
  registered: string | null;
  expires: string | null;
  months: { month: string; flights: number; hours: number }[];
  /** Busiest 3-hour Pacific window, "06:00 to 09:00". */
  usualHours: string | null;
  usualRoads: string[];
  facts: DossierFact[];
  reviewed: boolean;
};

function hh(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

/** Departure field that most takeoffs used, if the tracks are clear enough. */
export function baseFromDepartures(
  departures: ReadonlyArray<{ id: string; count: number }>,
  known: number,
): { id: string; name: string; count: number; of: number } | null {
  if (known < BASE_MIN_DEPARTURES) return null;
  const top = [...departures].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))[0];
  if (!top || top.count / known < BASE_MIN_SHARE) return null;
  const ap = airportById(top.id);
  return { id: top.id, name: ap?.name ?? top.id, count: top.count, of: known };
}

export function dossierView(
  entry: FleetEntry,
  file: DossierFile | null,
  lb: Logbook | null,
): DossierView {
  const roads = (lb?.station.corridors ?? [])
    .filter((c) => c.s >= 60)
    .slice(0, 2)
    .map((c) => (c.place ? `${c.road} near ${c.place}` : c.road));
  const anyFlights = (lb?.months ?? []).some((m) => m.sorties > 0);
  const months = (anyFlights ? (lb?.months ?? []) : [])
    .slice(-CARD_MONTHS)
    .reverse()
    .map((m) => ({ month: m.month, flights: m.sorties, hours: Math.round(m.airborne_s / 360) / 10 }));
  return {
    tail: entry.tail,
    agency: agencyName(entry.operator),
    agencyHref: agencyPath(entry.operator),
    unit: file?.unit && clean(file.unit) ? file.unit.replace(/\s*\(.*\)$/, "") : null,
    type: entry.model,
    year: file?.faa.year ?? null,
    baseOnFile: entry.base || null,
    baseFromTracks: lb ? baseFromDepartures(lb.departures, lb.departures_known) : null,
    registered: file?.faa.cert_issued ?? null,
    expires: file?.faa.expires ?? null,
    months,
    usualHours: lb?.peak_hours ? `${hh(lb.peak_hours.start)} to ${hh(lb.peak_hours.end)}` : null,
    usualRoads: roads,
    facts: file && validateDossier(file).length === 0 ? file.facts : [],
    reviewed: file?.reviewed ?? false,
  };
}

/** One-line summary for meta descriptions and llms text. */
export function dossierSentence(v: DossierView): string {
  const parts = [`${v.tail} is ${v.year ? `a ${v.year}` : "a"} ${v.type} flown by the ${v.agency}`];
  if (v.baseFromTracks) parts.push(`most often taking off from ${v.baseFromTracks.name}`);
  else if (v.baseOnFile) parts.push(`based at ${v.baseOnFile}`);
  return `${parts.join(", ")}.`;
}
