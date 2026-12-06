import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STATE_PAGES,
  STATE_SLUGS,
  stateAgencies,
  stateFleet,
  stateMetaDescription,
  stateOfEntry,
  statePage,
  stateTitle,
} from "./state-page";
import { FLEET as SEED_FLEET } from "./seed";
import { DESCRIPTION_LIMIT, TITLE_BUDGET } from "./seo/meta-fit";

const BANNED = /\b(police|cops?|law enforcement|surveillance state|snitch|evade|outrun the bird)\b/i;

test("only WA, OR and ID", () => {
  assert.deepEqual(STATE_SLUGS.sort(), ["id", "or", "wa"]);
  assert.equal(statePage("WA")?.code, "WA");
  assert.equal(statePage("co"), null);
});

test("every yes has a source, copy passes the voice gate, meta fits", () => {
  for (const p of Object.values(STATE_PAGES)) {
    if (p.status === "yes") assert.ok(p.sources.length > 0, p.slug);
    for (const s of p.sources) assert.match(s.url, /^https:\/\//);
    for (const text of [p.answer, p.coverage, ...p.detail, stateTitle(p), stateMetaDescription(p)]) {
      assert.doesNotMatch(text, BANNED, text);
      assert.doesNotMatch(text, /!/, text);
    }
    assert.ok(stateTitle(p).length <= TITLE_BUDGET, stateTitle(p));
    assert.ok(stateMetaDescription(p).length <= DESCRIPTION_LIMIT, stateMetaDescription(p));
    assert.equal(stateAgencies(p).length, p.agencies.length, `${p.slug} agency codes all have pages`);
  }
});

test("bases map to states", () => {
  assert.equal(stateOfEntry({ base: "Salem, OR" }), "OR");
  assert.equal(stateOfEntry({ base: "Hayden, ID" }), "ID");
  assert.equal(stateOfEntry({ base: "KOLM Olympia" }), "WA");
});

test("fleets split by state; WA lists only its Smokey-class aircraft", () => {
  const wa = stateFleet(STATE_PAGES.wa, SEED_FLEET);
  const or = stateFleet(STATE_PAGES.or, SEED_FLEET);
  const id = stateFleet(STATE_PAGES.id, SEED_FLEET);
  assert.ok(wa.length > 0 && or.length > 0 && id.length > 0);
  assert.ok(wa.every((f) => f.scope !== "mutual_aid"));
  assert.ok(!wa.some((f) => f.operator === "CBP" || f.operator === "WA DNR"));
  assert.ok(or.every((f) => /, OR\b/.test(f.base)));
});
