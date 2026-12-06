// adsb.fi registry hex list (B34b), off the snapshot's critical path.
//
// adsb.fi allows 1 request per second, so the list has to wait out
// ADSBFI_LIST_SPACING_MS after the circle. Done inline, every snapshot
// regen took over a second for the fi leg, and every cold page render or
// /api/aircraft poll waited on it (about 2 s end to end on prod,
// 2026-12-06). The list only ever adds `away` rows (tails outside the
// Washington circle, never airborne), so it does not need to be as fresh
// as the circle.
//
// Now: the snapshot folds in the last list result from KV (mergeListRows
// keeps only tails the circle still misses) and, when that result is older
// than LIST_REFRESH_MS, one instance claims the refresh and runs it after
// the response through waitUntil. adsb.fi also sees the list once a minute
// instead of every tick.

import { waitUntil } from "@vercel/functions";
import {
  ADSBFI_LIST_SPACING_MS,
  fetchFiHexList,
  mergeListRows,
  missingHexes,
  type FiListResult,
} from "./feeds/adsbfi";
import type { NormalizedAc } from "./types";
import { cacheGet, cacheSet, getRedis } from "./cache";

export const LIST_KEY = "feed:fi:hexlist:v1";
export const LIST_CLAIM_KEY = "feed:fi:hexlist:claim";
/** A list result older than this triggers a background refresh. */
export const LIST_REFRESH_MS = 60_000;
/** Kept a little past two refreshes so one failed refresh is not a gap. */
const LIST_TTL_S = 180;
/** Claim lifetime: at most one refresh per window across instances. */
const CLAIM_TTL_S = 55;

export type CachedList = { at: number; result: FiListResult };

export type ListCacheStore = {
  read: () => Promise<CachedList | null>;
  write: (c: CachedList) => Promise<void>;
  claim: () => Promise<boolean>;
};

const memoryClaims = new Map<string, number>();

export const kvListStore: ListCacheStore = {
  read: () => cacheGet<CachedList>(LIST_KEY),
  write: (c) => cacheSet(LIST_KEY, c, LIST_TTL_S),
  claim: async () => {
    const redis = await getRedis();
    if (!redis) {
      const until = memoryClaims.get(LIST_CLAIM_KEY) ?? 0;
      if (until > Date.now()) return false;
      memoryClaims.set(LIST_CLAIM_KEY, Date.now() + CLAIM_TTL_S * 1000);
      return true;
    }
    const ok = await redis.set(LIST_CLAIM_KEY, "1", { nx: true, ex: CLAIM_TTL_S });
    return ok !== null;
  },
};

export function listIsFresh(c: CachedList | null, nowMs: number): boolean {
  return c != null && nowMs - c.at < LIST_REFRESH_MS;
}

/**
 * Refresh the list if this caller wins the claim. `circleStartedMs` is when
 * this tick's circle request went out, so the list keeps adsb.fi's spacing.
 * Never throws.
 */
export async function refreshList(
  missing: readonly string[],
  circleStartedMs: number,
  store: ListCacheStore = kvListStore,
  deps: { sleep?: (ms: number) => Promise<void>; now?: () => number; fetchList?: typeof fetchFiHexList } = {},
): Promise<"refreshed" | "claimed-elsewhere" | "failed"> {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const fetchList = deps.fetchList ?? fetchFiHexList;
  try {
    if (!(await store.claim())) return "claimed-elsewhere";
    const wait = circleStartedMs + ADSBFI_LIST_SPACING_MS - now();
    if (wait > 0) await sleep(wait);
    const result = await fetchList(missing);
    await store.write({ at: now(), result });
    return "refreshed";
  } catch (e) {
    console.warn("[fi-list] refresh failed:", e);
    return "failed";
  }
}

/** Run refreshList after the response (waitUntil on Vercel). */
export function scheduleListRefresh(missing: readonly string[], circleStartedMs: number): void {
  // Registered synchronously; off Vercel waitUntil is a no-op and the
  // promise still runs in-process.
  waitUntil(refreshList(missing, circleStartedMs));
}

/**
 * The adsb.fi leg of a snapshot regen: the circle, plus the last list
 * result for registry tails the circle missed. Starts a background refresh
 * when that result is stale. Throws only when the circle does.
 */
export async function fiCircleWithCachedList(
  fleetHexes: readonly string[],
  fetchCircle: () => Promise<NormalizedAc[]>,
  deps: {
    store?: ListCacheStore;
    schedule?: (missing: readonly string[], circleStartedMs: number) => void;
    now?: () => number;
  } = {},
): Promise<{ rows: NormalizedAc[]; list: FiListResult }> {
  const store = deps.store ?? kvListStore;
  const schedule = deps.schedule ?? scheduleListRefresh;
  const now = deps.now ?? Date.now;
  const started = now();
  const [circle, cached] = await Promise.all([fetchCircle(), store.read().catch(() => null)]);
  const missing = missingHexes(fleetHexes, circle);
  if (missing.length > 0 && !listIsFresh(cached, now())) schedule(missing, started);
  return mergeListRows(circle, missing, cached?.result ?? null);
}
