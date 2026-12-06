import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BACK_READ_LINE,
  LOST_READ_GRACE_MS,
  LOST_READ_LINE,
  RIDE_START_SPEECH,
  RIDE_UNLOCKED_NOTE,
  ignoreStaleRead,
  rideCallout,
  voiceAfterRide,
} from "./ride-mode-core";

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
  assert.deepEqual(rideCallout(up(1), stale), { text: "Feed's quiet. Not calling it clear.", earcon: "unknown" });
  assert.equal(rideCallout(down, down), null);
  assert.equal(rideCallout(stale, stale), null);
});

test("dead zone: clear going stale says the sky is unknown (B57)", () => {
  assert.deepEqual(rideCallout(down, stale), { text: "No fresh read. Sky unknown.", earcon: "unknown" });
  assert.equal(rideCallout(down, stale, true)?.text, LOST_READ_LINE);
});

test("coming back says nothing up only after the lost line was spoken", () => {
  assert.equal(rideCallout(stale, down), null);
  assert.deepEqual(rideCallout(stale, down, true), { text: "Fresh read. Nothing up.", earcon: "clear" });
  assert.equal(rideCallout(stale, down, true)?.text, BACK_READ_LINE);
  // A bird up on return still leads with the bird, lost line or not.
  assert.equal(rideCallout(stale, up(1), true)?.text, "Smokey's up. One bird in the air.");
});

test("a stale read right after the screen comes back is ignored", () => {
  assert.equal(ignoreStaleRead("stale", 0), true);
  assert.equal(ignoreStaleRead("stale", LOST_READ_GRACE_MS - 1), true);
  assert.equal(ignoreStaleRead("stale", LOST_READ_GRACE_MS), false);
  assert.equal(ignoreStaleRead("down", 0), false);
  assert.equal(ignoreStaleRead("up", 0), false);
});

test("copy: no exclamation marks, says the phone must stay unlocked", () => {
  for (const s of [RIDE_START_SPEECH, RIDE_UNLOCKED_NOTE, LOST_READ_LINE, BACK_READ_LINE]) assert.doesNotMatch(s, /!/);
  assert.match(RIDE_UNLOCKED_NOTE, /unlocked/);
  assert.match(RIDE_START_SPEECH, /unlocked/);
});

test("voice setting restored after the ride", () => {
  assert.equal(voiceAfterRide("1"), true);
  assert.equal(voiceAfterRide("0"), false);
  assert.equal(voiceAfterRide(null), false);
});
