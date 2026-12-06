// Run: npx tsx --test lib/weather-core.test.ts
//
// Pins the B03 weather line: METAR parsing (wind, gusts, visibility,
// ceilings, present weather), the station pick and the line format.

import { test } from "node:test";
import assert from "node:assert";
import { parseMetar, pickStation, weatherLine, WEATHER_MAX_AGE_MS } from "./weather-core";

const REF = Date.UTC(2026, 11, 6, 5, 30);

test("parses a low IFR SPECI: fog, half a mile, 300 ft overcast", () => {
  const m = parseMetar("SPECI KOLM 060511Z AUTO 05003KT 1/2SM FG OVC003 04/04 A3028 RMK AO2 T00440044 $", REF)!;
  assert.equal(m.station, "KOLM");
  assert.equal(m.obsMs, Date.UTC(2026, 11, 6, 5, 11));
  assert.equal(m.ceilingFt, 300);
  assert.equal(m.ceilingCover, "OVC");
  assert.equal(m.visSm, 0.5);
  assert.deepEqual(m.wx, ["FG"]);
  assert.equal(m.windKt, 3);
  assert.equal(weatherLine(m), "KOLM 300 OVC · 1/2SM FG · WIND 3");
});

test("gusts, lowest broken layer is the ceiling, scattered below it ignored", () => {
  const m = parseMetar("METAR KBFI 061753Z 20018G26KT 10SM -RA SCT008 BKN012 OVC025 09/07 A2981", REF)!;
  assert.equal(m.ceilingFt, 1200);
  assert.equal(m.gustKt, 26);
  assert.equal(weatherLine(m), "KBFI 1,200 BKN · -RA · WIND 18G26");
});

test("clear and calm reads CLR and WIND CALM", () => {
  const m = parseMetar("METAR KBFI 060453Z 00000KT 10SM CLR 06/05 A3029 RMK AO2", REF)!;
  assert.equal(weatherLine(m), "KBFI CLR · WIND CALM");
});

test("no ceiling: the lowest scattered layer shows", () => {
  const m = parseMetar("METAR KPAE 060453Z 16008KT 10SM FEW035 SCT060 06/04 A3028", REF)!;
  assert.equal(weatherLine(m), "KPAE 3,500 FEW · WIND 8");
});

test("mixed-number and below-minimum visibility, vertical visibility as ceiling", () => {
  const a = parseMetar("METAR KTIW 060507Z VRB04KT 1 1/2SM BR BKN009 06/06 A3027", REF)!;
  assert.equal(a.visSm, 1.5);
  assert.equal(weatherLine(a), "KTIW 900 BKN · 1 1/2SM BR · WIND 4");
  const b = parseMetar("METAR KOLM 060507Z 00000KT M1/4SM FG VV001 04/04 A3027", REF)!;
  assert.equal(b.ceilingCover, "VV");
  assert.equal(weatherLine(b), "KOLM 100 VV · <1/4SM FG · WIND CALM");
});

test("remarks are not read, junk lines are rejected", () => {
  const m = parseMetar("METAR KBFI 060453Z 00000KT 10SM CLR 06/05 A3029 RMK AO2 OVC001 FG", REF)!;
  assert.equal(m.ceilingFt, null);
  assert.deepEqual(m.wx, []);
  assert.equal(parseMetar("", REF), null);
  assert.equal(parseMetar("No data", REF), null);
});

test("a day ahead of the reference belongs to last month", () => {
  const m = parseMetar("METAR KBFI 302353Z 00000KT 10SM CLR 06/05 A3029", Date.UTC(2026, 11, 1, 0, 10))!;
  assert.equal(m.obsMs, Date.UTC(2026, 10, 30, 23, 53));
});

test("pickStation: lowest ceiling wins, stale reports drop, ties by station order", () => {
  const raw = [
    "METAR KBFI 060453Z 00000KT 10SM CLR 06/05 A3029",
    "SPECI KOLM 060511Z AUTO 05003KT 1/2SM FG OVC003 04/04 A3028",
    "SPECI KTIW 060507Z AUTO 00000KT 1SM BR OVC002 06/06 A3027",
    "METAR KPAE 060453Z AUTO 10006KT 10SM CLR 06/04 A3028",
  ].map((l) => parseMetar(l, REF)!);
  assert.equal(pickStation(raw, REF)!.station, "KTIW");
  const clear = [raw[0]!, raw[3]!];
  assert.equal(pickStation(clear, REF)!.station, "KPAE"); // stronger wind
  assert.equal(pickStation(raw, REF + WEATHER_MAX_AGE_MS + 3_600_000), null);
});

test("a layer with no height (VV///) is a ceiling on the ground, never CLR", () => {
  const m = parseMetar("METAR KOLM 060507Z AUTO 00000KT 1/2SM FG VV/// 04/04 A3027", REF)!;
  assert.equal(m.ceilingFt, 0);
  assert.equal(weatherLine(m), "KOLM VV /// · 1/2SM FG · WIND CALM");
  const clear = parseMetar("METAR KPAE 060453Z 10006KT 10SM CLR 06/04 A3028", REF)!;
  assert.equal(pickStation([clear, m], REF)!.station, "KOLM");
});

test("pickStation: only the newest report per station counts; a high deck ranks as none", () => {
  const old = parseMetar("METAR KBFI 060353Z 00000KT 2SM BR OVC004 06/05 A3029", REF)!;
  const fresh = parseMetar("METAR KBFI 060453Z 00000KT 10SM CLR 06/05 A3029", REF)!;
  const high = parseMetar("METAR KPAE 060453Z 00000KT 1/4SM FG BKN250 06/04 A3028", REF)!;
  const fog = parseMetar("METAR KTIW 060453Z 00000KT 1/2SM FG 06/06 A3027", REF)!;
  assert.equal(pickStation([old, fresh], REF)!.visSm, 10);
  assert.equal(pickStation([high, fog], REF)!.station, "KPAE");
});

// B65: flight category, decode, and the pass station kept out of the pick.
import { decodeMetar, flightCategory, newestFor } from "./weather-core";

test("flight category follows the FAA thresholds", () => {
  assert.equal(flightCategory({ ceilingFt: null, visSm: 10 }), "VFR");
  assert.equal(flightCategory({ ceilingFt: 3000, visSm: 10 }), "MVFR");
  assert.equal(flightCategory({ ceilingFt: 5000, visSm: 4 }), "MVFR");
  assert.equal(flightCategory({ ceilingFt: 800, visSm: 10 }), "IFR");
  assert.equal(flightCategory({ ceilingFt: 300, visSm: 10 }), "LIFR");
  assert.equal(flightCategory({ ceilingFt: null, visSm: 0.5 }), "LIFR");
});

test("decode reads as plain English with the category", () => {
  const m = parseMetar("SPECI KOLM 060511Z AUTO 05003KT 1/2SM FG OVC003 04/04 A3028", REF)!;
  assert.equal(decodeMetar(m), "Olympia: overcast at 300 ft, visibility 1/2 mile, fog, wind 3 kt. Low IFR: very low cloud or fog, patrol flights unlikely to see the road.");
  const g = parseMetar("METAR KBFI 060453Z 18018G26KT 10SM -RA BKN012 OVC025 08/06 A2990", REF)!;
  assert.match(decodeMetar(g), /^Boeing Field: broken cloud at 1,200 ft, visibility 10 miles, light rain, wind 18 kt gusting 26\. Marginal VFR/);
});

test("KSMP never wins the home pick but newestFor finds it", () => {
  const smp = parseMetar("METAR KSMP 060456Z 00000KT 1/4SM SN VV002 M02/M02 A3001", REF)!;
  const olm = parseMetar("METAR KOLM 060454Z 00000KT 10SM CLR 04/01 A3028", REF)!;
  assert.equal(pickStation([smp, olm], REF)?.station, "KOLM");
  assert.equal(newestFor([smp, olm], "KSMP", REF)?.station, "KSMP");
});
