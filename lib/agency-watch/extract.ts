// Agency watch (B60): rules that read an agency post and pull out an
// announced emphasis patrol: dates, roads, counties, focus, whether the
// aircraft is named. Pure and deterministic: no model, no network, so a
// daily run costs nothing and the same post always gives the same answer.
//
// Confidence:
//   high    announce words + a date range that has not ended when posted
//           + a place (statewide, a road, or a county). Published.
//   review  announce words, but no dates or no place. Kept for a person
//           (data/announced-patrols.json can promote it), never shown.
//   null    not an announcement, or a results release about a patrol
//           that ended before the post went up. Dropped.
//
// Tests: lib/agency-watch/extract.test.ts, on real WSP and WTSC posts.

import type { RawPost } from "./parse";

export type Focus = "speed" | "impaired" | "distracted" | "seatbelt" | "motorcycle" | "commercial" | "aggressive";

export type AnnouncedPatrol = {
  /** Stable id from the source URL. */
  id: string;
  agency: string;
  source: string;
  title: string;
  url: string;
  /** ISO timestamp the agency published it. */
  published: string;
  /** YYYY-MM-DD, Pacific. */
  start: string | null;
  end: string | null;
  statewide: boolean;
  /** Road labels as riders write them: "I-90", "SR-26", "US-2". */
  roads: string[];
  /** Ids from lib/corridor.ts for the roads we draw. */
  corridors: string[];
  counties: string[];
  focus: Focus[];
  /** The release names the aircraft or an aviation unit. */
  aircraft: boolean;
  confidence: "high" | "review";
};

const MONTH_SRC =
  "(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\\.?";
const DOW_SRC = "(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,?\\s+";
const ORD_SRC = "(?:\\s?(?:st|nd|rd|th)(?![a-z]))?";
const YEAR_SRC = "(?:,?\\s*(20\\d{2}))?";

const MONTH_INDEX: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function monthNum(name: string): number {
  return MONTH_INDEX[name.slice(0, 3).toLowerCase()] ?? 0;
}

// "July 20", "Friday, Sept. 26", "November 30 th", "March 12th, 2026".
const DATE_RE = new RegExp(`(?:${DOW_SRC})?${MONTH_SRC}\\s+(\\d{1,2})${ORD_SRC}(?!\\d)${YEAR_SRC}`, "gi");
// "April 6-13", "June 26th- 28th, 2026", "November 3rd and 4th".
const SAME_MONTH_RANGE_RE = new RegExp(
  `${MONTH_SRC}\\s+(\\d{1,2})${ORD_SRC}\\s*(?:[-\u2013\u2014]|and|to|through|thru)\\s*(\\d{1,2})${ORD_SRC}(?![\\d:])${YEAR_SRC}`,
  "gi",
);
// What may sit between two dates of one range.
const CONNECTOR_RE =
  /^\s*,?\s*(?:and\s+)?(?:(?:running|continuing|lasting|going)\s+)?(?:through|thru|to|until|till|[-\u2013\u2014])\s*$/i;

// "emphasis" alone is too loose ("with an emphasis on housing"): it needs a
// patrol word after it or a traffic word in front.
const ANNOUNCE_RE =
  /\b(?:emphasis\s+(?:patrols?|enforcement|efforts?|period|campaign)|(?:traffic(?:\s+safety)?|safety|DUI|speed|enforcement|chain|motorcycle|corridor|seat\s?belt|distracted(?:\s+driving)?|impaired(?:\s+driving)?|driving"?)\s+emphasis|high[- ]visibility\s+(?:enforcement|patrols?)|HVE|(?:increased|increasing|extra|additional|focused|saturation)\s+(?:traffic\s+safety\s+)?(?:emphasis\s+)?patrols|(?:DUI|speed|safety)\s+patrols|patrols?\s+(?:will\s+)?increase|increase\s+patrols|click\s+it\s+or\s+ticket|drive\s+sober\s+or\s+get\s+pulled\s+over)\b/i;
const RESULTS_TITLE_RE = /^\s*results?\b|\bresults\s+(?:of|from)\b|\bresults:/i;
// Statewide only when the agencies or the patrols are spread across the
// state. "Students travel across the state" or "a statewide decrease in
// fatalities" is not a statewide patrol.
const STATEWIDE_RE =
  /\bstatewide\s+(?:[\w-]+\s+){0,3}(?:emphasis|patrols?|campaign|effort|enforcement|mobilization)\b|\b(?:agencies|officers|troopers|patrols?)\s+(?:[\w-]+\s+){0,2}(?:across|throughout|around)\s+(?:the\s+state|washington)\b/i;
// A sentence that is about the patrol, for roads in statewide releases.
const PATROL_SENTENCE_RE = /\b(?:patrols?|emphasis|enforcement|presence|focus(?:ed|ing)?)\b/i;
const AIRCRAFT_RE = /\b(?:aviation|aircraft|airplanes?|helicopters?|from\s+the\s+air|aerial)\b/i;

const FOCUS_RULES: ReadonlyArray<[Focus, RegExp]> = [
  ["speed", /\bspeed(?:ing|s)?\b|\btoo\s+fast\b/i],
  ["impaired", /\b(?:DUI|impaired|impairment|sober|alcohol|drunk)\b/i],
  ["distracted", /\bdistract/i],
  ["seatbelt", /\bseat\s?belts?\b|\bbuckle|\bclick\s+it\s+or\s+ticket\b/i],
  ["motorcycle", /\bmotorcycl/i],
  ["commercial", /\b(?:commercial\s+(?:motor\s+)?vehicles?|CMV|chain\s+enforcement|traction\s+devices)\b/i],
  ["aggressive", /\baggressive|following\s+distance|\breckless\b/i],
];

export const WA_COUNTIES = [
  "Adams", "Asotin", "Benton", "Chelan", "Clallam", "Clark", "Columbia", "Cowlitz", "Douglas", "Ferry",
  "Franklin", "Garfield", "Grant", "Grays Harbor", "Island", "Jefferson", "King", "Kitsap", "Kittitas",
  "Klickitat", "Lewis", "Lincoln", "Mason", "Okanogan", "Pacific", "Pend Oreille", "Pierce", "San Juan",
  "Skagit", "Skamania", "Snohomish", "Spokane", "Stevens", "Thurston", "Wahkiakum", "Walla Walla",
  "Whatcom", "Whitman", "Yakima",
] as const;
// Neighbours whose agencies are in the registry. "Washington County"
// (Oregon) is left out: it would match every "Washington" sentence.
const OTHER_COUNTIES = ["Multnomah", "Clackamas", "Hood River", "Kootenai"];
const COUNTY_NAMES = [...WA_COUNTIES, ...OTHER_COUNTIES].sort((a, b) => b.length - a.length);

// US routes in Washington: "Highway 2" is US-2, "Highway 410" is SR-410.
const WA_US_ROUTES = new Set([2, 12, 97, 101, 195, 395, 730]);

const PASS_ROADS: ReadonlyArray<[RegExp, string]> = [
  [/\bSnoqualmie\s+Pass\b/i, "I-90"],
  [/\bStevens\s+Pass\b/i, "US-2"],
  [/\bChinook\s+Pass\b/i, "SR-410"],
  [/\bWhite\s+Pass\b/i, "US-12"],
  [/\bBlewett\s+Pass\b/i, "US-97"],
];

// Road label to lib/corridor.ts id, for the corridors we draw.
const CORRIDOR_BY_ROAD: Record<string, string> = {
  "I-5": "i-5",
  "I-405": "i-405",
  "SR-167": "sr-167",
  "SR-512": "sr-512",
  "SR-16": "sr-16",
  "I-90": "i-90",
  "SR-410": "sr-410",
  "US-2": "us-2",
  "SR-18": "sr-18",
  "US-101": "us-101-hood-canal",
};

type Ymd = { y: number | null; m: number; d: number };
type RangeHit = { at: number; start: Ymd; end: Ymd; openStart?: boolean };

function validDay(m: number, d: number): boolean {
  return m >= 1 && m <= 12 && d >= 1 && d <= 31;
}

function findRanges(s: string): RangeHit[] {
  const hits: RangeHit[] = [];
  for (const m of s.matchAll(SAME_MONTH_RANGE_RE)) {
    const mon = monthNum(m[1] ?? "");
    const a = Number(m[2]);
    const b = Number(m[3]);
    const y = m[4] ? Number(m[4]) : null;
    if (!validDay(mon, a) || !validDay(mon, b) || b < a) continue;
    hits.push({ at: m.index ?? 0, start: { y, m: mon, d: a }, end: { y, m: mon, d: b } });
  }
  const dates = [...s.matchAll(DATE_RE)].map((m) => ({
    at: m.index ?? 0,
    stop: (m.index ?? 0) + m[0].length,
    ymd: { y: m[3] ? Number(m[3]) : null, m: monthNum(m[1] ?? ""), d: Number(m[2]) } as Ymd,
  }));
  for (let i = 0; i + 1 < dates.length; i++) {
    const a = dates[i]!;
    const b = dates[i + 1]!;
    if (!validDay(a.ymd.m, a.ymd.d) || !validDay(b.ymd.m, b.ymd.d)) continue;
    if (!CONNECTOR_RE.test(s.slice(a.stop, b.at))) continue;
    hits.push({ at: a.at, start: a.ymd, end: b.ymd });
  }
  if (hits.length) return hits.sort((x, y) => x.at - y.at);
  // "continuing through Labor Day, Monday, September 7": open start.
  for (const d of dates) {
    const before = s.slice(Math.max(0, d.at - 40), d.at);
    if (/\b(?:through|thru|until|till)\b/i.test(before) && /\b(?:beginning|starting|begins|starts|now)\b/i.test(s.slice(Math.max(0, d.at - 160), d.at))) {
      hits.push({ at: d.at, start: d.ymd, end: d.ymd, openStart: true });
      return hits;
    }
  }
  // One day: "on Wednesday, November 26".
  for (const d of dates) {
    if (/\bon\s+$/i.test(s.slice(Math.max(0, d.at - 4), d.at))) {
      hits.push({ at: d.at, start: d.ymd, end: d.ymd });
      return hits;
    }
  }
  const nye = /\bNew\s+Year'?s\s+Eve\b/i.exec(s);
  if (nye) hits.push({ at: nye.index, start: { y: null, m: 12, d: 31 }, end: { y: null, m: 12, d: 31 } });
  return hits;
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** YYYY-MM-DD in Pacific time. */
export function pacificYmd(ms: number): string {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Resolves a range hit to ISO dates, inferring the year from the post date. */
export function resolveRange(hit: RangeHit, publishedYmd: string): { start: string; end: string } | null {
  const pubYear = Number(publishedYmd.slice(0, 4));
  let sy = hit.start.y ?? hit.end.y ?? pubYear;
  let start = iso(sy, hit.start.m, hit.start.d);
  // A bare "January 2" in a late-December post means next year.
  if (hit.start.y == null && hit.end.y == null && daysBetween(start, publishedYmd) > 60) {
    sy += 1;
    start = iso(sy, hit.start.m, hit.start.d);
  }
  let ey = hit.end.y ?? sy;
  if (hit.end.y == null && hit.end.m < hit.start.m) ey = sy + 1;
  const end = iso(ey, hit.end.m, hit.end.d);
  if (Number.isNaN(Date.parse(`${start}T00:00:00Z`)) || Number.isNaN(Date.parse(`${end}T00:00:00Z`))) return null;
  if (hit.openStart) return { start: publishedYmd <= end ? publishedYmd : end, end };
  if (end < start) return null;
  // Ranges longer than four months are campaigns, not patrols we can place.
  if (daysBetween(start, end) > 124) return null;
  return { start, end };
}

// Agencies write US-2 as "SR 2" and "Highway 2"; riders read the sign.
function roadLabel(prefix: string, n: number): string {
  const p = prefix.toUpperCase().replace(/[.\s]/g, "");
  if (p === "I" || p.startsWith("INTERSTATE")) return `I-${n}`;
  return WA_US_ROUTES.has(n) ? `US-${n}` : `SR-${n}`;
}

/** Road labels named in the text, in order of first mention. */
export function findRoads(s: string): string[] {
  const out: string[] = [];
  const add = (r: string) => {
    if (!out.includes(r)) out.push(r);
  };
  const re =
    /\b(I-?|Interstate\s+|SR\s*-?\s*|State\s+Routes?\s+|State\s+Highways?\s+|Highways?\s+|Hwy\.?\s*|US\s*-?\s*|U\.S\.\s*)(\d{1,3})((?:\s*(?:,|&|and)\s*\d{1,3}\b)*)/g;
  for (const m of s.matchAll(re)) {
    const prefix = (m[1] ?? "").replace(/-$/, "").trim();
    const first = Number(m[2]);
    if (!first) continue;
    // "I" alone needs a hyphen or a digit right after it: "I-5", "I90".
    if (/^I$/.test(prefix) && !/^I-?\d/.test(m[0])) continue;
    add(roadLabel(prefix, first));
    for (const extra of (m[3] ?? "").match(/\d{1,3}/g) ?? []) add(roadLabel(prefix, Number(extra)));
  }
  for (const [re2, road] of PASS_ROADS) if (re2.test(s)) add(road);
  return out;
}

/** County names in front of "County" or "counties", as a list may run: "Spokane, Whitman and Adams counties". */
export function findCounties(s: string): string[] {
  const out: string[] = [];
  for (const m of s.matchAll(/\bcount(?:y|ies)\b/gi)) {
    const at = m.index ?? 0;
    let window = s.slice(Math.max(0, at - 90), at);
    // Stay inside the sentence.
    const cut = Math.max(window.lastIndexOf(". "), window.lastIndexOf("; "));
    if (cut >= 0) window = window.slice(cut + 2);
    for (const name of COUNTY_NAMES) {
      const re = new RegExp(`\\b${name}\\b`);
      if (re.test(window) && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

function splitSentences(s: string): string[] {
  return s.split(/(?<=[.?])\s+(?=["A-Z])/);
}

export function findFocus(s: string): Focus[] {
  return FOCUS_RULES.filter(([, re]) => re.test(s)).map(([f]) => f);
}

/** FNV-1a, two seeds, as 12 hex chars. Stable across runtimes. */
export function stableId(s: string): string {
  const h = (seed: number) => {
    let x = seed >>> 0;
    for (let i = 0; i < s.length; i++) {
      x ^= s.charCodeAt(i);
      x = Math.imul(x, 0x01000193) >>> 0;
    }
    return x.toString(16).padStart(8, "0");
  };
  return (h(0x811c9dc5) + h(0x01000193)).slice(0, 12);
}

/** Cheap pre-check: is this worth a second fetch or a full read. */
export function looksLikeAnnouncement(s: string): boolean {
  return ANNOUNCE_RE.test(s);
}

/** Reads one post. Null when it is not an announcement we can use. */
export function extractPatrol(post: RawPost): AnnouncedPatrol | null {
  const body = `${post.title}. ${post.text}`;
  if (!ANNOUNCE_RE.test(body)) return null;
  if (RESULTS_TITLE_RE.test(post.title)) return null;

  const publishedYmd = pacificYmd(Date.parse(post.published));
  let start: string | null = null;
  let end: string | null = null;
  for (const hit of findRanges(body)) {
    const r = resolveRange(hit, publishedYmd);
    if (r) {
      start = r.start;
      end = r.end;
      break;
    }
  }
  // Over before it was posted: a results release.
  if (end && end < publishedYmd) return null;

  const statewide = STATEWIDE_RE.test(body);
  // A statewide release names roads in passing ("killed on I-5 north of
  // Marysville"); keep only the ones in a sentence about the patrol.
  const roads = statewide
    ? [...new Set(splitSentences(body).filter((x) => PATROL_SENTENCE_RE.test(x)).flatMap(findRoads))]
    : findRoads(body);
  const corridors = roads.map((r) => CORRIDOR_BY_ROAD[r]).filter((c): c is string => Boolean(c));
  const counties = statewide ? [] : findCounties(body);
  const placed = statewide || roads.length > 0 || counties.length > 0;

  return {
    id: stableId(post.url),
    agency: post.agency,
    source: post.source,
    title: post.title,
    url: post.url,
    published: post.published,
    start,
    end,
    statewide,
    roads,
    corridors,
    counties,
    focus: findFocus(body),
    aircraft: AIRCRAFT_RE.test(body),
    confidence: start && end && placed ? "high" : "review",
  };
}
