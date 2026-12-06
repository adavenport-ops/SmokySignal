import { waitUntil } from "@vercel/functions";
import { buildSnapshot, seedSeenFromSnapshot } from "./adsb";
import { cacheGet, cacheSet, getRedis } from "./cache";
import { logTracks } from "./tracks";
import { recordActivity } from "./activity";
import { degradedView } from "./feed-select";
import type { Snapshot, SnapshotSource } from "./types";

const KEY = "ss:snapshot:v1";
const TTL_SECONDS = 10;
// Degraded snapshots (every upstream feed failed) stay cached just long
// enough to absorb a burst of requests, then the next caller retries.
const DEGRADED_TTL_SECONDS = 5;
// /api/health needs to know "is the snapshot pipeline working?" without
// being dependent on the 10s hot-path cache, which is empty 50s/min
// between cron ticks. This mirror gets a 10-min TTL so /api/health
// shows accurate counts even when the hot-path cache has expired.
const HEALTH_KEY = "ss:snapshot:health:v1";
const HEALTH_TTL_SECONDS = 10 * 60;
// Stale-data canary — written every time we observe ≥1 airborne tail.
// Read by /api/health; if it's been more than ~12h during daytime, either
// there's no fleet activity or the upstream parser is broken.
const LAST_AIRBORNE_KEY = "adsb:last_airborne_ts";
const LAST_AIRBORNE_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * Force the next /api/aircraft fetch to rebuild the snapshot from scratch
 * — used after registry edits so changes are visible immediately rather
 * than after the 10s KV TTL.
 */
export async function invalidateSnapshot(): Promise<void> {
  const redis = await getRedis();
  if (redis) {
    try {
      await redis.del(KEY);
    } catch (e) {
      console.warn("[snapshot] invalidate failed:", e);
    }
  }
}

// Last successful upstream source. Surfaced via /api/health.
let lastSource: SnapshotSource | null = null;

export function getLastSource(): SnapshotSource | null {
  return lastSource;
}

export async function getLastAirborneTs(): Promise<number | null> {
  return await cacheGet<number>(LAST_AIRBORNE_KEY);
}

/** Read-only access to the cached snapshot (no fresh fetch). */
export async function peekSnapshot(): Promise<Snapshot | null> {
  return await cacheGet<Snapshot>(KEY);
}

/**
 * Most recent successful snapshot regardless of whether the 10s hot-path
 * cache is current. /api/health uses this to discriminate "cron is dead"
 * (this returns null) from "cron just ran but the hot-path TTL expired".
 */
export async function peekHealthSnapshot(): Promise<Snapshot | null> {
  return await cacheGet<Snapshot>(HEALTH_KEY);
}

async function writeSideChannels(snap: Snapshot): Promise<void> {
  // Append airborne positions + record state-change activity events.
  // Both are best-effort: never fail a regen on a side-channel error.
  try {
    await Promise.all([logTracks(snap), recordActivity(snap)]);
  } catch (e) {
    console.warn("[snapshot] side-channel write failed:", e);
  }
  // Stamp the canary if any tail is airborne.
  if (snap.aircraft.some((a) => a.airborne)) {
    try {
      await cacheSet(LAST_AIRBORNE_KEY, snap.fetched_at, LAST_AIRBORNE_TTL_SECONDS);
    } catch (e) {
      console.warn("[snapshot] last-airborne stamp failed:", e);
    }
  }
  // Health mirror gets a much longer TTL so the cron pipeline is
  // observable between hot-path cache expirations.
  try {
    await cacheSet(HEALTH_KEY, snap, HEALTH_TTL_SECONDS);
  } catch (e) {
    console.warn("[snapshot] health-mirror write failed:", e);
  }
}

// Registered synchronously, before the response can finish. Off Vercel
// waitUntil is a no-op and the promise still runs in-process.
function deferSideChannels(snap: Snapshot): void {
  waitUntil(writeSideChannels(snap));
}

// Single-flight: collapse concurrent calls within the cache window into one
// upstream fetch so 100 riders = 1 call per feed.
let inflight: Promise<Snapshot> | null = null;
/** Time-aloft state seeded from the health mirror once per instance (B63). */
let seenSeeded = false;

async function readHot(): Promise<Snapshot | null> {
  const cached = await cacheGet<Snapshot>(KEY);
  if (cached && !cached.degraded) lastSource = cached.source;
  return cached;
}

/** Fresh snapshot: the hot cache, or a regen the caller waits on. */
export async function getSnapshot(): Promise<Snapshot> {
  return (await readHot()) ?? regenerate();
}

/**
 * Oldest last-good snapshot a page render may show instead of waiting on
 * a regen. The helm pinger regenerates every 30 s, so the mirror is
 * normally under ~31 s old; past this bound the render waits as before.
 */
export const RENDER_STALE_MAX_MS = 45_000;

/** True when a page render may show `snap` while a regen runs behind it. */
export function usableForRender(snap: Snapshot | null, nowMs: number): snap is Snapshot {
  if (!snap || snap.degraded) return false;
  const age = nowMs - snap.fetched_at;
  return age >= 0 && age <= RENDER_STALE_MAX_MS;
}

/**
 * Snapshot for a server-rendered page. On a hot-cache miss a regen costs
 * the upstream feeds (about a second cold on prod) before the first byte,
 * so a page shows the last good snapshot instead when it is at most
 * RENDER_STALE_MAX_MS old, with its own fetched_at (every "updated" label
 * stays honest), and the regen runs after the response. Only for pages
 * whose client polls /api/aircraft on mount (home, radar, flights,
 * glance), that print the snapshot age (plane), or that use it for a
 * secondary live hint (aircraft UP badges, the forecast live pill). APIs,
 * the beacon, bots, MCP, /board and share images keep getSnapshot().
 */
export async function getSnapshotForRender(): Promise<Snapshot> {
  const hot = await readHot();
  if (hot) return hot;
  let lastGood: Snapshot | null = null;
  try {
    lastGood = await cacheGet<Snapshot>(HEALTH_KEY);
  } catch (e) {
    console.warn("[snapshot] health-mirror read failed:", e);
  }
  if (usableForRender(lastGood, Date.now())) {
    waitUntil(
      regenerate().catch((e) => {
        console.warn("[snapshot] background regen failed:", e);
      }),
    );
    return lastGood;
  }
  return regenerate();
}

function regenerate(): Promise<Snapshot> {
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      if (!seenSeeded) {
        seenSeeded = true;
        try {
          seedSeenFromSnapshot(await cacheGet<Snapshot>(HEALTH_KEY));
        } catch (e) {
          console.warn("[snapshot] time-aloft seed failed:", e);
        }
      }
      const snap = await buildSnapshot();

      if (snap.degraded) {
        // No observation this tick. Serve the last good snapshot (health
        // mirror) with its original fetched_at and degraded:true, so every
        // "updated" label keeps aging instead of reading fresh; the
        // all-grounded placeholder is used only when no good snapshot is
        // on hand. Skip the activity diff, the track log, the freshness
        // pointer, the airborne canary and the health mirror. Cache only
        // briefly so the next caller retries the upstream within seconds.
        let lastGood: Snapshot | null = null;
        try {
          lastGood = await cacheGet<Snapshot>(HEALTH_KEY);
        } catch (e) {
          console.warn("[snapshot] health-mirror read failed:", e);
        }
        const view = degradedView(snap, lastGood);
        try {
          await cacheSet(KEY, view, DEGRADED_TTL_SECONDS);
        } catch (e) {
          console.warn("[snapshot] hot-path cache write failed:", e);
        }
        return view;
      }

      // Write the hot-path cache FIRST. Other instances that miss the cache
      // rebuild and diff on their own, so the sooner this lands the smaller
      // the window in which two instances record activity for the same
      // tick. (lib/activity.ts also dedupes at write time.)
      try {
        await cacheSet(KEY, snap, TTL_SECONDS);
      } catch (e) {
        console.warn("[snapshot] hot-path cache write failed:", e);
      }

      // Side channels: track log, activity diff (and the push fan-out it
      // starts), the airborne canary and the health mirror. They ran before
      // the snapshot was returned, adding several KV round trips to every
      // regen a page render or /api/aircraft poll waited on. Now they run
      // after the response (waitUntil on Vercel, a floating promise
      // elsewhere). The hot-path cache above is still written first, so
      // the cross-instance dedupe window is unchanged.
      deferSideChannels(snap);
      lastSource = snap.source;
      return snap;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
