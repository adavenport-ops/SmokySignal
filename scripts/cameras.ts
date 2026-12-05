// Fixed cameras (plate readers, speed, red-light) in Washington from
// OpenStreetMap via the Overpass API. Writes data/cameras/wa.json.
//
//   npm run cameras                     query Overpass, write the file
//   npm run cameras -- --from ov.json   use a saved Overpass response
//   npm run cameras -- --check          validate the committed file
//
// Overpass is a shared free service: run this by hand, weekly at most.
// Licence ODbL 1.0; see lib/cameras.ts.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  OSM_SOURCE,
  OVERPASS_QUERY,
  camerasFromOverpass,
  countByKind,
  validateCameras,
  type CameraFile,
} from "../lib/cameras";

const OUT = "data/cameras/wa.json";
const ENDPOINT = "https://overpass-api.de/api/interpreter";

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--check")) {
    const f = JSON.parse(readFileSync(OUT, "utf8")) as CameraFile;
    const errs = validateCameras(f);
    console.log(`${f.cameras.length} cameras, fetched ${f.fetched}`, countByKind(f.cameras));
    if (errs.length) {
      console.error(errs.join("\n"));
      process.exit(1);
    }
    return;
  }
  const fromIdx = args.indexOf("--from");
  let body: { elements: unknown[]; osm3s?: { timestamp_osm_base?: string } };
  if (fromIdx >= 0) {
    body = JSON.parse(readFileSync(args[fromIdx + 1]!, "utf8"));
  } else {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "smokysignal-cameras/1" },
      body: new URLSearchParams({ data: OVERPASS_QUERY }).toString(),
    });
    if (!res.ok) throw new Error(`overpass ${res.status}: ${(await res.text()).slice(0, 200)}`);
    body = await res.json();
  }
  if (!Array.isArray(body.elements)) throw new Error("overpass response has no elements array");
  const cameras = camerasFromOverpass(body.elements as Parameters<typeof camerasFromOverpass>[0]);
  const file: CameraFile = {
    region: "US-WA",
    fetched: new Date().toISOString(),
    osm_base: body.osm3s?.timestamp_osm_base ?? null,
    source: { ...OSM_SOURCE },
    cameras,
  };
  const errs = validateCameras(file);
  if (errs.length) throw new Error(errs.join("\n"));
  if (cameras.length < 50) throw new Error(`only ${cameras.length} cameras; refusing to overwrite`);
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(file, null, 0).replace(/\},\{"id"/g, '},\n{"id"') + "\n");
  console.log(`wrote ${OUT}: ${cameras.length}`, countByKind(cameras), `osm_base ${file.osm_base}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
