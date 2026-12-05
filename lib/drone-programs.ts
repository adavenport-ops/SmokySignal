// Drone programs by agency (B41). Which agencies we track run drone
// programs, since when, whether they fly drones as first responders, and
// where that comes from. data/drone-programs.json, built from EFF's
// Atlas of Surveillance (CC BY 4.0, attributed) plus FAA waivers and
// agency or news pages; `npm run drone-programs -- --atlas <csv>` lists
// Atlas rows for registry agencies to review against it.
//
// No live positions: police drones rarely broadcast ADS-B and Remote ID
// is local radio. This is a record of programs, not a feed.
//
// Shown only on agency pages and the /program agency cards
// (components/DronePrograms.tsx); the voice gate allows the word there.

import data from "../data/drone-programs.json";
import { AGENCY } from "./agencies";

export type DroneSource = { url: string; label: string; date: string };

export type DroneProgram = {
  code: string;
  program: "yes" | "no_record";
  since: string | null;
  /** Drone as first responder: drones launched to 911 calls. */
  dfr: "yes" | "no_record";
  text: string;
  /** Atlas of Surveillance record id, when the row came from there. */
  atlas: string | null;
  sources: DroneSource[];
};

export type DroneFile = {
  version: number;
  checked: string;
  attribution: { name: string; url: string; license: string };
  agencies: DroneProgram[];
};

export const DRONES = data as DroneFile;

export const NO_DRONE_RECORD = "We found no public record of a drone program in the sources we checked.";

/** The record for an operator code, or a "no record" stand-in. */
export function droneProgram(code: string, file: DroneFile = DRONES): DroneProgram {
  return (
    file.agencies.find((a) => a.code === code) ?? {
      code,
      program: "no_record",
      since: null,
      dfr: "no_record",
      text: NO_DRONE_RECORD,
      atlas: null,
      sources: [],
    }
  );
}

/** Problems that would put a wrong or unsourced claim on a page. */
export function validateDrones(file: DroneFile): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const a of file.agencies) {
    if (!AGENCY[a.code]) out.push(`${a.code}: not an agency code in lib/agencies.ts`);
    if (seen.has(a.code)) out.push(`${a.code}: listed twice`);
    seen.add(a.code);
    if (a.program === "yes" && a.sources.length === 0) out.push(`${a.code}: program yes without a source`);
    if (a.dfr === "yes" && a.program !== "yes") out.push(`${a.code}: first-responder flights without a program`);
    for (const s of a.sources) {
      if (!/^https:\/\//.test(s.url)) out.push(`${a.code}: source is not https: ${s.url}`);
      if (!s.label.trim()) out.push(`${a.code}: source without a label`);
    }
    if (a.atlas !== null && !/^AOS\d{6}$/.test(a.atlas)) out.push(`${a.code}: bad Atlas id ${a.atlas}`);
    if (/!/.test(a.text)) out.push(`${a.code}: exclamation mark`);
    if (/\b(?:police|cops?|law enforcement|surveil\w*)\b/i.test(a.text)) out.push(`${a.code}: banned word in text`);
    if (/\b(?:live|real[- ]time|tracking)\b/i.test(a.text)) out.push(`${a.code}: text implies live positions`);
  }
  return out;
}

/** Short line for the /program agency card. */
export function droneLine(p: DroneProgram): string | null {
  if (p.program !== "yes") return null;
  return p.dfr === "yes" ? "Drone program, with first-responder flights" : "Drone program";
}
