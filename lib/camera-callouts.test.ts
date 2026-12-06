import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CAMERA_REARM_MI,
  INITIAL_CAMERA_STATE,
  angleBetween,
  facingPhrase,
  camerasInRange,
  headingFrom,
  planCameraCallout,
  shortDistance,
} from "./camera-callouts";
import type { Camera } from "./cameras";

// 0.005 deg lat is about 0.35 mi.
const RIDER = { lat: 47.2, lon: -122.5 };
const speed: Camera = { id: "n1", kind: "speed", lat: 47.205, lon: -122.5 }; // north, ~0.35 mi
const red: Camera = { id: "n2", kind: "red_light", lat: 47.2, lon: -122.495 }; // east
const alpr: Camera = { id: "n3", kind: "alpr", lat: 47.2005, lon: -122.5 };
const far: Camera = { id: "n4", kind: "speed", lat: 47.3, lon: -122.5 };

test("only speed and red-light cameras inside half a mile are in range", () => {
  const r = camerasInRange([far, alpr, red, speed], RIDER);
  // red is about 0.23 mi east, speed about 0.35 mi north.
  assert.deepEqual(r.map((x) => x.camera.id), ["n2", "n1"]);
  assert.ok(!r.some((x) => x.camera.kind === "alpr"));
  assert.ok(!r.some((x) => x.camera.id === "n4"));
});

test("headings: none for GPS noise, bearing for real movement", () => {
  assert.equal(headingFrom(null, RIDER), null);
  assert.equal(headingFrom(RIDER, { lat: 47.20001, lon: -122.5 }), null);
  const h = headingFrom(RIDER, { lat: 47.21, lon: -122.5 });
  assert.ok(h !== null && (h < 1 || h > 359));
  assert.equal(angleBetween(350, 10), 20);
  assert.equal(angleBetween(0, 180), 180);
});

test("without a heading the line names a direction; with one it says ahead", () => {
  const a = planCameraCallout(INITIAL_CAMERA_STATE, [speed], RIDER, null, true);
  assert.equal(a.say, "Speed camera, a quarter mile north.");
  const b = planCameraCallout(INITIAL_CAMERA_STATE, [speed], RIDER, 0, true);
  assert.equal(b.say, "Speed camera, a quarter mile ahead.");
});

test("a camera behind the rider is not called out", () => {
  const p = planCameraCallout(INITIAL_CAMERA_STATE, [speed], RIDER, 180, true);
  assert.equal(p.say, null);
});

test("red-light wording, and the nearest unsaid camera goes first", () => {
  const p = planCameraCallout(INITIAL_CAMERA_STATE, [speed, red], RIDER, null, true);
  assert.match(p.say ?? "", /^(Red-light|Speed) camera, /);
  const second = planCameraCallout(p.state, [speed, red], RIDER, null, true);
  assert.ok(second.say);
  assert.notEqual(second.say, p.say);
  const third = planCameraCallout(second.state, [speed, red], RIDER, null, true);
  assert.equal(third.say, null);
});

test("shared gap: nothing is said or marked said while canSpeak is false", () => {
  const p = planCameraCallout(INITIAL_CAMERA_STATE, [speed], RIDER, null, false);
  assert.equal(p.say, null);
  assert.deepEqual(p.state.said, []);
  assert.ok(planCameraCallout(p.state, [speed], RIDER, null, true).say);
});

test("re-arms after the rider is well past, and not before", () => {
  const said = planCameraCallout(INITIAL_CAMERA_STATE, [speed], RIDER, null, true).state;
  const near = planCameraCallout(said, [speed], { lat: 47.206, lon: -122.5 }, null, true);
  assert.equal(near.say, null);
  assert.deepEqual(near.state.said, ["n1"]);
  const farAway = { lat: 47.205 - (CAMERA_REARM_MI + 0.3) / 69, lon: -122.5 };
  const left = planCameraCallout(said, [speed], farAway, null, true);
  assert.deepEqual(left.state.said, []);
  assert.ok(planCameraCallout(left.state, [speed], RIDER, null, true).say);
});

test("no rider fix, no line; spoken lines hold no banned words", () => {
  assert.equal(planCameraCallout(INITIAL_CAMERA_STATE, [speed], null, null, true).say, null);
  for (const mi of [0.1, 0.3, 0.45]) assert.doesNotMatch(shortDistance(mi), /police|!|evade/i);
  const line = planCameraCallout(INITIAL_CAMERA_STATE, [red], RIDER, null, true).say ?? "";
  assert.doesNotMatch(line, /police|cop|trap|evade|!/i);
});

test("facing phrase from the mapped direction", () => {
  // Rider due south of the camera: bearing rider -> camera is 0.
  assert.equal(facingPhrase("180", 0), ", facing you");
  assert.equal(facingPhrase("S", 0), ", facing you");
  assert.equal(facingPhrase("0", 0), ", facing away");
  assert.equal(facingPhrase("90", 0), "");
  assert.equal(facingPhrase("0;180", 0), ", facing you");
  assert.equal(facingPhrase(undefined, 0), "");
  assert.equal(facingPhrase("forward", 0), "");
});

test("callout adds facing when the camera has a direction", () => {
  const cam: Camera = { id: "n9", kind: "speed", lat: 47.003, lon: -122, direction: "180" };
  const plan = planCameraCallout({ said: [] }, [cam], { lat: 47, lon: -122 }, 0, true);
  assert.equal(plan.say, "Speed camera, a quarter mile ahead, facing you.");
});
