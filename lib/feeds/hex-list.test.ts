// Run: npx tsx --test lib/feeds/hex-list.test.ts

import { test } from "node:test";
import assert from "node:assert";
import { providerLimits } from "../feed-budget";
import { chunkHexes, HEX_BATCH, hexListUrls, hexTickPlan, normalizeHexes } from "./hex-list";

test("normalizeHexes: lower-cases, dedupes, drops non-hex and ~ addresses", () => {
  assert.deepEqual(normalizeHexes(["A97AA3", "a97aa3", " a50e9f ", "~2a1b3c", "zzzzzz", "a1b2c"]), [
    "a97aa3",
    "a50e9f",
  ]);
});

test("chunkHexes: batches of at most size, order kept", () => {
  const hs = Array.from({ length: 7 }, (_, i) => `a0000${i}`);
  assert.deepEqual(chunkHexes(hs, 3).map((b) => b.length), [3, 3, 1]);
  assert.equal(chunkHexes(hs, 3)[2]?.[0], "a00006");
  assert.deepEqual(chunkHexes([], 3), []);
  assert.equal(chunkHexes(hs, 0).length, 7);
});

test("hexListUrls: one comma-separated GET per batch, per feed", () => {
  assert.deepEqual(hexListUrls("fi", ["A97AA3", "A50E9F"]), [
    "https://opendata.adsb.fi/api/v2/icao/a97aa3,a50e9f",
  ]);
  assert.deepEqual(hexListUrls("lol", ["a97aa3"]), ["https://api.adsb.lol/v2/icao/a97aa3"]);
  const many = Array.from({ length: 1200 }, (_, i) => (0xa00000 + i).toString(16));
  const urls = hexListUrls("fi", many);
  assert.equal(urls.length, Math.ceil(1200 / HEX_BATCH));
  // adsb.fi answered 414 at an 8.4 KB URL and 200 at 4.2 KB (2026-11-30).
  for (const u of urls) assert.ok(u.length < 4300, `url ${u.length} B`);
});

test("hexTickPlan: adsb.fi 1 req/s, list plus circle", () => {
  const { fi } = providerLimits({});
  const p = hexTickPlan("fi", 1500, fi, 1);
  assert.equal(p.requests, 3);
  // 4 requests a tick at 1 req/s → no closer than 4 s apart, 1 s between calls.
  assert.equal(p.minIntervalS, 4);
  assert.equal(p.spacingS, 1);
});

test("hexTickPlan: adsb.lol daily quota sets the interval", () => {
  const { lol } = providerLimits({});
  // 300 tails fit one request: same 192 s as today's single circle.
  assert.deepEqual(hexTickPlan("lol", 300, lol), {
    feed: "lol",
    requests: 1,
    minIntervalS: 192,
    spacingS: 0,
  });
  // 1,500 tails = 3 lists → 3x the interval on the anonymous quota.
  assert.equal(hexTickPlan("lol", 1500, lol).minIntervalS, 576);
  // A feeder key (7,200/day) brings one list back to 14 s.
  const feeder = providerLimits({ ADSBLOL_DAILY_QUOTA: "7200" }).lol;
  assert.equal(hexTickPlan("lol", 300, feeder).minIntervalS, 14);
  assert.equal(hexTickPlan("lol", 0, lol).minIntervalS, 0);
});
