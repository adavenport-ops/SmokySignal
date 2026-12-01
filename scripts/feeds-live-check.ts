// One-shot live check of every ADS-B feed for the WA region circle.
// Usage: npm run feeds:check
//
// Asks each feed exactly once (adsb.fi, adsb.lol, airplanes.live), then merges
// the answers the way the snapshot does and prints per-feed counts. airplanes.live is asked even
// when SS_FEED_APL is off so the check shows whether access was granted.
// Costs one metered adsb.lol request out of the 500/day anonymous quota.
// Reads no KV and writes nothing.
//
// Hex-list probe (B30): npm run feeds:check -- --hex 60,300
// Asks adsb.fi and adsb.lol for N transponder codes in one comma-separated
// GET per batch, taken from the state registries in data/gov-aircraft/ and
// padded with hexes from the regional circle so the answer is not empty at
// night. Prints status, latency, URL size, rows and adsb.lol's remaining
// quota. adsb.fi calls are spaced 1.1 s apart (1 req/s limit). Costs one
// adsb.lol request per batch plus the circle above.

import { mergeByHex } from "../lib/feed-merge";
import { summarizeSources } from "../lib/feed-sources";
import { fetchAdsbFi } from "../lib/feeds/adsbfi";
import { fetchAdsbLol } from "../lib/feeds/adsblol";
import { fetchAirplanesLive } from "../lib/feeds/airplaneslive";
import { feedErrorCode } from "../lib/feeds/http";
import { REGION } from "../lib/feeds/region";
import { FEED_UA } from "../lib/feeds/http";
import { HEX_BATCH, hexListUrls, normalizeHexes, type HexFeed } from "../lib/feeds/hex-list";
import { FLEET, fleetHex } from "../lib/seed";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { FeedSrc, NormalizedAc } from "../lib/types";

type Row = { src: FeedSrc; rows: NormalizedAc[] | null; ms: number; err?: string };

async function time(src: FeedSrc, fn: () => Promise<NormalizedAc[]>): Promise<Row> {
  const t0 = Date.now();
  try {
    const rows = await fn();
    return { src, rows, ms: Date.now() - t0 };
  } catch (e) {
    return { src, rows: null, ms: Date.now() - t0, err: feedErrorCode(e) };
  }
}

async function main() {
  const fleetHexes = FLEET.map(fleetHex).filter(Boolean);
  const fleet = new Set(fleetHexes);
  console.log(
    `region: ${REGION.lat},${REGION.lon} r=${REGION.nm} nm · fleet tails: ${fleet.size}`,
  );

  const regional = await Promise.all([
    time("fi", () => fetchAdsbFi(REGION)),
    time("lol", () => fetchAdsbLol(REGION)),
    time("apl", () => fetchAirplanesLive(REGION)),
  ]);

  console.log("\nfeed  status  aircraft  fleet  latency");
  for (const r of regional) {
    const n = r.rows?.length ?? 0;
    const f = r.rows?.filter((a) => fleet.has(a.hex)).length ?? 0;
    const status = r.rows ? "ok" : `err:${r.err}`;
    console.log(
      `${r.src.padEnd(5)} ${status.padEnd(7)} ${String(n).padStart(8)}  ${String(f).padStart(5)}  ${r.ms} ms`,
    );
  }

  const answered = regional.filter((r) => r.rows && r.rows.length > 0);
  const merged = mergeByHex(answered.map((r) => r.rows!));
  const bySrc = new Map<string, number>();
  let multi = 0;
  for (const a of merged) {
    bySrc.set(a.src ?? "?", (bySrc.get(a.src ?? "?") ?? 0) + 1);
    if ((a.sources?.length ?? 0) > 1) multi++;
  }
  console.log(`\nmerged (${summarizeSources(answered.map((r) => r.src))}): ${merged.length} unique aircraft`);
  console.log(`  seen by more than one feed: ${multi}`);
  for (const r of answered) {
    const only = merged.filter((a) => a.sources?.length === 1 && a.sources[0] === r.src).length;
    console.log(`  only ${r.src}: ${only} · position from ${r.src}: ${bySrc.get(r.src) ?? 0}`);
  }
  const fleetUp = merged.filter((a) => fleet.has(a.hex));
  console.log(`  fleet tails in the merge: ${fleetUp.length}`);
  for (const a of fleetUp) {
    console.log(`    ${a.hex} via ${a.src} (seen by ${a.sources?.join(",")}) alt ${a.alt_baro ?? "?"}`);
  }

  const sizes = hexArg(process.argv.slice(2));
  if (sizes) await hexProbe(sizes, merged.map((a) => a.hex));
}

function registryHexes(): string[] {
  const dir = join(process.cwd(), "data", "gov-aircraft");
  const out: string[] = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    const body = JSON.parse(readFileSync(join(dir, f), "utf8")) as {
      aircraft?: { icao_hex?: string | null }[];
    };
    for (const a of body.aircraft ?? []) if (a.icao_hex) out.push(a.icao_hex);
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function hexProbe(sizes: number[], pad: string[]) {
  const pool = normalizeHexes([...FLEET.map(fleetHex), ...registryHexes(), ...pad]);
  const registry = new Set(normalizeHexes([...FLEET.map(fleetHex), ...registryHexes()]));
  console.log(`\nhex-list probe · registry hexes: ${registry.size} · pool with padding: ${pool.length}`);
  console.log("feed  n     batches  status  rows  registry-up  url-bytes  ms     lol-remaining");
  for (const n of sizes) {
    const hexes = pool.slice(0, n);
    if (hexes.length < n) console.log(`  (only ${hexes.length} hexes available for n=${n})`);
    for (const feed of ["fi", "lol"] as HexFeed[]) {
      const urls = hexListUrls(feed, hexes, HEX_BATCH);
      let rows = 0;
      let up = 0;
      let ms = 0;
      let status = "ok";
      let remaining = "";
      for (const url of urls) {
        const t0 = Date.now();
        const headers: Record<string, string> = { "user-agent": FEED_UA };
        if (feed === "lol" && process.env.ADSBLOL_API_KEY) headers["x-api-key"] = process.env.ADSBLOL_API_KEY;
        try {
          const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
          ms += Date.now() - t0;
          remaining = res.headers.get("x-ratelimit-remaining") ?? remaining;
          if (!res.ok) {
            status = String(res.status);
            break;
          }
          const body = (await res.json()) as { ac?: { hex: string }[] };
          rows += body.ac?.length ?? 0;
          up += body.ac?.filter((a) => registry.has(a.hex)).length ?? 0;
        } catch (e) {
          ms += Date.now() - t0;
          status = feedErrorCode(e);
          break;
        }
        if (feed === "fi") await sleep(1100);
      }
      const bytes = Math.max(...urls.map((u) => u.length));
      console.log(
        `${feed.padEnd(5)} ${String(hexes.length).padEnd(5)} ${String(urls.length).padStart(7)}  ${status.padEnd(6)} ${String(rows).padStart(5)}  ${String(up).padStart(11)}  ${String(bytes).padStart(9)}  ${String(ms).padStart(5)}  ${remaining}`,
      );
    }
    await sleep(1100);
  }
}

function hexArg(argv: string[]): number[] | null {
  const i = argv.indexOf("--hex");
  if (i < 0) return null;
  const sizes = (argv[i + 1] ?? "60,300")
    .split(",")
    .map((x) => Math.floor(Number(x)))
    .filter((x) => x > 0);
  return sizes.length ? sizes : [60, 300];
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
