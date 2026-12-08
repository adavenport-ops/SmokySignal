import { test } from "node:test";
import assert from "node:assert/strict";
import {
  callableFromGeoJson,
  cameraListLine,
  parseStored,
  serializeStored,
  shouldReplace,
  type StoredCameras,
} from "./camera-store";

const body = {
  type: "FeatureCollection",
  fetched: "2026-12-05T22:26:15.130Z",
  features: [
    { type: "Feature", properties: { id: "n1", kind: "speed", dirs: "0;180" }, geometry: { type: "Point", coordinates: [-122.5, 47.1] } },
    { type: "Feature", properties: { id: "n2", kind: "red_light" }, geometry: { type: "Point", coordinates: [-122.3, 47.6] } },
    { type: "Feature", properties: { id: "n3", kind: "alpr" }, geometry: { type: "Point", coordinates: [-122.2, 47.6] } },
    { type: "Feature", properties: { id: "n4", kind: "speed" }, geometry: { type: "Point", coordinates: ["x", 47.6] } },
    { type: "Feature", properties: { id: "", kind: "speed" }, geometry: { type: "Point", coordinates: [-122.2, 47.6] } },
  ],
};

test("callableFromGeoJson keeps speed and red-light cameras with the fetch date", () => {
  const s = callableFromGeoJson(body);
  assert.ok(s);
  assert.equal(s.fetched, body.fetched);
  assert.deepEqual(s.cameras, [
    { id: "n1", kind: "speed", lat: 47.1, lon: -122.5, direction: "0;180" },
    { id: "n2", kind: "red_light", lat: 47.6, lon: -122.3 },
  ]);
});

test("callableFromGeoJson rejects bodies without features or a fetch date", () => {
  assert.equal(callableFromGeoJson(null), null);
  assert.equal(callableFromGeoJson({ features: [] }), null);
  assert.equal(callableFromGeoJson({ features: [], fetched: "soon" }), null);
  assert.equal(callableFromGeoJson({ fetched: body.fetched }), null);
  // aircraft-shaped JSON is not a camera list
  assert.equal(callableFromGeoJson({ aircraft: [], fetched_at: body.fetched }), null);
});

test("serializeStored and parseStored round-trip", () => {
  const s = callableFromGeoJson(body)!;
  const back = parseStored(serializeStored(s));
  assert.deepEqual(back, s);
});

test("parseStored returns null for missing, damaged or foreign values", () => {
  assert.equal(parseStored(null), null);
  assert.equal(parseStored(""), null);
  assert.equal(parseStored("{"), null);
  assert.equal(parseStored("[]"), null);
  assert.equal(parseStored(JSON.stringify({ fetched: body.fetched })), null);
  assert.equal(parseStored(JSON.stringify({ fetched: "x", cameras: [] })), null);
  // one bad row spoils the copy: fall back to the network, never a half list
  assert.equal(
    parseStored(JSON.stringify({ fetched: body.fetched, cameras: [["n1", "speed", 47, -122], ["n9", "alpr", 47, -122]] })),
    null,
  );
  assert.equal(
    parseStored(JSON.stringify({ fetched: body.fetched, cameras: [["n1", "speed", 147, -122]] })),
    null,
  );
});

test("shouldReplace only when the dataset date changes", () => {
  const a: StoredCameras = { fetched: "2026-12-05T22:26:15.130Z", cameras: [] };
  const b: StoredCameras = { fetched: "2026-12-12T22:00:00.000Z", cameras: [] };
  assert.equal(shouldReplace(null, a), true);
  assert.equal(shouldReplace(a, { ...a }), false);
  assert.equal(shouldReplace(a, b), true);
  // an older dataset (stale CDN copy) never rolls the phone back
  assert.equal(shouldReplace(b, a), false);
});

test("callableFromGeoJson refuses an empty list or the epoch fallback date", () => {
  assert.equal(callableFromGeoJson({ ...body, features: [] }), null);
  assert.equal(callableFromGeoJson({ ...body, features: [body.features[2]] }), null);
  assert.equal(callableFromGeoJson({ ...body, fetched: new Date(0).toISOString() }), null);
});

test("cameraListLine names the count and the Pacific map date", () => {
  const s = callableFromGeoJson(body)!;
  assert.equal(cameraListLine(s, false), "Camera map of 2026-12-05: 2 speed and red-light, kept on this phone for dead zones.");
  assert.equal(cameraListLine(s, true), "No signal. Calling out from the camera map of 2026-12-05 on this phone.");
  // 03:00 UTC on the 6th is still the 5th in Seattle
  const late: StoredCameras = { fetched: "2026-12-06T03:00:00.000Z", cameras: [s.cameras[0]!] };
  assert.equal(cameraListLine(late, false), "Camera map of 2026-12-05: 1 speed and red-light, kept on this phone for dead zones.");
});
