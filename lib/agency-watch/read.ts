// Agency watch (B60): server reads for pages and the API. Every KV read
// goes through unstable_cache (static and ISR pages; see AGENTS.md).
// SS_AGENCY_WATCH_PUBLISH=0 shows only the hand-filled file entries.

import { unstable_cache } from "next/cache";
import { getRedis, cacheGet } from "../cache";
import { AGENCY_WATCH_ITEMS_KEY, AGENCY_WATCH_STATUS_KEY } from "../storage-keys";
import { ANNOUNCED_HIDE, ANNOUNCED_PATROLS, type AnnouncedPatrol } from "../announced-patrols";
import { mergeAnnounced } from "./announced";
import type { StoredPatrol, WatchStatus } from "./store";

const CACHE_SECONDS = 600;

async function kvGet<T>(key: string): Promise<T | null> {
  const r = await getRedis();
  return r ? ((await r.get<T>(key)) ?? null) : await cacheGet<T>(key);
}

const loadStored = unstable_cache(
  async (): Promise<StoredPatrol[]> => {
    const v = await kvGet<StoredPatrol[]>(AGENCY_WATCH_ITEMS_KEY);
    return Array.isArray(v) ? v : [];
  },
  ["agency-watch-items-v1"],
  { revalidate: CACHE_SECONDS },
);

const loadStatus = unstable_cache(
  async (): Promise<WatchStatus | null> => kvGet<WatchStatus>(AGENCY_WATCH_STATUS_KEY),
  ["agency-watch-status-v1"],
  { revalidate: CACHE_SECONDS },
);

export function feedPublishOn(): boolean {
  return process.env.SS_AGENCY_WATCH_PUBLISH !== "0";
}

/** Every announced patrol the site shows: hand-filled plus feed. File entries only on any read failure. */
export async function getAnnouncedPatrols(): Promise<AnnouncedPatrol[]> {
  let stored: StoredPatrol[] = [];
  try {
    stored = await loadStored();
  } catch (e) {
    console.warn("[agency-watch] read failed:", e);
  }
  return mergeAnnounced(ANNOUNCED_PATROLS, stored, ANNOUNCED_HIDE, feedPublishOn());
}

export async function getWatchStatus(): Promise<WatchStatus | null> {
  try {
    return await loadStatus();
  } catch {
    return null;
  }
}
