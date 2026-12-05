import { test } from "node:test";
import assert from "node:assert/strict";
import { AGENCY } from "./agencies";
import { DRONES, NO_DRONE_RECORD, droneLine, droneProgram, validateDrones, type DroneFile } from "./drone-programs";

test("the committed file passes: every yes is sourced, every code is an agency", () => {
  assert.deepEqual(validateDrones(DRONES), []);
  assert.equal(DRONES.attribution.license, "CC BY 4.0");
  for (const a of DRONES.agencies) assert.ok(AGENCY[a.code], a.code);
});

test("agencies without a record say so, with no source and no claim", () => {
  const p = droneProgram("CBP");
  assert.equal(p.program, "no_record");
  assert.equal(p.dfr, "no_record");
  assert.equal(p.text, NO_DRONE_RECORD);
  assert.deepEqual(p.sources, []);
  assert.equal(droneLine(p), null);
});

test("first-responder flights show on the program line", () => {
  assert.equal(droneLine(droneProgram("Snohomish SO")), "Drone program, with first-responder flights");
  assert.equal(droneLine(droneProgram("WSP")), "Drone program");
});

test("validate catches unsourced yes, stray codes, live-position wording and banned words", () => {
  const bad: DroneFile = {
    ...DRONES,
    agencies: [
      { code: "WSP", program: "yes", since: null, dfr: "no_record", text: "Has drones.", atlas: null, sources: [] },
      { code: "NOPE", program: "no_record", since: null, dfr: "yes", text: "Tracking them live.", atlas: "X1", sources: [] },
      { code: "KCSO", program: "yes", since: null, dfr: "no_record", text: "A police drone unit.", atlas: null, sources: [{ url: "http://x", label: "", date: "" }] },
    ],
  };
  const p = validateDrones(bad).join("\n");
  assert.match(p, /WSP: program yes without a source/);
  assert.match(p, /NOPE: not an agency code/);
  assert.match(p, /NOPE: first-responder flights without a program/);
  assert.match(p, /NOPE: text implies live positions/);
  assert.match(p, /NOPE: bad Atlas id/);
  assert.match(p, /KCSO: banned word/);
  assert.match(p, /KCSO: source is not https/);
  assert.match(p, /KCSO: source without a label/);
});
