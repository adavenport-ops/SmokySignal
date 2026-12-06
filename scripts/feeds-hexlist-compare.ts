// B34b old-vs-new check against the live feeds (read-only GETs, 2 per run
// on adsb.fi). Old = the circle alone; new = circle plus the registry hex
// list. Prints what the list adds and which tails it would mark away.
//
//   npm run feeds:hexlist [-- --runs 3]
//
// Run from a machine that can reach opendata.adsb.fi (helm); the cloud
// container's proxy blocks it.

import { fetchAdsbFiWithList } from "../lib/feeds/adsbfi";
import { REGION } from "../lib/feeds/region";
import { FLEET, fleetHex } from "../lib/seed";

async function main() {
  const i = process.argv.indexOf("--runs");
  const runs = i > 0 ? Math.max(1, Math.min(10, Number(process.argv[i + 1]) || 1)) : 1;
  const hexToTail = new Map(FLEET.map((f) => [fleetHex(f), f.tail]));
  const hexes = [...hexToTail.keys()].filter(Boolean);
  console.log(`registry tails: ${hexes.length} · circle ${REGION.lat},${REGION.lon} r${REGION.nm} nm`);
  for (let n = 1; n <= runs; n++) {
    const t0 = Date.now();
    const r = await fetchAdsbFiWithList(REGION, hexes, AbortSignal.timeout(10_000), { enabled: true });
    const ms = Date.now() - t0;
    const listHex = new Set((r.list?.rows ?? []).map((x) => x.hex));
    const circleFleet = r.rows.filter((x) => hexToTail.has(x.hex) && !listHex.has(x.hex));
    console.log(
      `run ${n}: ${ms} ms · circle rows ${r.rows.length - listHex.size} (fleet ${circleFleet.length}) · list asked ${r.list?.asked ?? 0}, found ${r.list?.found ?? 0}${r.list?.error ? ` · list error ${r.list.error}` : ""}`,
    );
    for (const a of r.list?.rows ?? []) {
      console.log(`  away: ${hexToTail.get(a.hex) ?? a.hex} ${a.lat?.toFixed(2)},${a.lon?.toFixed(2)} alt ${a.alt_baro ?? "?"} gs ${a.gs ?? "?"}`);
    }
    if (n < runs) await new Promise((res) => setTimeout(res, 15_000));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
