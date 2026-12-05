import { test } from "node:test";
import assert from "node:assert/strict";
import { RIDE_START_SPEECH, RIDE_UNLOCKED_NOTE, rideCallout, voiceAfterRide } from "./ride-mode-core";

const up = (count: number) => ({ kind: "up" as const, count });
const down = { kind: "down" as const, count: 0 };
const stale = { kind: "stale" as const, count: 0 };

test("first read says nothing", () => {
  assert.equal(rideCallout(null, up(1)), null);
  assert.equal(rideCallout(null, down), null);
});

test("going up, more birds, coming down", () => {
  assert.deepEqual(rideCallout(down, up(1)), { text: "Smokey's up. One bird in the air.", earcon: "up" });
  assert.deepEqual(rideCallout(stale, up(2)), { text: "Smokey's up. Two birds in the air.", earcon: "up" });
  assert.deepEqual(rideCallout(up(1), up(2)), { text: "Two birds up now.", earcon: "up" });
  assert.equal(rideCallout(up(2), up(1)), null);
  assert.equal(rideCallout(up(1), up(1)), null);
  assert.deepEqual(rideCallout(up(1), down), { text: "All clear. Nothing up.", earcon: "clear" });
  assert.deepEqual(rideCallout(up(12), up(13))?.text, "13 birds up now.");
});

test("a quiet feed is never called clear", () => {
  assert.deepEqual(rideCallout(up(1), stale), { text: "Feed's quiet. Not calling it clear.", earcon: "near" });
  assert.equal(rideCallout(stale, down), null);
  assert.equal(rideCallout(down, stale), null);
  assert.equal(rideCallout(down, down), null);
});

test("copy: no exclamation marks, says the phone must stay unlocked", () => {
  for (const s of [RIDE_START_SPEECH, RIDE_UNLOCKED_NOTE]) assert.doesNotMatch(s, /!/);
  assert.match(RIDE_UNLOCKED_NOTE, /unlocked/);
  assert.match(RIDE_START_SPEECH, /unlocked/);
});

test("voice setting restored after the ride", () => {
  assert.equal(voiceAfterRide("1"), true);
  assert.equal(voiceAfterRide("0"), false);
  assert.equal(voiceAfterRide(null), false);
});
