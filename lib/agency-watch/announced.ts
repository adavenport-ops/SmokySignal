// Agency watch (B60): fold the daily run's entries into the one list the
// site shows (lib/announced-patrols.ts, the shape #269 shipped). Pure.
//
// Shown = the hand-filled entries in data/announced-patrols.json, plus the
// run's confidence-high entries, minus feed ids in the file's `hide`. A
// hand-filled entry wins over a feed entry with the same source URL.

import type { AnnouncedPatrol } from "../announced-patrols";
import type { Focus } from "./extract";
import { pacificYmd } from "./extract";
import type { StoredPatrol } from "./store";

/** Feed entries carry an id prefix so they never clash with hand-filled ids. */
export const FEED_ID_PREFIX = "feed-";

function sameUrl(a: string, b: string): boolean {
  const norm = (u: string) => u.trim().replace(/^http:/, "https:").replace(/\/+$/, "").toLowerCase();
  return norm(a) === norm(b);
}

/** One stored feed entry in the shape the site shows. Null without dates. */
export function feedToAnnounced(p: StoredPatrol): AnnouncedPatrol | null {
  if (!p.start || !p.end) return null;
  return {
    id: `${FEED_ID_PREFIX}${p.id}`,
    agency: p.agency,
    title: p.title,
    start: p.start,
    end: p.end,
    roads: p.roads,
    counties: p.counties,
    aircraft: p.aircraft,
    source: p.url,
    published: pacificYmd(Date.parse(p.published)),
    statewide: p.statewide,
    focus: p.focus,
    origin: "feed",
  };
}

function placeKey(p: AnnouncedPatrol): string {
  return [...p.roads].sort().join("|") + "#" + [...p.counties].sort().join("|") + "#" + (p.statewide ? "s" : "");
}

function sameWindowAndPlace(a: AnnouncedPatrol, b: AnnouncedPatrol): boolean {
  return a.agency === b.agency && a.start === b.start && a.end === b.end && placeKey(a) === placeKey(b);
}

export function mergeAnnounced(
  file: ReadonlyArray<AnnouncedPatrol>,
  feed: ReadonlyArray<StoredPatrol>,
  hide: ReadonlyArray<string>,
  publishFeed = true,
): AnnouncedPatrol[] {
  const hidden = new Set(hide);
  const out: AnnouncedPatrol[] = file.filter((p) => !hidden.has(p.id)).map((p) => ({ ...p, origin: p.origin ?? "file" }));
  if (!publishFeed) return out;
  for (const s of feed) {
    if (s.confidence !== "high") continue;
    const a = feedToAnnounced(s);
    if (!a || hidden.has(a.id)) continue;
    if (file.some((f) => sameUrl(f.source, a.source))) continue;
    // WSP sends one release per district for the same holiday push: same dates, same places.
    if (out.some((o) => sameWindowAndPlace(o, a))) continue;
    out.push(a);
  }
  return out;
}

const FOCUS_WORDS: Record<Focus, string> = {
  speed: "speed",
  impaired: "impaired driving",
  distracted: "distracted driving",
  seatbelt: "seat belts",
  motorcycle: "motorcycles",
  commercial: "commercial trucks",
  aggressive: "aggressive driving",
};

/** "speed, impaired driving and motorcycles" */
export function focusLabel(focus: ReadonlyArray<Focus>): string {
  const words = focus.map((f) => FOCUS_WORDS[f]);
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
