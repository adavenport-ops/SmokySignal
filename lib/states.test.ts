import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_STATE,
  HOME_STATE_COOKIE,
  STATES,
  STATE_CODES,
  inBounds,
  isStateCode,
  parseHomeState,
  populatedStates,
} from "./states";
import { REGION } from "./feeds/region";
import { WA_STATE_BBOX } from "./regions";

test("Washington is the default and the only populated state", () => {
  assert.equal(DEFAULT_STATE, "WA");
  assert.deepEqual(populatedStates().map((s) => s.code), ["WA"]);
  for (const c of STATE_CODES) assert.equal(STATES[c].populated, c === "WA", c);
  assert.equal(HOME_STATE_COOKIE, "ss_home_state");
});

test("the Washington feed circle matches the live region defaults", () => {
  const f = STATES.WA.feeds;
  assert.ok(f);
  assert.equal(f.circle.lat, REGION.lat);
  assert.equal(f.circle.lon, REGION.lon);
  assert.equal(f.circle.nm, REGION.nm);
  assert.deepEqual(f.sources, ["fi", "lol", "apl"]);
});

test("the Washington bounds are the radar's state bbox, one definition", () => {
  assert.deepEqual(STATES.WA.bounds, WA_STATE_BBOX);
});

test("every row has sane geometry, a centre inside its bounds, and feeds only when populated", () => {
  for (const c of STATE_CODES) {
    const s = STATES[c];
    assert.equal(s.code, c);
    assert.ok(s.bounds.latMin < s.bounds.latMax && s.bounds.lonMin < s.bounds.lonMax, c);
    assert.ok(inBounds(s.bounds, s.center.lat, s.center.lon), `${c} centre`);
    assert.equal(s.feeds !== null, s.populated, `${c} feeds`);
    if (s.feeds) assert.ok(s.feeds.circle.nm > 0 && s.feeds.circle.nm <= 250, c);
    assert.doesNotMatch(s.name, /!|police|drone/i);
  }
});

test("cookie parsing: unknown, unpopulated and junk values read as Washington", () => {
  assert.equal(parseHomeState("WA"), "WA");
  assert.equal(parseHomeState("wa"), "WA");
  assert.equal(parseHomeState(" WA "), "WA");
  assert.equal(parseHomeState("CO"), "WA");
  assert.equal(parseHomeState("ZZ"), "WA");
  assert.equal(parseHomeState("toString"), "WA");
  assert.equal(parseHomeState("__proto__"), "WA");
  assert.equal(parseHomeState(""), "WA");
  assert.equal(parseHomeState(null), "WA");
  assert.equal(parseHomeState(undefined), "WA");
  assert.ok(isStateCode("OH") && !isStateCode("hasOwnProperty") && !isStateCode(5));
});

test("inBounds", () => {
  assert.ok(inBounds(STATES.WA.bounds, 47.6, -122.3));
  assert.ok(!inBounds(STATES.WA.bounds, 45.0, -122.3));
});
