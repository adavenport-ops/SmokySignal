import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { Redis } from "@upstash/redis";
import {
  ensureKvIndexes,
  groupTrackKeys,
  indexesReady,
  noteTrackDay,
  parseSpotKey,
  recentUtcDates,
  resetIndexMemo,
  spotKeysFromIndex,
  trackKeysFromIndex,
} from "./kv-indexes";
import {
  KV_INDEX_MARKER,
  REGISTRY_BACKUPS_INDEX_KEY,
  spotDayIndexKey,
  trackDaysIndexKey,
  trackTailsIndexKey,
} from "./storage-keys";

// Minimal in-memory Redis: strings, sets, TTLs, glob SCAN, pipelines.
function fakeRedis(seed: Record<string, string> = {}, ttls: Record<string, number> = {}) {
  const str = new Map(Object.entries(seed));
  const sets = new Map<string, Set<string>>();
  const ttl = new Map(Object.entries(ttls));
  let scans = 0;
  const glob = (p: string) => new RegExp("^" + p.replace(/[.+^$()|[\]\\{}]/g, "\\$&").replace(/\*/g, ".*") + "$");
  const ops = {
    async get(k: string) { return str.get(k) ?? null; },
    async set(k: string, v: string) { str.set(k, v); return "OK"; },
    async sadd(k: string, ...m: string[]) { const s = sets.get(k) ?? new Set(); m.forEach((x) => s.add(x)); sets.set(k, s); return m.length; },
    async srem(k: string, ...m: string[]) { m.forEach((x) => sets.get(k)?.delete(x)); return m.length; },
    async smembers(k: string) { return [...(sets.get(k) ?? [])]; },
    async expire() { return 1; },
    async ttl(k: string) { return ttl.get(k) ?? -1; },
    async persist(k: string) { ttl.delete(k); return 1; },
    async scan(_c: number | string, o: { match: string }) {
      scans++;
      const re = glob(o.match);
      return ["0", [...str.keys()].filter((k) => re.test(k))];
    },
  };
  const redis = {
    ...ops,
    pipeline() {
      const q: Array<() => Promise<unknown>> = [];
      const p: Record<string, unknown> = {};
      for (const [name, fn] of Object.entries(ops)) {
        p[name] = (...a: unknown[]) => { q.push(() => (fn as (...x: unknown[]) => Promise<unknown>)(...a)); return p; };
      }
      p.exec = async () => { const out = []; for (const f of q) out.push(await f()); return out; };
      return p;
    },
  };
  return { redis: redis as unknown as Redis, sets, ttl, scans: () => scans };
}

beforeEach(() => resetIndexMemo());

test("index key names stay outside the scanned namespaces", () => {
  assert.equal(trackTailsIndexKey(), "trackidx:tails");
  assert.equal(trackDaysIndexKey("N305DK"), "trackidx:days:N305DK");
  assert.equal(spotDayIndexKey("20261206"), "spotidx:20261206");
  for (const k of [trackTailsIndexKey(), trackDaysIndexKey("X"), spotDayIndexKey("20261206"), REGISTRY_BACKUPS_INDEX_KEY, KV_INDEX_MARKER]) {
    assert.ok(!k.startsWith("tracks:") && !k.startsWith("spots:") && !k.startsWith("registry:tails:backup:"), k);
  }
});

test("pure helpers", () => {
  const g = groupTrackKeys(["tracks:N1:20261201", "tracks:N1:20261202", "tracks:N2:20261202", "tracks:bad", "spots:x"]);
  assert.deepEqual([...g.entries()], [["N1", ["20261201", "20261202"]], ["N2", ["20261202"]]]);
  assert.deepEqual(parseSpotKey("spots:20261206:abc-1"), { date: "20261206", id: "abc-1" });
  assert.equal(parseSpotKey("spots:recent_cache_v1"), null);
  assert.deepEqual(recentUtcDates(Date.UTC(2026, 11, 1, 3), 3), ["20261201", "20261130", "20261129"]);
});

test("ensureKvIndexes builds every index once, persists legacy TTLs, then no-ops", async () => {
  const f = fakeRedis(
    {
      "tracks:N1:20261201": "[]",
      "tracks:N1:20261202": "[]",
      "tracks:N2:20261202": "[]",
      "spots:20261205:a": "{}",
      "spots:recent_cache_v1": "[]",
      "registry:tails:backup:2026-12-01T00:00:00.000Z": "[]",
    },
    { "tracks:N1:20261201": 1000 },
  );
  assert.equal(await indexesReady(f.redis), false);
  const r = await ensureKvIndexes(f.redis);
  assert.deepEqual(r, { built: true, tracks: { keys: 3, tails: 2, persisted: 1 }, spots: 1, backups: 1 });
  assert.equal(f.ttl.size, 0);
  assert.deepEqual((await trackKeysFromIndex(f.redis)).sort(), ["tracks:N1:20261201", "tracks:N1:20261202", "tracks:N2:20261202"]);
  assert.deepEqual(await spotKeysFromIndex(f.redis, ["20261206", "20261205"]), ["spots:20261205:a"]);
  assert.deepEqual([...f.sets.get(REGISTRY_BACKUPS_INDEX_KEY)!], ["registry:tails:backup:2026-12-01T00:00:00.000Z"]);
  const scansAfterBuild = f.scans();
  assert.deepEqual(await ensureKvIndexes(f.redis), { built: false });
  assert.equal(f.scans(), scansAfterBuild);
});

test("noteTrackDay adds tail and day, once per process per day", async () => {
  const f = fakeRedis();
  await noteTrackDay(f.redis, "N9", "20261206");
  await noteTrackDay(f.redis, "N9", "20261206");
  assert.deepEqual([...f.sets.get("trackidx:tails")!], ["N9"]);
  assert.deepEqual([...f.sets.get("trackidx:days:N9")!], ["20261206"]);
});
