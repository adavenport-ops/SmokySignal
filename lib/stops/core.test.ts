import { test } from "node:test";
import assert from "node:assert/strict";
import { foldStops, latestDay, mergeCityCells, parseEverettRows, parseSeattleRows, stopCellLine, stopsGeoJson, STOP_CELL_LAT, STOP_CELL_LON } from "./core";

// Two real rows from data.seattle.gov 33kz-ixgy (2026-12-01), trimmed to the fields we ask for.
const REAL = [
  { cad_event_original_time_queued: "2026-12-01T23:59:26.000", dispatch_longitude: "-122.37644504", dispatch_latitude: "47.54468257" },
  { cad_event_original_time_queued: "2026-12-01T23:55:32.000", dispatch_longitude: "-122.34348236", dispatch_latitude: "47.61216960" },
];

test("parses real rows and drops redacted or out-of-city points", () => {
  const rows = parseSeattleRows([
    ...REAL,
    { cad_event_original_time_queued: "2026-12-01T10:00:00.000", dispatch_longitude: "-1", dispatch_latitude: "-1" },
    { cad_event_original_time_queued: "2026-12-01T10:00:00.000", dispatch_longitude: "-122.44", dispatch_latitude: "47.25" },
    { cad_event_original_time_queued: "", dispatch_longitude: "-122.34", dispatch_latitude: "47.61" },
    { dispatch_longitude: "-122.34", dispatch_latitude: "47.61" },
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { lat: 47.54468257, lon: -122.37644504, at: "2026-12-01T23:59:26.000" });
  assert.deepEqual(parseSeattleRows({ error: true }), []);
});

test("folds into cells with count, latest day and peak hour, busiest first", () => {
  const at = (d: string, h: number) => `${d}T${String(h).padStart(2, "0")}:10:00.000`;
  const rows = [
    { lat: 47.6121, lon: -122.3434, at: at("2026-11-20", 16) },
    { lat: 47.6122, lon: -122.3433, at: at("2026-11-28", 16) },
    { lat: 47.6123, lon: -122.3432, at: at("2026-11-02", 9) },
    { lat: 47.5447, lon: -122.3764, at: at("2026-12-01", 23) },
  ];
  const cells = foldStops(rows, "seattle");
  assert.equal(cells.length, 2);
  assert.equal(cells[0]!.count, 3);
  assert.equal(cells[0]!.city, "seattle");
  assert.ok(cells[0]!.id.startsWith("seattle:"));
  assert.equal(cells[0]!.last, "2026-11-28");
  assert.equal(cells[0]!.peak, 16);
  // Centre sits inside the cell that holds the points.
  assert.ok(Math.abs(cells[0]!.lat - 47.6122) <= STOP_CELL_LAT / 2);
  assert.ok(Math.abs(cells[0]!.lon + 122.3433) <= STOP_CELL_LON / 2);
  assert.equal(latestDay(rows), "2026-12-01");
  assert.equal(latestDay([]), null);
});

test("geojson keeps good cells only", () => {
  const fc = stopsGeoJson([
    { id: "a", city: "seattle", lat: 47.61, lon: -122.34, count: 3, last: "2026-11-28", peak: 16 },
    { id: "b", city: "seattle", lat: Number.NaN, lon: -122.34, count: 3, last: "", peak: 0 },
    { id: "c", city: "seattle", lat: 47.61, lon: -122.34, count: 0, last: "", peak: 0 },
  ]);
  assert.equal(fc.features.length, 1);
  assert.deepEqual(fc.features[0]!.geometry.coordinates, [-122.34, 47.61]);
});

test("cell line reads naturally and passes the voice rules", () => {
  assert.equal(stopCellLine({ count: 1, last: "2026-12-01", peak: 23 }), "1 traffic stop within a few blocks in 90 days. Latest Dec 1.");
  assert.equal(
    stopCellLine({ count: 23, last: "2026-11-28", peak: 16 }),
    "23 traffic stops within a few blocks in 90 days, most around 16:00. Latest Nov 28.",
  );
  assert.doesNotMatch(stopCellLine({ count: 9, last: "2026-11-28", peak: 7 }), /police|cop\b|law enforcement|!/i);
});

// Two real rows from data.everettwa.gov f6vp-3svh (2026-12-03), trimmed to the fields we ask for.
const EVERETT = [
  { datetimereceived: "2026-12-03T23:55:20.000", geomcoordinate: { type: "Point", coordinates: [-122.181783, 47.979763] } },
  { datetimereceived: "2026-12-03T23:37:22.000", geomcoordinate: { type: "Point", coordinates: [-122.20853, 47.976529] } },
];

test("parses Everett rows, drops future-dated and out-of-city ones", () => {
  const rows = parseEverettRows(
    [
      ...EVERETT,
      { datetimereceived: "2026-12-20T10:16:00.000", geomcoordinate: { type: "Point", coordinates: [-122.2, 47.97] } },
      { datetimereceived: "2026-12-01T10:00:00.000", geomcoordinate: { type: "Point", coordinates: [-122.34, 47.61] } },
      { datetimereceived: "2026-12-01T10:00:00.000" },
    ],
    "2026-12-06",
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { lat: 47.979763, lon: -122.181783, at: "2026-12-03T23:55:20.000" });
  // Seattle parser drops a Seattle row dated after maxDay too.
  assert.equal(parseSeattleRows(REAL, "2026-11-30").length, 0);
});

test("a city that failed keeps its old cells; a fresh city replaces its own", () => {
  const prev = [
    { id: "seattle:1:1", city: "seattle" as const, lat: 47.6, lon: -122.3, count: 4, last: "2026-11-01", peak: 9 },
    { id: "everett:2:2", city: "everett" as const, lat: 47.9, lon: -122.2, count: 9, last: "2026-11-01", peak: 9 },
  ];
  const freshSeattle = [{ id: "seattle:3:3", city: "seattle" as const, lat: 47.61, lon: -122.31, count: 2, last: "2026-12-01", peak: 16 }];
  const merged = mergeCityCells(prev, { seattle: freshSeattle });
  assert.deepEqual(merged.map((c) => c.id), ["everett:2:2", "seattle:3:3"]);
  assert.deepEqual(mergeCityCells(prev, {}).map((c) => c.id), ["everett:2:2", "seattle:1:1"]);
});
