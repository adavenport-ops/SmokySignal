// Helmet-on brief (B58). Pure helpers behind /api/status.say?road= and
// /api/brief.say: one short spoken paragraph a phone reads when helmet
// coms pair. Only a road slug ever leaves the phone; no position.

import { CORRIDORS, distanceToPolylineNm, type Corridor } from "./corridor";
import type { BeaconStatus } from "./beacon";
import type { Metar } from "./weather-core";
import type { Snapshot } from "./types";

/** Birds within this distance of the road count as "on" it, nm. */
export const ROAD_NM = 5;
/** Longest brief a TTS read should take, characters. */
export const BRIEF_MAX_CHARS = 160;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const word = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function corridorById(id: string | null | undefined): Corridor | null {
  if (!id) return null;
  const want = id.trim().toLowerCase();
  return CORRIDORS.find((c) => c.id === want) ?? null;
}

/** Same snapshot with every airborne bird farther than `nm` from the road set to not airborne. */
export function restrictSnapshotToCorridor(snap: Snapshot, road: Corridor, nm = ROAD_NM): Snapshot {
  return {
    ...snap,
    aircraft: snap.aircraft.map((a) => {
      if (!a.airborne) return a;
      const near =
        typeof a.lat === "number" &&
        typeof a.lon === "number" &&
        distanceToPolylineNm(a.lat, a.lon, road.path) <= nm;
      return near ? a : { ...a, airborne: false };
    }),
  };
}

/** Status sentence for one road, plus how many are up elsewhere. */
export function formatRoadSpeech(onRoad: BeaconStatus, all: BeaconStatus, roadName: string): string {
  if (all.state === "stale") return "No fresh read. Status unknown.";
  const elsewhere = Math.max(0, all.count - (onRoad.state === "up" ? onRoad.count : 0));
  const tail = elsewhere > 0 ? ` ${cap(word(elsewhere))} more up elsewhere.` : "";
  if (onRoad.state !== "up") return `All clear on ${roadName}.${tail}`;
  const n = Math.max(1, onRoad.count);
  return `Smokey's up near ${roadName}. ${cap(word(n))} ${n === 1 ? "bird" : "birds"} within five miles.${tail}`;
}

const FIELD_NAMES: Record<string, string> = {
  KOLM: "Olympia",
  KBFI: "Boeing Field",
  KTIW: "Tacoma Narrows",
  KPAE: "Paine",
};

const FRACTIONS: Record<string, string> = { "1/16": "a sixteenth", "1/8": "an eighth", "1/4": "a quarter", "3/8": "three eighths", "1/2": "a half", "5/8": "five eighths", "3/4": "three quarters", "7/8": "seven eighths" };

/** METAR visibility text as a TTS engine should say it: "<1/4" -> "under a quarter mile", "1 1/2" -> "1 and a half miles". */
export function spokenVisibility(visText: string, visSm: number): string {
  const under = visText.startsWith("<");
  const t = visText.replace(/^</, "").trim();
  const [whole, frac] = t.includes("/") ? (t.includes(" ") ? t.split(" ") : ["", t]) : [t, ""];
  const fracWord = frac ? FRACTIONS[frac] ?? frac : "";
  let words: string;
  if (whole && fracWord) words = `${whole} and ${fracWord} miles`;
  else if (fracWord) words = `${fracWord} mile`;
  else words = `${whole} ${visSm === 1 ? "mile" : "miles"}`;
  return under ? `under ${words}` : words;
}

/** "Boeing Field: ceiling 1,200 overcast, wind 18 gusting 26." */
export function spokenWeather(m: Metar): string {
  const field = FIELD_NAMES[m.station] ?? m.station;
  const parts: string[] = [];
  if (m.ceilingFt !== null && m.ceilingCover) {
    const cover = m.ceilingCover === "OVC" ? "overcast" : m.ceilingCover === "BKN" ? "broken" : "obscured";
    parts.push(m.ceilingFt === 0 ? `sky ${cover}` : `ceiling ${m.ceilingFt.toLocaleString("en-US")} ${cover}`);
  } else {
    parts.push("no ceiling");
  }
  if (m.visSm !== null && m.visSm < 6 && m.visText) parts.push(`visibility ${spokenVisibility(m.visText, m.visSm)}`);
  if (m.windKt !== null) {
    parts.push(
      m.windKt === 0 && m.gustKt === null ? "wind calm" : `wind ${m.windKt}${m.gustKt !== null ? ` gusting ${m.gustKt}` : ""}`,
    );
  }
  return `${field}: ${parts.join(", ")}.`;
}

export type CirclingLike = { name: string; smokey: boolean; road: string | null; near: string | null };

/** "Smokey 3 circling over I-5 near Fife." for the first Smokey in a pattern. */
export function circlingSentence(items: readonly CirclingLike[]): string | null {
  const c = items.find((i) => i.smokey);
  if (!c) return null;
  const where = c.road ? ` over ${c.road}${c.near ? ` near ${c.near}` : ""}` : c.near ? ` near ${c.near}` : "";
  return `${c.name} circling${where}.`;
}

/** Status, then circling, then weather; later parts drop to fit BRIEF_MAX_CHARS. */
export function formatBrief(status: string, circling: string | null, weather: string | null): string {
  const parts = [status.trim(), circling, weather].filter((p): p is string => !!p);
  while (parts.length > 1 && parts.join(" ").length > BRIEF_MAX_CHARS) parts.pop();
  return parts.join(" ");
}
