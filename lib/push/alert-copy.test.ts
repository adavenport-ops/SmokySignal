// Run: npx tsx --test lib/push/alert-copy.test.ts
//
// Pins the lock-screen takeoff copy (B24): who and how far in the title,
// where and how high in the body, one tag per tail with renotify.

import { test } from "node:test";
import assert from "node:assert";
import {
  alertBase,
  alertForRider,
  alertWho,
  altitudeText,
  distanceBand,
  MAX_TITLE_CHARS,
  nearestZone,
  zoneName,
  type AlertCopyInput,
} from "./alert-copy";
import { earconForPushTitle } from "../earcon-core";

// Over I-5 at Fife.
const FIFE = { lat: 47.2393, lon: -122.3571 };

const WSP: AlertCopyInput = {
  tail: "N2446X",
  nickname: "Smokey 4",
  role: "police",
  policeUnit: "wsp",
  ...FIFE,
  alt_ft: 2_640,
};

test("alertWho: Smokey nicknames lead; other police names get Smokey in front", () => {
  assert.equal(alertWho("Smokey 4", "N2446X", "police"), "Smokey 4 up");
  assert.equal(alertWho("Guardian One", "N790KC", "police"), "Smokey up · Guardian One");
  assert.equal(alertWho(null, "n305dk", "police"), "Smokey up · N305DK");
});

test("alertWho: other missions name themselves first, never as Smokey", () => {
  assert.equal(alertWho("Airlift 3", "N951AL", "medevac"), "Medevac up · Airlift 3");
  assert.equal(alertWho(null, "N1FED", "federal_le"), "Federal up · N1FED");
  assert.equal(alertWho(null, "N9UNK", "unknown"), "Unconfirmed up · N9UNK");
  assert.equal(alertWho("Rescue 3", "N3R", "sar"), "Rescue up · Rescue 3");
});

test("altitudeText: nearest hundred, null when unknown or on the ground", () => {
  assert.equal(altitudeText(2_640), "2,600 ft");
  assert.equal(altitudeText(40), "100 ft");
  assert.equal(altitudeText(0), null);
  assert.equal(altitudeText(null), null);
});

test("alertBase: body names the corridor and altitude for police", () => {
  const b = alertBase(WSP);
  assert.equal(b.title, "Smokey 4 up");
  assert.equal(b.body, "I-5 near Fife. 2,600 ft.");
  assert.equal(b.tag, "smokey-N2446X");
  assert.equal(b.mission, "police");
});

test("alertBase: non-police body says it is not Smokey first", () => {
  const b = alertBase({ ...WSP, nickname: "Airlift 3", tail: "N951AL", role: "medevac" });
  assert.equal(b.title, "Medevac up · Airlift 3");
  assert.equal(b.body, "Medical run, not Smokey. I-5 near Fife. 2,600 ft.");
});

test("alertBase: legacy role values normalize; no fix and no altitude still reads", () => {
  const b = alertBase({ ...WSP, role: "smokey", lat: null, lon: null, alt_ft: null });
  assert.equal(b.mission, "police");
  assert.equal(b.body, "Airborne.");
});

test("distanceBand: under 1, whole miles to 10, then nearest 5", () => {
  assert.equal(distanceBand(0.5), "under 1 mi");
  assert.equal(distanceBand(5.2), "6 mi"); // 5.98 mi
  assert.equal(distanceBand(8.6), "10 mi"); // 9.9 mi rounds to 10
  assert.equal(distanceBand(10), "10 mi"); // 11.5 mi
  assert.equal(distanceBand(20), "25 mi"); // 23.0 mi
});

test("zoneName: rider label trimmed and clipped; empty falls back", () => {
  assert.equal(zoneName("  Home  "), "Home");
  assert.equal(zoneName(""), "your zone");
  assert.equal(zoneName(undefined), "your zone");
  assert.equal(zoneName("Line\none"), "Line one");
  assert.equal(zoneName("Mount Rainier National Park gate"), "Mount Rainier Natio…");
});

test("nearestZone: closest centre wins; needs a fix and a zone", () => {
  const zones = [
    { lat: 47.6, lon: -122.33, radiusNm: 5, label: "Work" },
    { lat: 47.25, lon: -122.36, radiusNm: 5, label: "Home" },
  ];
  assert.equal(nearestZone(FIFE.lat, FIFE.lon, zones)?.zone.label, "Home");
  assert.equal(nearestZone(null, FIFE.lon, zones), null);
  assert.equal(nearestZone(FIFE.lat, FIFE.lon, []), null);
  assert.equal(nearestZone(FIFE.lat, FIFE.lon, undefined), null);
});

test("alertForRider: distance only for riders with saved zones; tag and renotify fixed", () => {
  const base = alertBase(WSP);
  const plain = alertForRider(base, WSP);
  assert.deepStrictEqual(plain, {
    title: "Smokey 4 up",
    body: "I-5 near Fife. 2,600 ft.",
    tag: "smokey-N2446X",
    renotify: true,
    data: { url: "/plane/N2446X", tail: "N2446X", role: "police" },
  });
  // Home 0.1° north of the fix: 6 nm = 6.9 mi.
  const zoned = alertForRider(base, WSP, [
    { lat: FIFE.lat + 0.1, lon: FIFE.lon, radiusNm: 10, label: "Home" },
  ]);
  assert.equal(zoned.title, "Smokey 4 up · 7 mi from Home");
  assert.equal(zoned.tag, plain.tag);
  const unnamed = alertForRider(base, WSP, [{ ...FIFE, radiusNm: 3, label: "" }]);
  assert.equal(unnamed.title, "Smokey 4 up · under 1 mi from your zone");
});

test("alertForRider: long names and labels clip, the distance always survives", () => {
  const base = alertBase({ ...WSP, nickname: "Thurston County Air Unit Two Reserve", role: "unknown" });
  const p = alertForRider(base, WSP, [
    { lat: FIFE.lat + 1, lon: FIFE.lon, radiusNm: 10, label: "My long zone label here and more" },
  ]);
  assert.ok(p.title.length <= MAX_TITLE_CHARS, p.title);
  assert.match(p.title, / mi from /);
  assert.equal(p.title, "Unconfirmed up · Thurston County Air Uni… · 70 mi from My l…");
});

test("alertWho: only police read as Smokey, whatever the nickname says", () => {
  assert.equal(alertWho("Smokey 4", "N1FED", "federal_le"), "Federal up · N1FED");
  assert.equal(alertWho("Old Smokey", "N2MED", "medevac"), "Medevac up · N2MED");
  for (const m of ["federal_le", "sar", "wildfire", "medevac", "survey", "transport", "unknown"] as const) {
    assert.doesNotMatch(alertWho("Smokey 9", "N9", m), /smokey/i);
  }
});

test("clip: never splits a surrogate pair", () => {
  const who = alertWho("Air 1 \u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}\u{1F681}", "N1", "police");
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(who), "no lone high surrogate");
});

test("copy rules: no exclamation marks, no emoji, earcon still reads as up", () => {
  const missions = ["police", "federal_le", "sar", "wildfire", "medevac", "survey", "transport", "unknown"];
  for (const role of missions) {
    const base = alertBase({ ...WSP, role });
    const p = alertForRider(base, WSP, [{ ...FIFE, radiusNm: 3, label: "Home" }]);
    for (const s of [p.title, p.body]) {
      assert.ok(!s.includes("!"), s);
      assert.ok(!/\p{Extended_Pictographic}/u.test(s), s);
    }
    assert.equal(earconForPushTitle(p.title), "up", p.title);
  }
});
