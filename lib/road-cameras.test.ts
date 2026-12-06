import { test } from "node:test";
import assert from "node:assert/strict";
import { camerasNearRoad, stretchCameraLine } from "./road-cameras";
import type { Corridor } from "./corridor";
import type { Camera } from "./cameras";

const ROAD: Corridor = {
  id: "test",
  name: "SR-1",
  path: [
    [47.0, -122.0],
    [47.2, -122.0],
  ],
  places: [
    { name: "South", lat: 47.0, lon: -122.0 },
    { name: "North", lat: 47.2, lon: -122.0 },
  ],
};

const cam = (id: string, kind: Camera["kind"], lat: number, lon: number): Camera => ({ id, kind, lat, lon });

test("counts cameras inside the buffer and groups enforcement by stretch in road order", () => {
  const r = camerasNearRoad(
    [
      cam("n1", "speed", 47.19, -122.001),
      cam("n2", "red_light", 47.01, -122.002),
      cam("n3", "speed", 47.011, -121.999),
      cam("n4", "alpr", 47.1, -122.0),
      cam("n5", "speed", 47.1, -121.9), // ~4 nm east: out
    ],
    ROAD,
  );
  assert.deepEqual(r.counts, { alpr: 1, speed: 2, red_light: 1 });
  assert.equal(r.total, 4);
  assert.deepEqual(
    r.enforcement.map((s) => [s.place, stretchCameraLine(s.counts)]),
    [
      ["South", "1 speed, 1 red-light"],
      ["North", "1 speed"],
    ],
  );
});

test("empty road", () => {
  const r = camerasNearRoad([], ROAD);
  assert.equal(r.total, 0);
  assert.deepEqual(r.enforcement, []);
});
