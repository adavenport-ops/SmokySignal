import { test } from "node:test";
import assert from "node:assert/strict";
import {
  OVERPASS_QUERY,
  brandName,
  cameraKind,
  cameraLine,
  camerasFromOverpass,
  camerasLede,
  flockCount,
  camerasGeoJson,
  cameraConesGeoJson,
  conePolygon,
  parseDirections,
  countByKind,
  countByState,
  type CameraState,
  operatorName,
  osmUrl,
  topValues,
  townCounts,
  validateCameras,
  type CameraFile,
} from "./cameras";
import { CAMERAS, CAMERA_FILES } from "./cameras-data";

test("kinds come from OSM tags", () => {
  assert.equal(cameraKind({ "surveillance:type": "ALPR", man_made: "surveillance" }), "alpr");
  assert.equal(cameraKind({ highway: "speed_camera" }), "speed");
  assert.equal(cameraKind({ type: "enforcement", enforcement: "maxspeed" }), "speed");
  assert.equal(cameraKind({ type: "enforcement", enforcement: "traffic_signals" }), "red_light");
  assert.equal(cameraKind({ type: "enforcement", enforcement: "check" }), null);
  assert.equal(cameraKind({ "surveillance:type": "camera" }), null);
  assert.equal(cameraKind(undefined), null);
});

test("camerasFromOverpass: positions from node or centre, WA box, dedupe, tags trimmed", () => {
  const out = camerasFromOverpass([
    { type: "node", id: 2, lat: 47.1, lon: -122.5, tags: { "surveillance:type": "ALPR", manufacturer: "Flock Safety", operator: " City of Lakewood ", direction: "90" } },
    { type: "node", id: 2, lat: 47.1, lon: -122.5, tags: { "surveillance:type": "ALPR" } },
    { type: "relation", id: 9, center: { lat: 47.25, lon: -122.44 }, tags: { type: "enforcement", enforcement: "traffic_signals" } },
    { type: "node", id: 3, lat: 40, lon: -100, tags: { highway: "speed_camera" } },
    { type: "way", id: 4, tags: { "surveillance:type": "ALPR" } },
    { type: "node", id: 5, lat: 47.6, lon: -122.3, tags: { amenity: "cafe" } },
  ]);
  assert.deepEqual(out.map((c) => c.id), ["n2", "r9"]);
  assert.equal(out[0]?.brand, "Flock Safety");
  assert.equal(out[0]?.operator, "City of Lakewood");
  assert.equal(out[0]?.direction, "90");
  assert.equal(out[1]?.kind, "red_light");
});

test("validateCameras catches bad rows and licence", () => {
  const f: CameraFile = {
    region: "US-WA",
    fetched: "2026-12-05T00:00:00Z",
    osm_base: null,
    source: { name: "x", url: "https://x", license: "CC0", license_url: "https://x" },
    cameras: [
      { id: "n1", kind: "alpr", lat: 47, lon: -122 },
      { id: "n1", kind: "alpr", lat: 47, lon: -122 },
      { id: "z9", kind: "alpr", lat: 30, lon: -122 },
    ],
  };
  const errs = validateCameras(f);
  assert.ok(errs.some((e) => /licence/.test(e)));
  assert.ok(errs.some((e) => /duplicate/.test(e)));
  assert.ok(errs.some((e) => /bad id/.test(e)));
  assert.ok(errs.some((e) => /outside WA/.test(e)));
});

test("each committed state file is valid ODbL data, and the merge keeps every camera once", () => {
  for (const st of Object.keys(CAMERA_FILES) as CameraState[]) {
    assert.deepEqual(validateCameras(CAMERA_FILES[st], st), [], st);
  }
  const total = Object.values(CAMERA_FILES).reduce((n, f) => n + f.cameras.length, 0);
  assert.equal(CAMERAS.cameras.length, total);
  assert.equal(new Set(CAMERAS.cameras.map((c) => c.id)).size, total, "no id in two state files");
  assert.ok(CAMERAS.cameras.every((c) => c.state === "WA" || c.state === "OR"));
  assert.deepEqual(countByState(CAMERAS.cameras).map((r) => r.state), ["WA", "OR"]);
  assert.equal(CAMERAS.source.license, "ODbL 1.0");
  assert.match(CAMERAS.source.url, /openstreetmap\.org\/copyright/);
});

test("counts, top values, town counts", () => {
  const cams = [
    { id: "n1", kind: "alpr" as const, lat: 47.16, lon: -122.52, brand: "Flock Safety", operator: "City of Lakewood" },
    { id: "n2", kind: "alpr" as const, lat: 47.17, lon: -122.5, brand: "Flock Safety" },
    { id: "n3", kind: "speed" as const, lat: 47.6, lon: -122.33 },
  ];
  assert.deepEqual(countByKind(cams), { alpr: 2, speed: 1, red_light: 0 });
  assert.deepEqual(topValues(cams, "brand"), [{ name: "Flock Safety", count: 2 }]);
  const towns = [
    { name: "Lakewood", slug: "lakewood", lat: 47.17, lon: -122.51 },
    { name: "Nowhere", slug: "nowhere", lat: 46.0, lon: -118.0 },
  ];
  const rows = townCounts(cams, towns, 4);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.total, 2);
});

test("GeoJSON, card line and OSM links", () => {
  const g = camerasGeoJson([{ id: "w7", kind: "speed", lat: 47, lon: -122 }]);
  assert.deepEqual(g.features[0]?.geometry, { type: "Point", coordinates: [-122, 47] });
  assert.equal(cameraLine({ kind: "alpr", brand: "Flock Safety", operator: "City of Lakewood" }), "Plate reader · Flock Safety · City of Lakewood");
  assert.equal(cameraLine({ kind: "red_light" }), "Red-light camera");
  assert.equal(osmUrl("n12"), "https://www.openstreetmap.org/node/12");
  assert.equal(osmUrl("r3"), "https://www.openstreetmap.org/relation/3");
  assert.match(OVERPASS_QUERY, /US-WA/);
  assert.match(OVERPASS_QUERY, /out center tags/);
});

test("operator names keep the voice: departments read as PD and fold together", () => {
  assert.equal(operatorName("Lakewood Police Department"), "Lakewood PD");
  assert.equal(operatorName("Everett Police"), "Everett PD");
  assert.equal(operatorName("Puyallup Police Dept."), "Puyallup PD");
  assert.equal(operatorName("Clark County Sheriff's Office"), "Clark County Sheriff's Office");
  assert.equal(operatorName("Lowe's"), "Lowe's");
  assert.equal(operatorName("State Police"), "State PD");
  assert.equal(operatorName("Police"), undefined);
  assert.equal(operatorName(undefined), undefined);
  const top = topValues(
    [
      { id: "n1", kind: "alpr", lat: 47, lon: -122, operator: "Everett Police" },
      { id: "n2", kind: "alpr", lat: 47, lon: -122, operator: "Everett Police Department" },
    ],
    "operator",
  );
  assert.deepEqual(top, [{ name: "Everett PD", count: 2 }]);
});

test("nothing the committed data renders says a banned word", () => {
  for (const c of CAMERAS.cameras) {
    assert.doesNotMatch(cameraLine(c), /\b(?:police|cops?|law enforcement)\b|!/i, c.id);
  }
});

test("parseDirections reads degrees, compass points and lists", () => {
  assert.deepEqual(parseDirections("90"), [90]);
  assert.deepEqual(parseDirections("370"), [10]);
  assert.deepEqual(parseDirections("-90"), [270]);
  assert.deepEqual(parseDirections("NE"), [45]);
  assert.deepEqual(parseDirections("ssw"), [202.5]);
  assert.deepEqual(parseDirections("90;270"), [90, 270]);
  assert.deepEqual(parseDirections("forward"), []);
  assert.deepEqual(parseDirections("90;sideways"), []);
  assert.deepEqual(parseDirections(undefined), []);
});

test("cone points the right way and closes", () => {
  const north = conePolygon(47, -122, 0).coordinates[0]!;
  assert.deepEqual(north[0], [-122, 47]);
  assert.deepEqual(north[north.length - 1], [-122, 47]);
  const mid = north[Math.floor(north.length / 2)]!;
  assert.ok(mid[1]! > 47 && Math.abs(mid[0]! + 122) < 1e-6, "middle of the arc is due north");
  const east = conePolygon(47, -122, 90).coordinates[0]!;
  const emid = east[Math.floor(east.length / 2)]!;
  assert.ok(emid[0]! > -122 && Math.abs(emid[1]! - 47) < 1e-6, "middle of the arc is due east");
  const fc = cameraConesGeoJson([
    { lat: 47, lon: -122, kind: "speed", dirs: [0, 180] },
    { lat: 47, lon: -122, kind: "alpr", dirs: [] },
  ]);
  assert.equal(fc.features.length, 2);
  const g = camerasGeoJson([{ id: "n1", kind: "speed", lat: 47, lon: -122, direction: "N;S" }]);
  assert.equal(g.features[0]?.properties?.dirs, "0;180");
});

test("camerasLede: totals first, Flock share of plate readers, singular forms", () => {
  const mk = (kind: "alpr" | "speed" | "red_light", brand?: string, state: "WA" | "OR" = "WA") => ({
    id: "n1",
    kind,
    lat: 47,
    lon: -122,
    state,
    ...(brand ? { brand } : {}),
  });
  const cams = [mk("alpr", "Flock Safety"), mk("alpr", "Motorola"), mk("alpr"), mk("speed"), mk("red_light")];
  assert.equal(flockCount(cams), 1);
  assert.equal(
    camerasLede(cams),
    "OpenStreetMap shows 5 fixed cameras in Washington: 3 automated plate readers (1 of them Flock Safety), 1 speed camera and 1 red-light camera.",
  );
  assert.equal(
    camerasLede([mk("speed"), mk("speed")]),
    "OpenStreetMap shows 2 fixed cameras in Washington: 0 automated plate readers, 2 speed cameras and 0 red-light cameras.",
  );
  assert.equal(
    camerasLede([mk("alpr", "Flock Safety"), mk("alpr", "Flock Safety", "OR"), mk("speed", undefined, "OR")]),
    "OpenStreetMap shows 3 fixed cameras in Washington and Oregon: 2 automated plate readers (2 of them Flock Safety), 1 speed camera and 0 red-light cameras. Washington has 1 (1 Flock); Oregon has 2 (1 Flock).",
  );
  // The committed files read as a sentence with thousands separators.
  assert.match(camerasLede(CAMERAS.cameras), /^OpenStreetMap shows [\d,]+ fixed cameras in Washington and Oregon: /);
});

test("brandName folds every Flock spelling into one maker", () => {
  assert.equal(brandName("Flock"), "Flock Safety");
  assert.equal(brandName("flock"), "Flock Safety");
  assert.equal(brandName(" Flock Safety "), "Flock Safety");
  assert.equal(brandName("Flock Safety Inc."), "Flock Safety");
  assert.equal(brandName("Flockton Systems"), "Flockton Systems");
  assert.equal(brandName("Motorola"), "Motorola");
  assert.equal(brandName(undefined), undefined);
});

test("committed camera data: the maker list and the Flock count agree", () => {
  const cams = CAMERAS.cameras;
  const fromMakers = topValues(cams.filter((c) => c.kind === "alpr"), "brand", 50).find((b) => b.name === "Flock Safety")?.count ?? 0;
  assert.equal(flockCount(cams), fromMakers);
  assert.ok(!cams.some((c) => c.brand && /^flock/i.test(c.brand) && c.brand !== "Flock Safety"));
});
