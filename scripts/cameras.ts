// Fixed cameras (plate readers, speed, red-light) per state from
// OpenStreetMap via the Overpass API. Writes data/cameras/<st>.json.
//
//   npm run cameras                     Washington: query Overpass, write wa.json
//   npm run cameras -- --state OR       Oregon: write or.json
//   npm run cameras -- --from ov.json   use a saved Overpass response
//   npm run cameras -- --check          validate the committed file
//
// Overpass is a shared free service: run this by hand, weekly at most.
// Licence ODbL 1.0; see lib/cameras.ts.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  CAMERA_STATES,
  OSM_SOURCE,
  camerasFromOverpass,
  isCameraState,
  overpassQuery,
  countByKind,
  validateCameras,
  type CameraFile,
} from "../lib/cameras";

const ENDPOINT = "https://overpass-api.de/api/interpreter";

async function main() {
  const args = process.argv.slice(2);
  const stIdx = args.indexOf("--state");
  const st = (stIdx >= 0 ? args[stIdx + 1] ?? "" : "WA").toUpperCase();
  if (!isCameraState(st)) throw new Error(`unknown state ${st}; known: ${Object.keys(CAMERA_STATES).join(", ")}`);
  const OUT = `data/cameras/${st.toLowerCase()}.json`;
  if (args.includes("--check")) {
    const f = JSON.parse(readFileSync(OUT, "utf8")) as CameraFile;
    const errs = validateCameras(f, st);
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
      body: new URLSearchParams({ data: overpassQuery(st) }).toString(),
    });
    if (!res.ok) throw new Error(`overpass ${res.status}: ${(await res.text()).slice(0, 200)}`);
    body = await res.json();
  }
  if (!Array.isArray(body.elements)) throw new Error("overpass response has no elements array");
  const cameras = camerasFromOverpass(body.elements as Parameters<typeof camerasFromOverpass>[0], st);
  const file: CameraFile = {
    region: CAMERA_STATES[st].iso,
    fetched: new Date().toISOString(),
    osm_base: body.osm3s?.timestamp_osm_base ?? null,
    source: { ...OSM_SOURCE },
    cameras,
  };
  const errs = validateCameras(file, st);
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
