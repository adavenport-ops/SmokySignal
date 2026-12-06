// Run: npx tsx --test lib/camera-export.test.ts
//
// Sat-nav camera files (B64): plate readers out, date and ODbL inside,
// XML escaped, CSV shaped for Garmin POI Loader.

import { test } from "node:test";
import assert from "node:assert/strict";
import { camerasGarminCsv, camerasGpx, exportFilename, exportPath, parseExportSlug } from "./camera-export";
import { CAMERA_FILES } from "./cameras-data";
import type { CameraFile } from "./cameras";

const file: CameraFile = {
  region: "US-WA",
  fetched: "2026-12-05T22:26:15.130Z",
  osm_base: "2026-12-05T22:25:03Z",
  source: { name: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright", license: "ODbL 1.0", license_url: "https://opendatacommons.org/licenses/odbl/1-0/" },
  cameras: [
    { id: "n1", kind: "speed", lat: 47.1, lon: -122.1, operator: "City of A & B", direction: "90" },
    { id: "n2", kind: "alpr", lat: 47.2, lon: -122.2 },
    { id: "n3", kind: "red_light", lat: 47.3, lon: -122.3, operator: 'Town "C", WA' },
  ],
};

test("GPX: metadata carries date and licence, plate readers left out, XML escaped", () => {
  const g = camerasGpx("WA", file);
  assert.match(g, /<time>2026-12-05T22:26:15.130Z<\/time>/);
  assert.match(g, /ODbL 1\.0/);
  assert.match(g, /OSM copy as of 2026-12-05/);
  assert.equal((g.match(/<wpt /g) ?? []).length, 2);
  assert.match(g, /City of A &amp; B · facing 90 · OSM n1/);
  assert.doesNotMatch(g, /n2/);
});

test("CSV: lon,lat,name,comment rows with quotes doubled and ODbL tag", () => {
  const rows = camerasGarminCsv("WA", file).trim().split("\r\n");
  assert.equal(rows.length, 2);
  assert.equal(rows[0], "-122.100000,47.100000,Speed camera,City of A & B · facing 90 · OSM n1 · © OSM contributors ODbL 2026-12-05");
  assert.equal(rows[1], '-122.300000,47.300000,Red-light camera,"Town ""C"", WA · OSM n3 · © OSM contributors ODbL 2026-12-05"');
});

test("names and slugs", () => {
  assert.equal(exportFilename("WA", file, "gpx"), "smokysignal-cameras-wa-2026-12-05.gpx");
  assert.equal(exportPath("OR", "csv"), "/cameras/export/or.csv");
  assert.deepEqual(parseExportSlug("WA.GPX"), { state: "WA", fmt: "gpx" });
  assert.equal(parseExportSlug("id.gpx"), null);
  assert.equal(parseExportSlug("wa.kml"), null);
});

test("shipped files export a sane number of cameras", () => {
  for (const st of ["WA", "OR"] as const) {
    const n = camerasGarminCsv(st, CAMERA_FILES[st]).trim().split("\r\n").length;
    assert.ok(n > 20 && n < 2000, `${st} ${n}`);
  }
});
