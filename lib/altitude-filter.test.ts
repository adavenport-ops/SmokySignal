import { test } from "node:test";
import assert from "node:assert/strict";
import { CEILING_FT, peakAltitudeFt, plausibleAltitudeMask } from "./altitude-filter";

const series = (alts: Array<number | null>, stepS = 20) => alts.map((alt, i) => ({ alt, ts: 1_000 + i * stepS }));

test("clean climb and descent keeps every fix", () => {
  const pts = series([500, 1200, 1900, 2500, 3000, 3000, 2400, 1500]);
  assert.ok(plausibleAltitudeMask(pts).every(Boolean));
  assert.equal(peakAltitudeFt(pts), 3000);
});

test("N7561N 2026-11-19: frozen 17,650 and 43,600 runs are dropped", () => {
  const alts: Array<number | null> = [
    1525, 1750, 1850, 2225, 2250, 2525, 2600, 2650, 2650, 2900, 3000, 3025, 3150, 3250, 3400, 3450, 3425, null, 3375,
    ...Array(20).fill(null), 2400, ...Array(13).fill(17650), 7203, 2714, 1713, 1713,
    ...Array(60).fill(null), 22025, 22025, ...Array(9).fill(43600), null,
  ];
  const pts = series(alts, 19);
  assert.equal(peakAltitudeFt(pts), 3450);
  const mask = plausibleAltitudeMask(pts);
  pts.forEach((p, i) => {
    if (p.alt === 17650 || p.alt === 43600 || p.alt === 22025) assert.equal(mask[i], false, `alt ${p.alt} kept`);
  });
});

test("a single spike between good fixes is dropped", () => {
  assert.equal(peakAltitudeFt(series([2000, 2100, 74900, 2150, 2200])), 2200);
});

test("ceiling and junk never count", () => {
  assert.equal(peakAltitudeFt(series([CEILING_FT + 1])), 0);
  assert.equal(peakAltitudeFt(series([null, -5, Number.NaN])), 0);
  assert.equal(peakAltitudeFt([]), 0);
});

test("a bad first fix does not poison the session", () => {
  assert.equal(peakAltitudeFt(series([30000, 1000, 1200, 1500, 1800, 2000])), 2000);
});

test("a long dropout does not excuse a big jump", () => {
  const near = [
    { alt: 1000, ts: 0 },
    { alt: 1100, ts: 20 },
    { alt: 5500, ts: 1800 },
    { alt: 5600, ts: 1820 },
  ];
  assert.equal(peakAltitudeFt(near), 5600);
  const jump = [
    { alt: 1000, ts: 0 },
    { alt: 1100, ts: 20 },
    { alt: 1050, ts: 40 },
    { alt: 22000, ts: 3600 },
  ];
  assert.equal(peakAltitudeFt(jump), 1100);
});
