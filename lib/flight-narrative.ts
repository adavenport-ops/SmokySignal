// A short written account of one flight session (B46): where it took off,
// where it worked and for how long, how many loops, where it landed.
//
// Pure: no I/O. Built only from the session's track points and the
// registry's mission label, so it says what the track shows and nothing
// about why. Times are Pacific, 24-hour. Used on /flight/[tail]/[flightId]
// (body and meta description).

import { airportById, inferArrival, inferDeparture } from "./airports";
import { corridorRoad } from "./flight-detail";
import { detectOrbits, type OrbitSegment } from "./orbit";
import { haversineNm } from "./geo";
import { PLACES, areaName, nearestPlaceName } from "./places";
import { missionLabel } from "./role-display";
import { DESCRIPTION_LIMIT, firstThatFits } from "./seo/meta-fit";
import { fmtDurationHuman, formatTs } from "./time";
import type { TrackPoint } from "./tracks";

/** Places within this distance of the track count as "passed over". */
export const PASS_NEAR_NM = 4;
/** Most towns named in one sentence. */
export const MAX_PLACES = 3;
/** Most corridors named for the pattern work. */
export const MAX_CORRIDORS = 2;
/**
 * A field counts as where the flight took off (or landed) only when the
 * first (or last) fix is this close to it. A session that starts already
 * up, a few miles out, is "first picked up near", not "took off from".
 */
export const ENDPOINT_NM = 2;

export type NarrativeInput = {
  tail: string;
  nickname: string | null;
  /** Registry mission (lib/mission.ts); only its label is used. */
  role: string;
  points: ReadonlyArray<Pick<TrackPoint, "lat" | "lon" | "ts" | "alt"> & Partial<TrackPoint>>;
  inProgress?: boolean;
};

export type FlightNarrative = {
  /** Sentences in reading order. */
  sentences: string[];
  /** The sentences joined with spaces. */
  text: string;
  /** A meta description, at most DESCRIPTION_LIMIT characters. */
  description: string;
  /** Structured facts the text was built from, for tests and callers. */
  facts: NarrativeFacts;
};

export type NarrativeFacts = {
  name: string;
  mission: string;
  start_ts: number;
  end_ts: number;
  duration_s: number;
  dep: { id: string; name: string } | null;
  arr: { id: string; name: string } | null;
  firstNear: string | null;
  lastNear: string | null;
  /** Corridor work, most time first: "I-5 near Fife". */
  worked: string[];
  /** "near Graham" / "in Southwest WA" for pattern centres when no corridor matched. */
  workedNear: string[];
  pattern_s: number;
  loops: number;
  /** Towns the track passed, in the order it reached them. */
  passed: string[];
};

function cleanPoints(points: NarrativeInput["points"]): TrackPoint[] {
  return points
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Number.isFinite(p.ts))
    .map((p) => ({ spd: null, trk: null, ...p }) as TrackPoint)
    .sort((a, b) => a.ts - b.ts);
}

function field(
  id: string | null | undefined,
  edge: { lat: number; lon: number },
): { id: string; name: string } | null {
  if (!id) return null;
  const a = airportById(id);
  if (a && haversineNm(edge.lat, edge.lon, a.lat, a.lon) > ENDPOINT_NM) return null;
  return { id, name: a?.name ?? id };
}

function fieldText(f: { id: string; name: string }): string {
  return f.name === f.id ? f.id : `${f.name} (${f.id})`;
}

/** "a", "a and b", "a, b and c". */
export function joinList(items: ReadonlyArray<string>): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "I-5 · Fife" → "I-5 near Fife"; a bare corridor name stays as it is. */
export function corridorPhrase(label: string): string {
  const road = corridorRoad(label);
  const place = label.split(" · ")[1]?.trim();
  return place ? `${road} near ${place}` : road;
}

/**
 * Towns the track came within PASS_NEAR_NM of. The MAX_PLACES towns with
 * the most fixes near them, listed in the order the flight reached them.
 * Fields named as departure or arrival are left out by the caller.
 */
export function placesPassed(points: ReadonlyArray<TrackPoint>, max = MAX_PLACES): string[] {
  const seen = new Map<string, { first: number; n: number }>();
  points.forEach((p, i) => {
    const name = nearestPlaceName(p.lat, p.lon, PASS_NEAR_NM);
    if (!name) return;
    const row = seen.get(name);
    if (row) row.n++;
    else seen.set(name, { first: i, n: 1 });
  });
  return [...seen.entries()]
    .sort((a, b) => b[1].n - a[1].n || a[1].first - b[1].first)
    .slice(0, max)
    .sort((a, b) => a[1].first - b[1].first)
    .map(([name]) => name);
}

function patternSummary(orbits: ReadonlyArray<OrbitSegment>): {
  pattern_s: number;
  loops: number;
  worked: string[];
  workedNear: string[];
} {
  let pattern_s = 0;
  let turns = 0;
  const byCorridor = new Map<string, number>();
  const byPlace = new Map<string, number>();
  for (const o of orbits) {
    pattern_s += o.durationS;
    turns += Math.abs(o.turns);
    if (o.corridor) byCorridor.set(o.corridor, (byCorridor.get(o.corridor) ?? 0) + o.durationS);
    // "near Graham" for a named place, "in Southwest WA" for a region.
    const near = nearestPlaceName(o.centroid.lat, o.centroid.lon, 8);
    const area = near ? `near ${near}` : areaName(o.centroid.lat, o.centroid.lon);
    const phrase = near ? area : area ? `in ${area}` : null;
    if (phrase) byPlace.set(phrase, (byPlace.get(phrase) ?? 0) + o.durationS);
  }
  const top = (m: Map<string, number>, k: number) =>
    [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, k).map(([l]) => l);
  return {
    pattern_s,
    loops: orbits.length === 0 ? 0 : Math.max(1, Math.round(turns)),
    worked: top(byCorridor, MAX_CORRIDORS).map(corridorPhrase),
    workedNear: byCorridor.size === 0 ? top(byPlace, MAX_CORRIDORS) : [],
  };
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Collect the facts. Exported for tests. */
export function narrativeFacts(input: NarrativeInput): NarrativeFacts | null {
  const pts = cleanPoints(input.points);
  if (pts.length < 2) return null;
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const dep = field(inferDeparture(pts)?.id, first);
  const arr = input.inProgress ? null : field(inferArrival(pts)?.id, last);
  const firstNear = nearestPlaceName(first.lat, first.lon);
  const name = input.nickname ? `${input.nickname} (${input.tail})` : input.tail;
  const pattern = patternSummary(detectOrbits(pts));
  // Towns at the fields themselves add nothing to "took off from" / "landed at".
  const fields = [dep, arr].map((f) => (f ? airportById(f.id) : null)).filter((a) => a != null);
  const passed = placesPassed(pts).filter((name) => {
    const at = PLACES.find((p) => p.name === name);
    if (!dep && name === firstNear) return false;
    return !at || !fields.some((a) => haversineNm(at.lat, at.lon, a.lat, a.lon) <= PASS_NEAR_NM);
  });
  return {
    name,
    mission: missionLabel(input.role),
    start_ts: first.ts * 1000,
    end_ts: last.ts * 1000,
    duration_s: Math.max(0, last.ts - first.ts),
    dep,
    arr,
    firstNear,
    lastNear: nearestPlaceName(last.lat, last.lon),
    ...pattern,
    passed,
  };
}

function when(tsMs: number): string {
  return `${formatTs(tsMs, "time")} on ${formatTs(tsMs, "date-weekday")} ${formatTs(tsMs, "date")}`;
}

/**
 * The written account, or null with fewer than two usable fixes.
 * Never names a purpose beyond the registry's mission label.
 */
export function narrateFlight(input: NarrativeInput): FlightNarrative | null {
  const f = narrativeFacts(input);
  if (!f) return null;
  const s: string[] = [];
  const dur = fmtDurationHuman(f.duration_s);

  const opener = `${f.name}, on file as ${f.mission},`;
  if (f.dep) s.push(`${opener} took off from ${fieldText(f.dep)} at ${when(f.start_ts)}.`);
  else if (f.firstNear) s.push(`${opener} was first picked up near ${f.firstNear} at ${when(f.start_ts)}.`);
  else s.push(`${opener} was first picked up at ${when(f.start_ts)}.`);

  if (f.loops > 0) {
    const where = f.worked.length
      ? ` over ${joinList(f.worked)}`
      : f.workedNear.length
        ? ` ${joinList(f.workedNear)}`
        : "";
    s.push(`It flew ${plural(f.loops, "loop", "loops")}${where}, ${fmtDurationHuman(f.pattern_s)} in all.`);
    if (f.passed.length) s.push(`Along the way it passed ${joinList(f.passed)}.`);
  } else if (f.passed.length) {
    s.push(`It passed ${joinList(f.passed)} without circling.`);
  } else {
    s.push("It did not circle anywhere we could see.");
  }

  const end = formatTs(f.end_ts, "time");
  if (input.inProgress) s.push(`Still up after ${dur}.`);
  else if (f.arr) s.push(`It landed at ${fieldText(f.arr)} at ${end}, ${dur} after ${f.dep ? "it went up" : "the first fix"}.`);
  else if (f.lastNear) s.push(`Last fix near ${f.lastNear} at ${end}, ${dur} in. It landed off-field or out of range.`);
  else s.push(`Last fix at ${end}, ${dur} in. It landed off-field or out of range.`);

  return { sentences: s, text: s.join(" "), description: describe(f, !!input.inProgress), facts: f };
}

function describe(f: NarrativeFacts, inProgress: boolean): string {
  const date = formatTs(f.start_ts, "date");
  // The start time keeps two short hops on the same day from sharing a description.
  const time = formatTs(f.start_ts, "time");
  const dur = fmtDurationHuman(f.duration_s);
  const from = f.dep ? ` from ${f.dep.name}` : "";
  const to = inProgress ? ", still up" : f.arr ? (f.arr.id === f.dep?.id ? " and back" : ` to ${f.arr.name}`) : "";
  const work = f.loops > 0
    ? f.worked.length
      ? `, ${plural(f.loops, "loop", "loops")} over ${joinList(f.worked)}`
      : `, ${plural(f.loops, "loop", "loops")}${f.workedNear.length ? ` ${joinList(f.workedNear)}` : ""}`
    : f.passed.length
      ? `, passing ${joinList(f.passed)}`
      : "";
  const workShort = f.loops > 0
    ? f.worked.length
      ? `, ${plural(f.loops, "loop", "loops")} over ${f.worked[0]}`
      : `, ${plural(f.loops, "loop", "loops")}`
    : "";
  const base = `${f.name} flew ${dur} on ${date} at ${time}${from}${to}`;
  const tail = " Track from public ADS-B.";
  return firstThatFits(
    [
      `${base}${work}.${tail}`,
      `${base}${work}.`,
      `${base}${workShort}.${tail}`,
      `${base}${workShort}.`,
      `${base}.`,
    ],
    DESCRIPTION_LIMIT,
  );
}
