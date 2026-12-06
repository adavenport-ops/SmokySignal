import { test } from "node:test";
import assert from "node:assert/strict";
import { BRIEF_MAX_CHARS, circlingSentence, corridorById, formatBrief, formatRoadSpeech, restrictSnapshotToCorridor, spokenVisibility, spokenWeather } from "./brief";
import type { BeaconStatus } from "./beacon";
import type { Metar } from "./weather-core";
import type { Snapshot } from "./types";

const b = (state: BeaconStatus["state"], count: number): BeaconStatus => ({ state, count, fetched_at: 1, age_s: 1 });

test("corridorById is case-insensitive and rejects unknown ids", () => {
  assert.equal(corridorById("I-5")?.name, "I-5");
  assert.equal(corridorById("nope"), null);
  assert.equal(corridorById(null), null);
});

test("restrictSnapshotToCorridor keeps birds near the road only", () => {
  const road = corridorById("i-5")!;
  const [lat, lon] = road.path[Math.floor(road.path.length / 2)]!;
  const snap = { aircraft: [
    { tail: "A", airborne: true, lat, lon },
    { tail: "B", airborne: true, lat: lat + 1, lon: lon + 2 },
    { tail: "C", airborne: false },
  ] } as unknown as Snapshot;
  const r = restrictSnapshotToCorridor(snap, road);
  assert.deepEqual(r.aircraft.map((a) => a.airborne), [true, false, false]);
});

test("formatRoadSpeech", () => {
  assert.equal(formatRoadSpeech(b("down", 0), b("down", 0), "I-5"), "All clear on I-5.");
  assert.equal(formatRoadSpeech(b("down", 0), b("up", 1), "I-5"), "All clear on I-5. One more up elsewhere.");
  assert.equal(formatRoadSpeech(b("up", 1), b("up", 3), "SR-410"), "Smokey's up near SR-410. One bird within five miles. Two more up elsewhere.");
  assert.equal(formatRoadSpeech(b("down", 0), b("stale", 2), "I-5"), "No fresh read. Status unknown.");
});

test("spokenWeather reads plainly", () => {
  const m: Metar = { station: "KBFI", obsMs: 0, ceilingFt: 1200, ceilingCover: "OVC", lowestLayer: null, visSm: 3, visText: "3", wx: ["BR"], windKt: 18, gustKt: 26 };
  assert.equal(spokenWeather(m), "Boeing Field: ceiling 1,200 overcast, visibility 3 miles, wind 18 gusting 26.");
  assert.equal(spokenWeather({ ...m, ceilingFt: null, ceilingCover: null, visSm: 10, windKt: 0, gustKt: null }), "Boeing Field: no ceiling, wind calm.");
});

test("circlingSentence picks the first Smokey", () => {
  assert.equal(circlingSentence([{ name: "Rescue", smokey: false, road: null, near: null }, { name: "Smokey 3", smokey: true, road: "I-5", near: "Fife" }]), "Smokey 3 circling over I-5 near Fife.");
  assert.equal(circlingSentence([]), null);
});

test("formatBrief drops later parts to stay short", () => {
  const status = "Smokey's up near I-5. One bird within five miles.";
  const w = "Boeing Field: ceiling 1,200 overcast, visibility 3 miles, wind 18 gusting 26.";
  const out = formatBrief(status, "Smokey 3 circling over I-5 near Fife.", w);
  assert.ok(out.length <= BRIEF_MAX_CHARS, out);
  assert.ok(out.startsWith(status));
  assert.equal(formatBrief("All clear. Nothing up.", null, "Olympia: no ceiling, wind calm."), "All clear. Nothing up. Olympia: no ceiling, wind calm.");
  assert.doesNotMatch(out, /police|cop\b|!/i);
});

test("visibility is spoken, not read as a date", () => {
  assert.strictEqual(spokenVisibility("1/4", 0.25), "a quarter mile");
  assert.strictEqual(spokenVisibility("<1/4", 0.2), "under a quarter mile");
  assert.strictEqual(spokenVisibility("1 1/2", 1.5), "1 and a half miles");
  assert.strictEqual(spokenVisibility("3", 3), "3 miles");
  assert.strictEqual(spokenVisibility("1", 1), "1 mile");
});
