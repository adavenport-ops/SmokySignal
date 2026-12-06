// Which UTC days have a tracks:{tail}:{YYYYMMDD} key, per tail, from one
// keyspace scan. Pure helpers; lib/tracks.ts caches the scan and probes
// the days since it was taken.
//
// Why: listTrackKeys() used to SCAN the whole Redis keyspace (MATCH
// tracks:{tail}:*, COUNT 100) on every call. Over Upstash REST that is one
// HTTP round trip per 100 keys, per tail, per request: about 1.5 s of the
// plane page's TTFB, and N scans for fleet-wide loops. Track keys are
// permanent and only ever gain today's day, so one scan cached for a few
// minutes, plus an EXISTS probe of the days since that scan, gives the
// same answer for a fraction of the round trips. The one lag: days older
// than yesterday written by a backfill (npm run backfill:adsblol) show up
// once the cached scan turns over, within about 15 minutes.
//
// Since B12 the key list comes from the trackidx:* sets (lib/kv-indexes.ts),
// not a SCAN, once the one-time index build has run.

import { trackScanAllPattern } from "./storage-keys";

const DAY_MS = 86_400_000;

/** Probing more days than this means the cached scan is too old; rescan. */
export const MAX_PROBE_DAYS = 7;

export type TrackDateIndex = {
  /** When the scan ran, ms since epoch. */
  builtAt: number;
  /** tail -> YYYYMMDD dates with a tracks key, newest first. */
  dates: Record<string, string[]>;
};

// "tracks:" for the default region, from the one key formatter.
const PREFIX = trackScanAllPattern().replace(/\*$/, "");
const escapeRe = (x: string) => x.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
const KEY_RE = new RegExp("^" + escapeRe(PREFIX) + "([^:]+):(\\d{8})$");

/** Default-region track keys only; anything else is skipped. */
export function buildTrackDateIndex(keys: readonly string[], builtAt: number): TrackDateIndex {
  const sets = new Map<string, Set<string>>();
  for (const k of keys) {
    const m = KEY_RE.exec(k);
    if (!m) continue;
    const tail = m[1]!;
    let s = sets.get(tail);
    if (!s) sets.set(tail, (s = new Set()));
    s.add(m[2]!);
  }
  const dates: Record<string, string[]> = {};
  for (const [tail, s] of sets) dates[tail] = [...s].sort().reverse();
  return { builtAt, dates };
}

export function utcDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

/**
 * UTC days that could have gained a key since the scan: from the day
 * before builtAt (a key written in the same second as the scan page that
 * skipped it) through today, oldest first. Null when that is more than
 * MAX_PROBE_DAYS, so the caller rescans instead.
 */
export function probeDays(builtAt: number, nowMs: number): string[] | null {
  // Epoch ms 0 is a UTC midnight, so flooring to DAY_MS lands on one.
  const start = Math.floor((builtAt - DAY_MS) / DAY_MS) * DAY_MS;
  const out: string[] = [];
  for (let t = start; t <= nowMs; t += DAY_MS) {
    out.push(utcDateKey(t));
    if (out.length > MAX_PROBE_DAYS) return null;
  }
  return out;
}

/** Union of date lists, newest first, no repeats. */
export function mergeTrackDates(...lists: ReadonlyArray<readonly string[]>): string[] {
  return [...new Set(lists.flat())].sort().reverse();
}
