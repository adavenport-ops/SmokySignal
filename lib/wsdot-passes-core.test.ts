import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMsDate, parsePass, passLine, riderPasses, type RawPass } from "./wsdot-passes-core";

const snoq: RawPass = {
  DateUpdated: "/Date(1765000000000-0800)/",
  ElevationInFeet: 3022,
  MountainPassId: 11,
  MountainPassName: "Snoqualmie Pass I-90",
  RestrictionOne: { RestrictionText: "Traction tires advised.", TravelDirection: "Eastbound" },
  RestrictionTwo: { RestrictionText: "No restrictions", TravelDirection: "Westbound" },
  RoadCondition: "Compact snow and ice",
  TemperatureInFahrenheit: 28,
  WeatherCondition: "Light snow",
};

test("ms date", () => {
  assert.equal(parseMsDate("/Date(1765000000000-0800)/"), 1765000000000);
  assert.equal(parseMsDate(null), null);
});

test("restricted pass keeps only real restrictions", () => {
  const p = parsePass(snoq)!;
  assert.equal(p.status, "restricted");
  assert.deepEqual(p.restrictions, ["Eastbound: Traction tires advised."]);
  assert.equal(p.road, "I-90");
  assert.equal(passLine(p), "Snoqualmie Pass I-90: restricted. Eastbound: Traction tires advised.");
});

test("closed wins, open when nothing applies", () => {
  const closed = parsePass({ MountainPassId: 2, MountainPassName: "Chinook Pass SR 410", RestrictionOne: { RestrictionText: "Pass closed for the season.", TravelDirection: "Both directions" } })!;
  assert.equal(closed.status, "closed");
  const open = parsePass({ MountainPassId: 3, MountainPassName: "Stevens Pass US 2", RestrictionOne: { RestrictionText: "No restrictions" } })!;
  assert.equal(open.status, "open");
  assert.equal(passLine(open), "Stevens Pass US 2: open");
  const bare = parsePass({ MountainPassId: 4, MountainPassName: "White Pass" })!;
  assert.equal(passLine(bare), "White Pass US 12: open");
});

test("rider list: mapped passes only, I-90 first", () => {
  const list = riderPasses([
    { MountainPassId: 3, MountainPassName: "Stevens Pass US 2" },
    { MountainPassId: 9, MountainPassName: "Loup Loup Pass" },
    snoq,
    { MountainPassName: "bad" },
  ]);
  assert.deepEqual(list.map((p) => p.id), [11, 3]);
});
