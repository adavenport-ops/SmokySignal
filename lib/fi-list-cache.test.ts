// Run: npx tsx --test lib/fi-list-cache.test.ts
//
// The adsb.fi hex list off the snapshot's critical path: the regen folds
// in the last list result and never waits out the 1 req/s spacing; a
// stale result starts one background refresh, which keeps the spacing.

import { test } from "node:test";
import assert from "node:assert";
import {
  LIST_REFRESH_MS,
  fiCircleWithCachedList,
  listIsFresh,
  refreshList,
  type CachedList,
  type ListCacheStore,
} from "./fi-list-cache";
import { ADSBFI_LIST_SPACING_MS, mergeListRows } from "./feeds/adsbfi";
import type { NormalizedAc } from "./types";

const ac = (hex: string): NormalizedAc => ({ hex, lat: 45, lon: -118, src: "fi" }) as unknown as NormalizedAc;

function memStore(initial: CachedList | null = null, claimOk = true) {
  let value = initial;
  const writes: CachedList[] = [];
  let claims = 0;
  const store: ListCacheStore = {
    read: async () => value,
    write: async (c) => {
      value = c;
      writes.push(c);
    },
    claim: async () => {
      claims++;
      return claimOk;
    },
  };
  return { store, writes, claims: () => claims };
}

test("mergeListRows keeps only tails the circle still misses", () => {
  const circle = [ac("aaaaaa")];
  const earlier = { rows: [ac("aaaaaa"), ac("bbbbbb"), ac("cccccc")], asked: 3, found: 3 };
  const r = mergeListRows(circle, ["bbbbbb"], earlier);
  assert.deepStrictEqual(r.rows.map((x) => x.hex), ["aaaaaa", "bbbbbb"]);
  assert.deepStrictEqual({ asked: r.list.asked, found: r.list.found }, { asked: 1, found: 1 });
});

test("mergeListRows: no earlier result means circle only, error only when tails are missing", () => {
  assert.deepStrictEqual(mergeListRows([ac("aaaaaa")], ["bbbbbb"], null).rows.length, 1);
  const failed = { rows: [], asked: 2, found: 0, error: "HTTP 429" };
  assert.strictEqual(mergeListRows([], ["bbbbbb"], failed).list.error, "HTTP 429");
  assert.strictEqual(mergeListRows([], [], failed).list.error, undefined);
});

test("listIsFresh: younger than the refresh window", () => {
  const r = { rows: [], asked: 0, found: 0 };
  assert.strictEqual(listIsFresh(null, 10), false);
  assert.strictEqual(listIsFresh({ at: 0, result: r }, LIST_REFRESH_MS - 1), true);
  assert.strictEqual(listIsFresh({ at: 0, result: r }, LIST_REFRESH_MS), false);
});

test("fresh cached list: folded in, no refresh scheduled", async () => {
  const { store } = memStore({ at: 1_000, result: { rows: [ac("bbbbbb")], asked: 1, found: 1 } });
  const scheduled: string[][] = [];
  const r = await fiCircleWithCachedList(["aaaaaa", "bbbbbb"], async () => [ac("aaaaaa")], {
    store,
    schedule: (m) => scheduled.push([...m]),
    now: () => 2_000,
  });
  assert.deepStrictEqual(r.rows.map((x) => x.hex), ["aaaaaa", "bbbbbb"]);
  assert.strictEqual(scheduled.length, 0);
});

test("stale or missing cached list: one refresh for the missing tails, regen does not wait", async () => {
  const { store } = memStore({ at: 0, result: { rows: [ac("bbbbbb")], asked: 1, found: 1 } });
  const scheduled: { missing: string[]; started: number }[] = [];
  const r = await fiCircleWithCachedList(["aaaaaa", "bbbbbb", "cccccc"], async () => [ac("aaaaaa")], {
    store,
    schedule: (m, started) => scheduled.push({ missing: [...m], started }),
    now: () => LIST_REFRESH_MS + 5,
  });
  // Stale rows still ride along until the refresh lands.
  assert.deepStrictEqual(r.rows.map((x) => x.hex), ["aaaaaa", "bbbbbb"]);
  assert.deepStrictEqual(scheduled, [{ missing: ["bbbbbb", "cccccc"], started: LIST_REFRESH_MS + 5 }]);
});

test("circle has every tail: no refresh, empty list stats", async () => {
  const { store } = memStore(null);
  let scheduled = 0;
  const r = await fiCircleWithCachedList(["aaaaaa"], async () => [ac("aaaaaa")], {
    store,
    schedule: () => scheduled++,
  });
  assert.strictEqual(scheduled, 0);
  assert.deepStrictEqual({ asked: r.list.asked, found: r.list.found }, { asked: 0, found: 0 });
});

test("a KV read failure is not a feed failure", async () => {
  const store: ListCacheStore = {
    read: async () => {
      throw new Error("kv down");
    },
    write: async () => {},
    claim: async () => true,
  };
  const r = await fiCircleWithCachedList(["aaaaaa", "bbbbbb"], async () => [ac("aaaaaa")], {
    store,
    schedule: () => {},
  });
  assert.strictEqual(r.rows.length, 1);
});

test("the circle failing still fails the leg", async () => {
  const { store } = memStore(null);
  await assert.rejects(
    fiCircleWithCachedList(["aaaaaa"], async () => {
      throw new Error("HTTP 503");
    }, { store, schedule: () => {} }),
    /503/,
  );
});

test("refreshList waits out the spacing from the circle, then writes", async () => {
  const { store, writes } = memStore(null);
  let clock = 10_000;
  const slept: number[] = [];
  const out = await refreshList(["bbbbbb"], 9_800, store, {
    now: () => clock,
    sleep: async (ms) => {
      slept.push(ms);
      clock += ms;
    },
    fetchList: async (missing) => ({ rows: [ac("bbbbbb")], asked: missing.length, found: 1 }),
  });
  assert.strictEqual(out, "refreshed");
  assert.deepStrictEqual(slept, [9_800 + ADSBFI_LIST_SPACING_MS - 10_000]);
  assert.strictEqual(writes.length, 1);
  assert.strictEqual(writes[0]!.result.found, 1);
});

test("refreshList: another instance holds the claim, nothing is fetched", async () => {
  const { store, writes } = memStore(null, false);
  let fetched = 0;
  const out = await refreshList(["bbbbbb"], 0, store, {
    fetchList: async () => {
      fetched++;
      return { rows: [], asked: 1, found: 0 };
    },
  });
  assert.strictEqual(out, "claimed-elsewhere");
  assert.strictEqual(fetched, 0);
  assert.strictEqual(writes.length, 0);
});

test("refreshList never throws", async () => {
  const store: ListCacheStore = {
    read: async () => null,
    write: async () => {
      throw new Error("kv down");
    },
    claim: async () => true,
  };
  const out = await refreshList(["bbbbbb"], 0, store, {
    now: () => 10_000,
    fetchList: async () => ({ rows: [], asked: 1, found: 0 }),
  });
  assert.strictEqual(out, "failed");
});
