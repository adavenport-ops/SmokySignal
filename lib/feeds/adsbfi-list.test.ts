// Run: npx tsx --test lib/feeds/adsbfi-list.test.ts
//
// B34b: adsb.fi circle plus the registry hex list. The list asks only for
// tails the circle missed, waits out the 1 req/s spacing, and a list
// failure keeps the circle rows.

import { test, mock } from "node:test";
import assert from "node:assert";
import { ADSBFI_LIST_SPACING_MS, fetchAdsbFiWithList, hexListEnabled, missingHexes } from "./adsbfi";
import type { NormalizedAc } from "../types";

const REGION = { lat: 47.4, lon: -120.8, nm: 250 };
const row = (hex: string, extra: Record<string, unknown> = {}) => ({ hex, lat: 45, lon: -118, alt_baro: 5000, gs: 120, ...extra });

function stubCircle(rows: unknown[]) {
  return mock.method(globalThis, "fetch", async () =>
    new Response(JSON.stringify({ ac: rows, now: Date.now() }), { status: 200, headers: { "content-type": "application/json" } }),
  );
}

test("on by default; SS_FEED_HEXLIST=0 turns it off", () => {
  assert.strictEqual(hexListEnabled({}), true);
  assert.strictEqual(hexListEnabled({ SS_FEED_HEXLIST: "1" }), true);
  assert.strictEqual(hexListEnabled({ SS_FEED_HEXLIST: "0" }), false);
});

test("missingHexes: registry minus circle, normalized", () => {
  const circle = [{ hex: "A1B2C3" }] as NormalizedAc[];
  assert.deepStrictEqual(missingHexes(["a1b2c3", "ABCDEF", "bad", "abcdef"], circle), ["abcdef"]);
});

test("off: circle only, no list request", async () => {
  const f = stubCircle([row("a1b2c3")]);
  try {
    const r = await fetchAdsbFiWithList(REGION, ["a1b2c3", "abcdef"], undefined, { enabled: false });
    assert.strictEqual(r.list, null);
    assert.strictEqual(r.rows.length, 1);
    assert.strictEqual(f.mock.callCount(), 1);
  } finally {
    f.mock.restore();
  }
});

test("on: list asks for the missed tails after the spacing and adds what it finds", async () => {
  const f = stubCircle([row("a1b2c3")]);
  const urls: string[] = [];
  const slept: number[] = [];
  let clock = 1_000;
  try {
    const r = await fetchAdsbFiWithList(REGION, ["a1b2c3", "abcdef", "123456"], undefined, {
      enabled: true,
      deps: {
        now: () => clock,
        sleep: async (ms) => {
          slept.push(ms);
          clock += ms;
        },
        fetchJson: async (url) => {
          urls.push(url);
          return { ac: [row("abcdef"), row("ffffff")], now: clock };
        },
      },
    });
    assert.deepStrictEqual(urls, ["https://opendata.adsb.fi/api/v2/icao/abcdef,123456"]);
    assert.deepStrictEqual(slept, [ADSBFI_LIST_SPACING_MS]);
    assert.deepStrictEqual(r.rows.map((x) => x.hex), ["a1b2c3", "abcdef"]); // ffffff not asked for: dropped
    assert.deepStrictEqual({ asked: r.list?.asked, found: r.list?.found }, { asked: 2, found: 1 });
  } finally {
    f.mock.restore();
  }
});

test("on: a list failure keeps the circle rows and reports the error", async () => {
  const f = stubCircle([row("a1b2c3")]);
  try {
    const r = await fetchAdsbFiWithList(REGION, ["a1b2c3", "abcdef"], undefined, {
      enabled: true,
      deps: { sleep: async () => {}, fetchJson: async () => { throw new Error("HTTP 429"); } },
    });
    assert.deepStrictEqual(r.rows.map((x) => x.hex), ["a1b2c3"]);
    assert.strictEqual(r.list?.found, 0);
    assert.match(r.list?.error ?? "", /429/);
  } finally {
    f.mock.restore();
  }
});

test("on: nothing missing means no list request", async () => {
  const f = stubCircle([row("a1b2c3")]);
  let called = 0;
  try {
    const r = await fetchAdsbFiWithList(REGION, ["a1b2c3"], undefined, {
      enabled: true,
      deps: { fetchJson: async () => { called++; return { ac: [] }; } },
    });
    assert.strictEqual(called, 0);
    assert.strictEqual(r.list?.asked, 0);
  } finally {
    f.mock.restore();
  }
});
