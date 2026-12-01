// One-shot live check of every ADS-B feed for the WA region circle.
// Usage: npm run feeds:check
//
// Asks each feed exactly once (adsb.fi, adsb.lol, airplanes.live), then merges
// the answers the way the snapshot does and prints per-feed counts. airplanes.live is asked even
// when SS_FEED_APL is off so the check shows whether access was granted.
// Costs one metered adsb.lol request out of the 500/day anonymous quota.
// Reads no KV and writes nothing.
//
// Hex-list probe (B30): npm run feeds:check -- --hex 60,300 [--batch 500]
// Asks adsb.fi and adsb.lol for N transponder codes in one comma-separated
// GET per batch, taken from the state registries in data/gov-aircraft/ and
// padded with hexes from the regional circle so the answer is not empty at
// night. Prints status, latency, URL size, rows and adsb.lol's remaining
// quota. adsb.fi calls are spaced 1.1 s apart (1 req/s limit), and after a
// 4xx from adsb.fi it is not asked again; a 429 from either stops the probe.
// Costs one adsb.lol request per batch plus the circle above.

import { mergeByHex } from "../lib/feed-merge";
import { summarizeSources } from "../lib/feed-sources";
import { fetchAdsbFi } from "../lib/feeds/adsbfi";
import { fetchAdsbLol } from "../lib/feeds/adsblol";
import { fetchAirplanesLive } from "../lib/feeds/airplaneslive";
import { FEED_UA, feedErrorCode } from "../lib/feeds/http";
import { REGION } from "../lib/feeds/region";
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
  if (sizes) await hexProbe(sizes, batchArg(process.argv.slice(2)), merged.map((a) => a.hex));
}

function registryHexes(): string[] {
  // Relative to this file, so the probe works from any working directory.
  const dir = join(__dirname, "..", "data", "gov-aircraft");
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

/** adsb.fi allows 1 req/s; keep a margin. */
const FI_SPACING_MS = 1100;

async function hexProbe(sizes: number[], batch: number, pad: string[]) {
  const registry = new Set(normalizeHexes([...FLEET.map(fleetHex), ...registryHexes()]));
  const pool = normalizeHexes([...registry, ...pad]);
  console.log(
    `\nhex-list probe · registry hexes: ${registry.size} · pool with circle padding: ${pool.length} · batch ${batch}`,
  );
  console.log("feed  n     batches  status  rows  registry-up  url-bytes  ms     lol-remaining");
  // adsb.fi counts 4xx/429 toward a temporary IP block: after one, ask it nothing more.
  let fiBlocked = false;
  // The circle above just asked adsb.fi; space the first list from it too.
  let lastFiAt = Date.now();
  for (const n of sizes) {
    const hexes = pool.slice(0, n);
    if (hexes.length < n) console.log(`  (only ${hexes.length} hexes available for n=${n})`);
    for (const feed of ["fi", "lol"] as HexFeed[]) {
      if (feed === "fi" && fiBlocked) {
        console.log(`fi    ${String(hexes.length).padEnd(5)} skipped after an earlier adsb.fi error`);
        continue;
      }
      const urls = hexListUrls(feed, hexes, batch);
      let rows = 0;
      let up = 0;
      let ms = 0;
      let status = "ok";
      let remaining = feed === "lol" ? "" : "-";
      for (const url of urls) {
        if (feed === "fi") {
          const wait = FI_SPACING_MS - (Date.now() - lastFiAt);
          if (wait > 0) await sleep(wait);
          lastFiAt = Date.now();
        }
        const t0 = Date.now();
        const headers: Record<string, string> = { "user-agent": FEED_UA };
        if (feed === "lol" && process.env.ADSBLOL_API_KEY) headers["x-api-key"] = process.env.ADSBLOL_API_KEY;
        try {
          const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
          ms += Date.now() - t0;
          if (feed === "lol") remaining = res.headers.get("x-ratelimit-remaining") ?? remaining;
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
      }
      const bytes = urls.length ? Math.max(...urls.map((u) => u.length)) : 0;
      console.log(
        `${feed.padEnd(5)} ${String(hexes.length).padEnd(5)} ${String(urls.length).padStart(7)}  ${status.padEnd(6)} ${String(rows).padStart(5)}  ${String(up).padStart(11)}  ${String(bytes).padStart(9)}  ${String(ms).padStart(5)}  ${remaining}`,
      );
      if (status === "429" || status === "rate_limited") {
        console.log(`  ${feed} answered 429: stopping the probe.`);
        return;
      }
      if (feed === "fi" && /^4\d\d$/.test(status)) fiBlocked = true;
    }
  }
}

function argValue(argv: string[], flag: string): string | null {
  const i = argv.indexOf(flag);
  return i < 0 ? null : (argv[i + 1] ?? "");
}

function hexArg(argv: string[]): number[] | null {
  const v = argValue(argv, "--hex");
  if (v === null) return null;
  const sizes = (v || "60,300")
    .split(",")
    .map((x) => Math.floor(Number(x)))
    .filter((x) => x > 0);
  return sizes.length ? sizes : [60, 300];
}

/** --batch N sends lists of up to N hexes (default HEX_BATCH, 500). */
function batchArg(argv: string[]): number {
  const n = Math.floor(Number(argValue(argv, "--batch")));
  return n > 0 ? n : HEX_BATCH;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
