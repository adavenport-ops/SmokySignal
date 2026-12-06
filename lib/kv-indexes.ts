// Write-time key indexes (B12). Readers in lib/tracks.ts, lib/spots.ts
// and lib/registry.ts list keys from small sets instead of SCANning the
// keyspace, which gets slower as permanent history grows.
//
// Rollout: writers maintain the sets from the first deploy. Until the
// marker (KV_INDEX_MARKER) exists, readers fall back to scanByPattern so
// nothing reads a half-built index. ensureKvIndexes() runs at the top of
// the daily rollup cron: one scan per namespace, fills the sets, also
// strips any legacy TTL left on old track days, then sets the marker.
// After that the only SCAN in the app is in this file, behind the marker.

import type { Redis } from "@upstash/redis";
import {
  KV_INDEX_MARKER,
  REGISTRY_BACKUPS_INDEX_KEY,
  SPOTS_PREFIX,
  spotDayIndexKey,
  spotScanPattern,
  trackDaysIndexKey,
  trackScanAllPattern,
  trackTailsIndexKey,
} from "./storage-keys";

export const REGISTRY_BACKUP_PREFIX = "registry:tails:backup:";
/** Spot index sets live as long as the spots (lib/spots.ts). */
export const SPOT_INDEX_TTL_S = 35 * 24 * 60 * 60;

const BATCH = 500;

// ─── pure helpers ────────────────────────────────────────────────────

const TRACK_PREFIX = trackScanAllPattern().replace(/\*$/, "");
const TRACK_RE = new RegExp("^" + TRACK_PREFIX.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&") + "([^:]+):(\\d{8})$");

/** tracks:{tail}:{date} keys grouped as tail -> dates. Other keys skipped. */
export function groupTrackKeys(keys: readonly string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const k of keys) {
    const m = TRACK_RE.exec(k);
    if (!m) continue;
    const list = out.get(m[1]!) ?? [];
    list.push(m[2]!);
    out.set(m[1]!, list);
  }
  return out;
}

/** spots:{date}:{id} -> { date, id }, or null for anything else. */
export function parseSpotKey(key: string): { date: string; id: string } | null {
  if (!key.startsWith(SPOTS_PREFIX)) return null;
  const rest = key.slice(SPOTS_PREFIX.length);
  const m = /^(\d{8}):(.+)$/.exec(rest);
  return m ? { date: m[1]!, id: m[2]! } : null;
}

/** The last `days` UTC dates up to and including today, YYYYMMDD. */
export function recentUtcDates(nowMs: number, days: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(nowMs - i * 86_400_000);
    out.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`);
  }
  return out;
}

// ─── marker ──────────────────────────────────────────────────────────

let readyMemo = false;

/** True once the indexes have been built. Memoised per process once true. */
export async function indexesReady(redis: Redis): Promise<boolean> {
  if (readyMemo) return true;
  try {
    readyMemo = (await redis.get(KV_INDEX_MARKER)) != null;
  } catch {
    return false;
  }
  return readyMemo;
}

/** Test hook. */
export function resetIndexMemo(): void {
  readyMemo = false;
  noted.clear();
}

/** Pre-index fallback and the one-time build. Not for hot paths. */
export async function scanByPattern(redis: Redis, pattern: string, count = 1000): Promise<string[]> {
  const keys = new Set<string>();
  let cursor: string | number = 0;
  do {
    const [next, page] = (await redis.scan(cursor, { match: pattern, count })) as [string | number, string[]];
    for (const k of page) keys.add(k);
    cursor = next;
  } while (String(cursor) !== "0");
  return [...keys];
}

// ─── writers ─────────────────────────────────────────────────────────

// tail:date pairs this process already added. A tail logs every tick;
// the sets only need the first point of each day.
const noted = new Set<string>();

/** Record that tracks:{tail}:{date} exists. Cheap after the first call per day. */
export async function noteTrackDay(redis: Redis, tail: string, date: string): Promise<void> {
  const id = `${tail}:${date}`;
  if (noted.has(id)) return;
  const p = redis.pipeline();
  p.sadd(trackTailsIndexKey(), tail);
  p.sadd(trackDaysIndexKey(tail), date);
  await p.exec();
  noted.add(id);
  if (noted.size > 5000) noted.clear();
}

export async function noteSpot(redis: Redis, date: string, id: string): Promise<void> {
  const p = redis.pipeline();
  p.sadd(spotDayIndexKey(date), id);
  p.expire(spotDayIndexKey(date), SPOT_INDEX_TTL_S);
  await p.exec();
}

// ─── readers ─────────────────────────────────────────────────────────

/** Every tracks:{tail}:{date} key (default region), from the index. */
export async function trackKeysFromIndex(redis: Redis): Promise<string[]> {
  const tails = ((await redis.smembers(trackTailsIndexKey())) as string[]).sort();
  const out: string[] = [];
  for (let i = 0; i < tails.length; i += BATCH) {
    const chunk = tails.slice(i, i + BATCH);
    const p = redis.pipeline();
    for (const t of chunk) p.smembers(trackDaysIndexKey(t));
    const res = (await p.exec()) as unknown[];
    chunk.forEach((t, j) => {
      const days = Array.isArray(res[j]) ? (res[j] as unknown[]) : [];
      for (const d of days) out.push(`${TRACK_PREFIX}${t}:${String(d)}`);
    });
  }
  return out;
}

/** spots:{date}:{id} keys for the given days, from the index. */
export async function spotKeysFromIndex(redis: Redis, dates: readonly string[]): Promise<string[]> {
  if (dates.length === 0) return [];
  const p = redis.pipeline();
  for (const d of dates) p.smembers(spotDayIndexKey(d));
  const res = (await p.exec()) as unknown[];
  const out: string[] = [];
  dates.forEach((d, i) => {
    const ids = Array.isArray(res[i]) ? (res[i] as unknown[]) : [];
    for (const id of ids) out.push(`${SPOTS_PREFIX}${d}:${String(id)}`);
  });
  return out;
}

// ─── one-time build ──────────────────────────────────────────────────

export type IndexBuild = {
  built: boolean;
  tracks?: { keys: number; tails: number; persisted: number };
  spots?: number;
  backups?: number;
};

/**
 * Builds every index from one scan per namespace, then sets the marker.
 * Idempotent: a no-op once the marker exists; a crash part-way leaves the
 * marker unset and the next run starts over (SADD is idempotent).
 */
export async function ensureKvIndexes(redis: Redis): Promise<IndexBuild> {
  if (await indexesReady(redis)) return { built: false };

  // Tracks: fill tail + day sets, and strip any legacy 35-day TTL (the
  // job persistTrackHistory used to repeat daily).
  const trackKeys = await scanByPattern(redis, trackScanAllPattern());
  const grouped = groupTrackKeys(trackKeys);
  const tails = [...grouped.keys()];
  for (let i = 0; i < tails.length; i += BATCH) {
    const p = redis.pipeline();
    for (const t of tails.slice(i, i + BATCH)) {
      p.sadd(trackTailsIndexKey(), t);
      const [first, ...rest] = grouped.get(t)!;
      p.sadd(trackDaysIndexKey(t), first!, ...rest);
    }
    await p.exec();
  }
  const valid = trackKeys.filter((k) => TRACK_RE.test(k));
  let persisted = 0;
  for (let i = 0; i < valid.length; i += BATCH) {
    const chunk = valid.slice(i, i + BATCH);
    const p = redis.pipeline();
    for (const k of chunk) p.ttl(k);
    const ttls = (await p.exec()) as unknown[];
    const withTtl = chunk.filter((_, j) => Number(ttls[j]) > 0);
    if (withTtl.length > 0) {
      const q = redis.pipeline();
      for (const k of withTtl) q.persist(k);
      await q.exec();
      persisted += withTtl.length;
    }
  }

  // Spots.
  const spotKeys = (await scanByPattern(redis, spotScanPattern())).map(parseSpotKey).filter((s): s is { date: string; id: string } => s !== null);
  for (let i = 0; i < spotKeys.length; i += BATCH) {
    const p = redis.pipeline();
    for (const s of spotKeys.slice(i, i + BATCH)) {
      p.sadd(spotDayIndexKey(s.date), s.id);
      p.expire(spotDayIndexKey(s.date), SPOT_INDEX_TTL_S);
    }
    await p.exec();
  }

  // Registry backups.
  const backups = await scanByPattern(redis, `${REGISTRY_BACKUP_PREFIX}*`, 200);
  if (backups.length > 0) {
    const [first, ...rest] = backups;
    await redis.sadd(REGISTRY_BACKUPS_INDEX_KEY, first!, ...rest);
  }

  await redis.set(KV_INDEX_MARKER, new Date().toISOString());
  readyMemo = true;
  return {
    built: true,
    tracks: { keys: valid.length, tails: tails.length, persisted },
    spots: spotKeys.length,
    backups: backups.length,
  };
}
