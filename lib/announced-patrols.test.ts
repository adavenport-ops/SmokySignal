// Run: npx tsx --test lib/announced-patrols.test.ts
//
// Announced emphasis patrols (B60): the shipped file must validate, and
// the 7-day window must drop expired entries and keep live ones.

import { test } from "node:test";
import assert from "node:assert";
import raw from "../data/announced-patrols.json";
import {
  agencyPatrols,
  patrolWhen,
  patrolWhere,
  upcomingPatrols,
  validateAnnouncedPatrols,
  type AnnouncedPatrol,
} from "./announced-patrols";

const base: AnnouncedPatrol = {
  id: "x",
  agency: "WSP",
  title: "Speed emphasis",
  start: "2026-12-12",
  end: "2027-01-01",
  roads: ["I-90"],
  counties: [],
  aircraft: true,
  source: "https://wsp.wa.gov/x",
  published: "2026-12-10",
};

test("shipped data file validates", () => {
  assert.deepStrictEqual(validateAnnouncedPatrols(raw), []);
});

test("validator catches the usual mistakes", () => {
  const bad = {
    patrols: [
      { ...base, id: "a", end: "2026-12-01" },
      { ...base, id: "a" },
      { ...base, id: "b", source: "http://insecure" },
      { ...base, id: "c", roads: [], counties: [] },
      { ...base, id: "d", aircraft: "yes" },
      { ...base, id: "e", published: "2026-12-20" },
    ],
  };
  const errs = validateAnnouncedPatrols(bad).join("\n");
  for (const want of ["end before start", "duplicate id", "source must be https", "needs a road or a county", "aircraft must be", "published after start"]) {
    assert.match(errs, new RegExp(want));
  }
  assert.deepStrictEqual(validateAnnouncedPatrols({}), ["patrols must be an array"]);
});

test("window keeps live and soon entries, drops expired and far ones", () => {
  const list = [
    { ...base, id: "past", start: "2026-12-01", end: "2026-12-05" },
    { ...base, id: "live", start: "2026-12-05", end: "2026-12-07" },
    { ...base, id: "edge", start: "2026-12-12", end: "2026-12-12" },
    { ...base, id: "far", start: "2026-12-13", end: "2026-12-13" },
  ];
  assert.deepStrictEqual(upcomingPatrols("2026-12-06", list).map((p) => p.id), ["live", "edge"]);
});

test("wording", () => {
  assert.strictEqual(patrolWhen({ ...base, start: "2026-12-15", end: "2026-12-15" }, "2026-12-06"), "Tue, Dec 15");
  assert.strictEqual(patrolWhen(base, "2026-12-06"), "Sat, Dec 12 to Fri, Jan 1");
  assert.strictEqual(patrolWhen(base, "2026-12-20"), "Now to Fri, Jan 1");
  assert.strictEqual(patrolWhere({ ...base, roads: ["I-5 mileposts 100 to 111"], counties: ["Thurston"] }), "I-5 mileposts 100 to 111 · Thurston County");
  assert.strictEqual(patrolWhere({ ...base, roads: [], counties: ["Spokane", "Whitman"] }), "Spokane, Whitman counties");
});

test("agency list: this agency only, last year and ahead, latest first", () => {
  const list = [
    { ...base, id: "old", start: "2025-11-01", end: "2025-11-30" },
    { ...base, id: "spring", start: "2026-04-06", end: "2026-04-13" },
    { ...base, id: "ahead", start: "2026-12-15", end: "2026-12-15" },
    { ...base, id: "other", agency: "Pierce SO", start: "2026-12-12", end: "2026-12-12" },
  ];
  assert.deepStrictEqual(agencyPatrols("WSP", "2026-12-06", list).map((p) => p.id), ["ahead", "spring"]);
  assert.deepStrictEqual(agencyPatrols("Pierce SO", "2026-12-06", list).map((p) => p.id), ["other"]);
});
