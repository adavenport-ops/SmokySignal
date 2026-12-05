import { test } from "node:test";
import assert from "node:assert/strict";
import { isUas, uasContacts, uasHeadline, uasLine } from "./uas";
import { applyMockState } from "./mock-state";
import type { NormalizedAc, Snapshot } from "./types";

const row = (o: Partial<NormalizedAc>): NormalizedAc => ({ hex: "abc123", src: "fi", ...o });

test("only emitter category B6 counts", () => {
  assert.equal(isUas({ category: "B6" }), true);
  assert.equal(isUas({ category: " b6 " }), true);
  for (const c of ["A1", "A7", "B4", "C2", "", undefined]) assert.equal(isUas({ category: c }), false, String(c));
});

test("uasContacts picks B6 rows, dedupes by hex, positioned first, capped", () => {
  const raw = [
    row({ hex: "A1", category: "A3", lat: 47, lon: -122 }),
    row({ hex: "B2", category: "B6", r: "N1UAS", alt_baro: "ground" }),
    row({ hex: "C3", category: "B6", flight: "RAPTR1  ", lat: 47.6, lon: -122.3, alt_baro: 12500, gs: 140.4 }),
    row({ hex: "c3", category: "B6", lat: 1, lon: 1 }),
  ];
  const out = uasContacts(raw);
  assert.deepEqual(out.map((c) => c.hex), ["c3", "b2"]);
  assert.ok(out[0] && out[1]);
  assert.equal(out[0]?.flight, "RAPTR1");
  assert.equal(out[0]?.altitude_ft, 12500);
  assert.equal(out[1]?.on_ground, true);
  assert.equal(uasContacts(Array.from({ length: 20 }, (_, i) => row({ hex: `h${i}`, category: "B6" })), 3).length, 3);
});

test("rider lines say what the broadcast says, nothing about who flies it", () => {
  assert.equal(uasLine({ hex: "c3", flight: "RAPTR1", lat: 47.6, lon: -122.3, altitude_ft: 12500, ground_speed_kt: 140.4 }), "RAPTR1 · 12,500 ft · 140 kt");
  assert.equal(uasLine({ hex: "b2", r: "N1UAS", on_ground: true, ground_speed_kt: 3 }), "N1UAS · on the ground · no position");
  assert.equal(uasLine({ hex: "ae1fa1" }), "AE1FA1 · no position");
  for (const l of [uasLine({ hex: "x" }), uasHeadline([{ hex: "x" }]) ?? ""]) {
    assert.doesNotMatch(l, /police|sheriff|patrol|!/i);
  }
});

test("headline counts airborne drones, null when none", () => {
  assert.equal(uasHeadline([]), null);
  assert.equal(uasHeadline([{ hex: "a" }]), "A drone is up on ADS-B");
  assert.equal(uasHeadline([{ hex: "a" }, { hex: "b" }, { hex: "c", on_ground: true }]), "2 drones up on ADS-B");
  assert.equal(uasHeadline([{ hex: "c", on_ground: true }]), "A drone is on ADS-B, on the ground");
});

test("?mock=uas adds two contacts and leaves the fleet alone", () => {
  const snap: Snapshot = { fetched_at: 1, source: "adsbfi", aircraft: [], live_seen_count: 0 };
  const m = applyMockState(snap, "uas");
  assert.equal(m.uas?.length, 2);
  assert.deepEqual(m.aircraft, []);
});
