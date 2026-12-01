// Hex-list queries: ask a feed for a list of transponder codes instead of
// a circle. Pure helpers; nothing here fetches. Decision and measurements:
// docs/adr/ADR-multi-state-tracking.md (B30, measured 2026-11-30).
//
// Both open feeds take a comma-separated list on one GET:
//   adsb.fi   https://opendata.adsb.fi/api/v2/icao/{hex,hex,...}
//   adsb.lol  https://api.adsb.lol/v2/icao/{hex,hex,...}
// The limit is the request line, not a documented batch size: adsb.fi's
// nginx answered 414 at 1,200 hexes (8.4 KB URL) and 200 at 600 (4.2 KB);
// adsb.lol answered 200 at 1,000 (7 KB). A list costs one request against
// either feed's limit, whatever its length (adsb.lol's x-ratelimit-remaining
// fell by one per call at 1, 60, 300, 600 and 1,000 hexes).

import type { ProviderLimit } from "../feed-budget";
import { minIntervalS } from "../feed-budget";

export type HexFeed = "fi" | "lol";

/**
 * Hexes per request, both feeds. 500 keeps the URL near 3.6 KB, well under
 * adsb.fi's 414. adsb.lol took 1,000 in one list; one size keeps the plan simple.
 */
export const HEX_BATCH = 500;

const HEX_BASE: Record<HexFeed, string> = {
  fi: "https://opendata.adsb.fi/api/v2/icao/",
  lol: "https://api.adsb.lol/v2/icao/",
};

/** Lower-case, six hex digits, no duplicates, first-seen order. Drops anything else. */
export function normalizeHexes(hexes: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of hexes) {
    const h = raw.trim().toLowerCase();
    if (!/^[0-9a-f]{6}$/.test(h) || seen.has(h)) continue;
    seen.add(h);
    out.push(h);
  }
  return out;
}

/** Split into batches of at most `size` (size >= 1). */
export function chunkHexes(hexes: readonly string[], size = HEX_BATCH): string[][] {
  const n = Math.max(1, Math.floor(size));
  const out: string[][] = [];
  for (let i = 0; i < hexes.length; i += n) out.push(hexes.slice(i, i + n));
  return out;
}

/** One GET URL per batch. */
export function hexListUrls(
  feed: HexFeed,
  hexes: readonly string[],
  size = HEX_BATCH,
): string[] {
  return chunkHexes(normalizeHexes(hexes), size).map((b) => HEX_BASE[feed] + b.join(","));
}

export type HexTickPlan = {
  feed: HexFeed;
  /** Hex-list requests one tick needs. */
  requests: number;
  /** Smallest interval between ticks that the feed's limit allows, in seconds. */
  minIntervalS: number;
  /**
   * Smallest spacing between requests inside one tick, in seconds, when the
   * feed has a per-second ceiling (adsb.fi: 1 req/s). 0 when it has none.
   */
  spacingS: number;
};

/**
 * What a tick costs when a feed is asked for `hexCount` tails, plus
 * `extraPerTick` other requests (a discovery circle) on the same limit.
 */
export function hexTickPlan(
  feed: HexFeed,
  hexCount: number,
  limit: ProviderLimit,
  extraPerTick = 0,
  size = HEX_BATCH,
): HexTickPlan {
  const lists = hexCount > 0 ? Math.ceil(hexCount / Math.max(1, Math.floor(size))) : 0;
  const perTick = lists + extraPerTick;
  return {
    feed,
    requests: lists,
    minIntervalS: perTick > 0 ? minIntervalS(limit, perTick) : 0,
    spacingS: limit.perSecond && limit.perSecond > 0 ? 1 / limit.perSecond : 0,
  };
}
