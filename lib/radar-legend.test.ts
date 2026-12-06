import { test } from "node:test";
import assert from "node:assert/strict";
import { coverageCellLine, coverageGeoJson, radarLegend } from "./radar-legend";
import { PALETTES } from "./radar-palettes";
import { AIRCRAFT_COLORS } from "./brand/aircraft-glyphs";

test("legend follows the palette's route colour and heat gradient", () => {
  for (const p of Object.values(PALETTES)) {
    const l = radarLegend(p);
    const routes = l.find((e) => e.id === "routes")!;
    assert.deepEqual(routes.swatch, { kind: "line", color: p.route.color });
    const heat = l.find((e) => e.id === "heat")!;
    assert.equal(heat.swatch.kind, "gradient");
  }
});

test("only the alert glyph carries alert orange", () => {
  const l = radarLegend(PALETTES.ember);
  const orange = l.filter((e) => JSON.stringify(e.swatch).includes(AIRCRAFT_COLORS.ALERT_STROKE));
  assert.deepEqual(orange.map((e) => e.id), ["alert"]);
});

test("legend copy passes the voice rules", () => {
  const text = radarLegend(PALETTES.ember).map((e) => `${e.label} ${e.detail}`).join(" ");
  assert.doesNotMatch(text, /police|cop\b|law enforcement|surveillance|snitch|evade|!/i);
  assert.equal(new Set(radarLegend(PALETTES.ember).map((e) => e.id)).size, 11);
});

test("coverageGeoJson keeps good cells and drops junk", () => {
  const fc = coverageGeoJson([
    { id: "a", lat: 47.1, lon: -122.3, count: 3, tails: ["N1", "N2"] },
    { id: "b", lat: NaN, lon: -122.3, count: 3, tails: [] },
    { id: "c", lat: 47, lon: -122, count: 0, tails: [] },
  ]);
  assert.equal(fc.features.length, 1);
  assert.deepEqual(fc.features[0]!.geometry.coordinates, [-122.3, 47.1]);
  assert.deepEqual(fc.features[0]!.properties, { id: "a", count: 3, tails: 2 });
});

test("coverageCellLine reads naturally", () => {
  assert.equal(coverageCellLine(1, 1, 30), "Contact lost here once in 30 days (1 aircraft). Quiet here can mean unseen.");
  assert.equal(coverageCellLine(4, 2, 30), "Contact lost here 4 times in 30 days (2 aircraft). Quiet here can mean unseen.");
});
