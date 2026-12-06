import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ESTIMATED_TAG,
  MAX_RING_NM,
  MIN_RING_NM,
  positionUncertainty,
  uncertaintyFeatures,
  uncertaintyWhy,
} from "./position-uncertainty";
import { planProximityTiers } from "./proximity-tiers";

test("clean ADS-B fix has no ring", () => {
  assert.equal(positionUncertainty(undefined), null);
  assert.equal(positionUncertainty({}), null);
  assert.equal(positionUncertainty({ rc: 186, sp: 1.2, nic: 8, nacp: 9 }, 120), null);
});

test("MLAT without a radius draws a nautical mile", () => {
  const u = positionUncertainty({ ml: 1 }, 100);
  assert.deepEqual(u, { nm: 1, reasons: ["mlat"] });
});

test("MLAT with a radius uses the radius, floored", () => {
  const u = positionUncertainty({ ml: 1, rc: 100 });
  assert.equal(u?.nm, MIN_RING_NM);
  assert.deepEqual(u?.reasons, ["mlat"]);
});

test("a wide containment radius alone counts", () => {
  const u = positionUncertainty({ rc: 1852 });
  assert.equal(u?.nm, 1);
  assert.deepEqual(u?.reasons, ["radius"]);
  assert.equal(positionUncertainty({ rc: 499 }), null);
});

test("a stale fix grows with ground speed and age", () => {
  const u = positionUncertainty({ sp: 30 }, 120);
  // 120 kt for 30 s = 1 nm
  assert.equal(u?.nm, 1);
  assert.deepEqual(u?.reasons, ["stale"]);
  assert.equal(positionUncertainty({ sp: 19.9 }, 120), null);
  // No speed: still flagged, smallest ring.
  assert.equal(positionUncertainty({ sp: 25 })?.nm, MIN_RING_NM);
});

test("reasons combine and the largest radius wins, capped", () => {
  const u = positionUncertainty({ ml: 1, rc: 3000, sp: 30 }, 150);
  assert.deepEqual(u?.reasons, ["mlat", "radius", "stale"]);
  assert.ok(Math.abs((u?.nm ?? 0) - 3000 / 1852) < 1e-9);
  assert.equal(positionUncertainty({ sp: 600 }, 200)?.nm, MAX_RING_NM);
});

test("why line names each reason", () => {
  const u = positionUncertainty({ ml: 1, sp: 30 }, 120)!;
  assert.match(uncertaintyWhy(u), /ground receivers.*old.*1\.0 nm/);
  assert.equal(ESTIMATED_TAG, "est.");
});

test("features only for uncertain aircraft with a position", () => {
  const fc = uncertaintyFeatures([
    { tail: "N1", lat: 47, lon: -122, obs: { ml: 1 } },
    { tail: "N2", lat: 47, lon: -122, obs: { rc: 50 } },
    { tail: "N3", obs: { ml: 1 } },
  ]);
  assert.equal(fc.features.length, 1);
  const f = fc.features[0]!;
  assert.equal(f.properties?.tail, "N1");
  const g = f.geometry as GeoJSON.LineString;
  const north = g.coordinates[0]!;
  assert.equal(g.coordinates.length, 49);
  assert.deepEqual(north, g.coordinates[48]);
  // North point is about 1 nm (1/60 deg) above the centre.
  assert.ok(Math.abs(north[1]! - 47 - 1 / 60) < 1e-4);
});

test("uncertain fix widens proximity re-arm slack", () => {
  const nowMs = 1_000_000;
  const state = { N1: { tier: "ahead" as const, lastInsideMs: nowMs - 1000 } };
  // 5 nm ring, re-arm at 6.25 nm. 6.5 nm out ends a clean pass...
  const clean = planProximityTiers({
    candidates: [{ tail: "N1", distanceNm: 6.5 }],
    aheadNm: 5,
    closeNm: 2,
    state,
    nowMs,
  });
  assert.equal(clean.state.N1, undefined);
  // ...but holds it when the fix could be 1 nm off.
  const loose = planProximityTiers({
    candidates: [{ tail: "N1", distanceNm: 6.5, uncertaintyNm: 1 }],
    aheadNm: 5,
    closeNm: 2,
    state,
    nowMs,
  });
  assert.equal(loose.state.N1?.tier, "ahead");
  assert.equal(loose.fire.length, 0);
});
