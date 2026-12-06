// /state/[st] (B37): one plain page per covered state that answers "does
// this state time speed from the air?" with sources, plus the aircraft we
// track there. WA, OR and ID only (rollout decision 2026-12-06); the
// national push (B36) stays blocked. Pure; the page reads the registry.
//
// Every "yes" carries a source. "no_record" means we looked
// (docs/research/us-police-aircraft-2026-11.md,
// docs/registry-research-2026-11.md) and found none.
// Copy rules (design/BRAND.md §3): none of the voice-gate words.

import type { FleetEntry } from "./types";
import { normalizeMission } from "./mission";
import { AGENCY } from "./agencies";

export type StateSlug = "wa" | "or" | "id";

export type StateSource = { label: string; url: string };

export type StatePage = {
  slug: StateSlug;
  code: "WA" | "OR" | "ID";
  name: string;
  /** Aerial speed enforcement, as far as public records show. */
  status: "yes" | "no_record";
  /** One-sentence answer, also the FAQ answer in JSON-LD. */
  answer: string;
  /** Supporting paragraphs, plain prose. */
  detail: string[];
  sources: StateSource[];
  /** What SmokySignal does for riders in this state today. */
  coverage: string;
  /** Agency codes (lib/agencies.ts) with pages, in display order. */
  agencies: string[];
};

const WSP_2023 = "https://wsp.wa.gov/2023/05/10/aviation-becoming-increasingly-important-tool-for-states-law-enforcement/";
const AP_2012 =
  "https://www.police1.com/airborne-maritime/articles/some-states-trim-use-of-planes-in-speed-enforcement-nVjIGLd77bN8t66i/";
const ISP_CAMPAIGN =
  "https://isp.idaho.gov/border-to-border-western-states-speed-education-and-enforcement-campaign-june-25-26-27";
const FAA_REGISTRY = "https://registry.faa.gov/aircraftinquiry/";

export const STATE_PAGES: Readonly<Record<StateSlug, StatePage>> = {
  wa: {
    slug: "wa",
    code: "WA",
    name: "Washington",
    status: "yes",
    answer:
      "Yes. The Washington State Patrol flies aerial traffic enforcement, speed included: a plane times a car between marks and radios a ground unit to make the stop.",
    detail: [
      "WSP's aviation section flies FLIR-equipped Cessnas out of Olympia. The State Patrol calls aviation an increasingly important tool for its work.",
      "The program was cut back after the 2009 budget cuts, as it was in several states, but it never ended. County sheriff air units also fly over Washington roads, mostly for searches, pursuits and rescues.",
    ],
    sources: [
      { label: "WSP, 2023", url: WSP_2023 },
      { label: "AP, 2012", url: AP_2012 },
    ],
    coverage:
      "Full coverage. SmokySignal watches every Washington patrol and sheriff aircraft on its list live, logs every flight, and says which road a bird is working.",
    agencies: ["WSP", "KCSO", "Pierce SO", "Snohomish SO", "Spokane SO", "Chelan SO"],
  },
  or: {
    slug: "or",
    code: "OR",
    name: "Oregon",
    status: "no_record",
    answer:
      "We found no public record of Oregon's state troopers (OSP) timing speed from the air today. OSP and several Oregon county and city air units do fly aircraft.",
    detail: [
      "Four Cessnas are registered with the FAA to the State of Oregon for OSP. We found no published program, press release or court record of them timing traffic in recent years.",
      "Portland's air unit has followed pursuits across the Columbia into Vancouver, which is why Oregon aircraft appear on SmokySignal as mutual aid.",
    ],
    sources: [{ label: "FAA aircraft registry", url: FAA_REGISTRY }],
    coverage:
      "Partial. SmokySignal tracks the Oregon state, county and city aircraft on its list when public receivers hear them, mostly near Portland and the Columbia. Oregon roads have no corridor pages yet.",
    agencies: ["OSP", "Portland PB", "Multnomah SO", "Clackamas SO", "Washington Co SO", "Hood River SO"],
  },
  id: {
    slug: "id",
    code: "ID",
    name: "Idaho",
    status: "no_record",
    answer:
      "We found no public record of Idaho's state troopers (ISP) timing speed from the air. No aircraft are registered to ISP with the FAA, and its published speed campaigns are ground work.",
    detail: [
      "The state's King Air and other planes belong to the Idaho Transportation Department's aeronautics division and fly transport and aviation work.",
      "Kootenai County's air support unit in Coeur d'Alene has helped Spokane County, so it appears on SmokySignal as mutual aid.",
    ],
    sources: [
      { label: "ISP speed campaign", url: ISP_CAMPAIGN },
      { label: "FAA aircraft registry", url: FAA_REGISTRY },
    ],
    coverage:
      "Partial. SmokySignal tracks the north Idaho air unit on its list near Spokane and Coeur d'Alene. Idaho roads have no corridor pages yet.",
    agencies: ["Kootenai RAS"],
  },
};

export const STATE_SLUGS = Object.keys(STATE_PAGES) as StateSlug[];

export function statePage(slug: string): StatePage | null {
  const key = slug.trim().toLowerCase();
  return (STATE_PAGES as Record<string, StatePage>)[key] ?? null;
}

/** "WA", "OR" or "ID" from a registry base ("Salem, OR", "KOLM Olympia"). Unmarked bases are Washington. */
export function stateOfEntry(e: Pick<FleetEntry, "base">): "WA" | "OR" | "ID" {
  if (/,\s*OR\b/.test(e.base)) return "OR";
  if (/,\s*ID\b/.test(e.base)) return "ID";
  return "WA";
}

/**
 * Aircraft shown on a state page. Washington lists its Smokey-class
 * (patrol and sheriff) aircraft; Oregon and Idaho list everything based
 * there, since all of it is mutual aid.
 */
export function stateFleet(page: StatePage, fleet: readonly FleetEntry[]): FleetEntry[] {
  return fleet
    .filter((f) => stateOfEntry(f) === page.code)
    .filter((f) => page.code !== "WA" || (normalizeMission(f.role) === "police" && f.scope !== "mutual_aid"))
    .sort((a, b) => a.operator.localeCompare(b.operator) || a.tail.localeCompare(b.tail));
}

/** Agencies on the page that have an /agency page. */
export function stateAgencies(page: StatePage): { code: string; name: string; slug: string }[] {
  return page.agencies
    .filter((c) => AGENCY[c])
    .map((c) => ({ code: c, name: AGENCY[c]!.name, slug: AGENCY[c]!.slug }));
}

export function stateTitle(page: StatePage): string {
  return `Aircraft speed enforcement in ${page.name}`;
}

export function stateQuestion(page: StatePage): string {
  return `Does ${page.name} use aircraft for speed enforcement?`;
}

/** Meta description, at most 160 characters. */
export function stateMetaDescription(page: StatePage): string {
  const lead = page.status === "yes" ? "Yes" : "No public record";
  return `${stateQuestion(page)} ${lead}. Sources, the aircraft we track there and a link to the live map.`;
}
