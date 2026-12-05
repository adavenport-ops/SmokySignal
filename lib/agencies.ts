// Display names + home turf for the registry's operator codes. Shared by
// /program, the plane pages' structured data and /llms-full.txt. Codes not
// listed here fall back to the raw operator string (agencyName()).
// Copy rules (design/BRAND.md §3): none of the voice-gate words.

export type SpeedEnforcement = {
  /** "yes" needs a source. "no_record": we looked and found none. */
  status: "yes" | "no_record";
  text: string;
  source?: string;
};

export type AgencyInfo = {
  name: string;
  area: string;
  /** /agency/[slug]. Stable once shipped: links and the sitemap use it. */
  slug: string;
  speed?: SpeedEnforcement;
};

const WSP_AVIATION_URL =
  "https://wsp.wa.gov/2023/05/10/aviation-becoming-increasingly-important-tool-for-states-law-enforcement/";

/** What agency pages say when nobody has found a record either way. */
export const NO_SPEED_RECORD: SpeedEnforcement = {
  status: "no_record",
  text: "We found no public record of this agency timing speed from the air.",
};

export const AGENCY: Record<string, AgencyInfo> = {
  WSP: {
    name: "Washington State Patrol",
    area: "Statewide, out of Olympia. The speed-enforcement fleet.",
    slug: "washington-state-patrol",
    speed: {
      status: "yes",
      text: "Yes. WSP flies aerial traffic enforcement, speed included, from its FLIR Cessnas: the aircraft times a car and radios a ground unit.",
      source: WSP_AVIATION_URL,
    },
  },
  "State of WA": {
    name: "State of Washington (WSP-flown)",
    area: "Owned by the state, flown by WSP when the Cessnas can't go.",
    slug: "state-of-washington",
  },
  "Chelan SO": {
    name: "Chelan County Sheriff's Office",
    area: "Wenatchee and the east slopes. Mostly searches and rescues.",
    slug: "chelan-county-sheriff",
  },
  "WA DNR": {
    name: "Washington Department of Natural Resources",
    area: "Wildfire duty, out of Olympia and Yakima.",
    slug: "washington-dnr",
  },
  "Chelan FD1": {
    name: "Chelan County Fire District 1",
    area: "Wenatchee. Fire duty.",
    slug: "chelan-fire-district-1",
  },
  WDFW: {
    name: "Washington Department of Fish and Wildlife",
    area: "Wildlife survey flights, out of Olympia.",
    slug: "washington-fish-and-wildlife",
  },
  "Portland PB": {
    name: "Portland air unit (Oregon, mutual aid)",
    area: "Portland. Has followed a pursuit across the river into Vancouver.",
    slug: "portland-air-unit",
  },
  OSP: {
    name: "Oregon State (mutual aid)",
    area: "Salem. No record we found of regular Washington flights.",
    slug: "oregon-state",
  },
  "Multnomah SO": {
    name: "Multnomah County Sheriff (Oregon, mutual aid)",
    area: "Portland area.",
    slug: "multnomah-county-sheriff",
  },
  "Clackamas SO": {
    name: "Clackamas County Sheriff (Oregon, mutual aid)",
    area: "Oregon City. Likely Oregon only.",
    slug: "clackamas-county-sheriff",
  },
  "Washington Co SO": {
    name: "Washington County Sheriff (Oregon, mutual aid)",
    area: "Hillsboro, west of Portland.",
    slug: "washington-county-sheriff-oregon",
  },
  "Hood River SO": {
    name: "Hood River County Sheriff (Oregon, mutual aid)",
    area: "The Gorge. Use not verified.",
    slug: "hood-river-county-sheriff",
  },
  "Kootenai RAS": {
    name: "Kootenai County Regional Air Support (Idaho, mutual aid)",
    area: "Coeur d'Alene, next door to Spokane.",
    slug: "kootenai-regional-air-support",
  },
  KCSO: {
    name: "King County Sheriff's Office",
    area: "King County, out of Renton.",
    slug: "king-county-sheriff",
  },
  "Pierce SO": {
    name: "Pierce County Sheriff's Department",
    area: "Pierce County, out of Thun Field.",
    slug: "pierce-county-sheriff",
  },
  "Snohomish SO": {
    name: "Snohomish County Sheriff's Office",
    area: "Snohomish County and the mountains east of it.",
    slug: "snohomish-county-sheriff",
  },
  "Spokane SO": {
    name: "Spokane County Sheriff's Office",
    area: "East of the Cascades. Rarely over Puget Sound.",
    slug: "spokane-county-sheriff",
  },
  CBP: {
    name: "U.S. Customs and Border Protection, Air and Marine Operations",
    area: "The northern border and Salish Sea, out of Bellingham and Spokane. Federal, not Smokey.",
    slug: "cbp-air-and-marine",
  },
};

/** Operator code for an agency slug, or null. */
export function agencyCodeBySlug(slug: string): string | null {
  const want = slug.trim().toLowerCase();
  for (const [code, info] of Object.entries(AGENCY)) if (info.slug === want) return code;
  return null;
}

/** /agency/<slug> for an operator code, or null when it has no page. */
export function agencyPath(code: string): string | null {
  const slug = AGENCY[code]?.slug;
  return slug ? `/agency/${slug}` : null;
}

/** Full agency name for an operator code, or the code itself. */
export function agencyName(code: string): string {
  return AGENCY[code]?.name ?? code;
}
