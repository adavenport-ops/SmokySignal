import { test } from "node:test";
import assert from "node:assert/strict";
import { AGENCY, agencyCodeBySlug, agencyPath } from "./agencies";
import { agencyDescription, agencySlugs, agencySummary, fleetKinds, modelList } from "./agency-page";
import type { DailyRollup, RollupSession } from "./rollup-core";
import { FLEET } from "./seed";
import { agencyPageJsonLd } from "./seo/jsonld";
import { buildSitemap } from "./seo/sitemap-core";

const NOW = Date.UTC(2026, 11, 5, 2, 0); // 2026-12-04 18:00 PT
const H = 3_600_000;

function session(start: number, hours: number, extra: Partial<RollupSession> = {}): RollupSession {
  return { start_ts: start, end_ts: start + hours * H, duration_s: hours * 3600, max_alt_ft: 3000, ...extra };
}

function doc(date: string, tails: { tail: string; sessions: RollupSession[] }[]): DailyRollup {
  return {
    v: 3 as DailyRollup["v"],
    date,
    built_at: NOW,
    registry_size: 60,
    sample_count: 100,
    tails: tails.map((t) => ({
      tail: t.tail,
      nickname: null,
      operator: "WSP",
      role: "police" as DailyRollup["tails"][number]["role"],
      flights: t.sessions.length,
      airborne_s: t.sessions.reduce((a, s) => a + s.duration_s, 0),
      max_alt_ft: 3000,
      first_takeoff_ts: null,
      last_takeoff_ts: null,
      sessions: t.sessions,
    })),
    totals: { flights: 0, airborne_s: 0, max_alt_ft: 0, tails_flown: 0 },
    pt_hour_minutes: Array(24).fill(0),
  };
}

const t1 = Date.UTC(2026, 11, 3, 22, 0); // 14:00 PT
const t2 = Date.UTC(2026, 10, 20, 23, 0);
const t3 = Date.UTC(2026, 10, 10, 18, 0);
const DOCS = [
  doc("20261110", [{ tail: "N305RC", sessions: [session(t3, 1, { dep: "KOLM" })] }]),
  doc("20261120", [
    { tail: "N2446X", sessions: [session(t2, 2, { dep: "KOLM", orbit_s: 3000, corridors: [{ label: "I-5 · Fife", s: 2400 }] })] },
  ]),
  doc("20261203", [
    {
      tail: "N2446X",
      sessions: [session(t1, 3, { dep: "KTIW", orbit_s: 5000, corridors: [{ label: "I-5 · Fife", s: 3000 }, { label: "SR 167 · Kent", s: 1200 }] })],
    },
    // Another agency's tail in the same doc must not count.
    { tail: "N790RJ", sessions: [session(t1, 1, { dep: "KRNT" })] },
  ]),
];

test("every agency has a unique slug that round-trips", () => {
  const slugs = Object.values(AGENCY).map((a) => a.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const [code, a] of Object.entries(AGENCY)) {
    assert.match(a.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(agencyCodeBySlug(a.slug), code);
    assert.equal(agencyPath(code), `/agency/${a.slug}`);
  }
  assert.equal(agencyCodeBySlug("nope"), null);
  assert.equal(agencyPath("nope"), null);
  for (const op of new Set(FLEET.map((f) => f.operator))) assert.ok(AGENCY[op], `${op} has no AGENCY entry`);
});

test("a speed 'yes' always carries a source, and agency copy keeps the brand voice", () => {
  for (const a of Object.values(AGENCY)) {
    if (a.speed?.status === "yes") assert.match(a.speed.source ?? "", /^https:\/\//);
    for (const text of [a.speed?.text ?? "", a.area]) {
      assert.doesNotMatch(text, /\b(?:police|cops?|law enforcement|drones?)\b|!/i, text);
    }
  }
});

test("WSP summary: active first, months, fields, roads, hours; other agencies' tails ignored", () => {
  const s = agencySummary({ code: "WSP", fleet: FLEET, docs: DOCS, nowMs: NOW })!;
  assert.equal(s.slug, "washington-state-patrol");
  assert.equal(s.speed.status, "yes");
  assert.equal(s.fleet.length, FLEET.filter((f) => f.operator === "WSP").length);
  assert.deepEqual(s.fleet.slice(0, 2).map((a) => a.tail), ["N2446X", "N305RC"]);
  assert.equal(s.fleet[0]!.flights_30d, 2);
  assert.equal(s.fleet[1]!.flights_30d, 1);
  assert.equal(s.fleet[2]!.last_flew_ts, null);
  assert.equal(s.months.length, 12);
  assert.equal(s.months[11]!.month, "2026-12");
  assert.deepEqual(s.months[11], { month: "2026-12", flights: 1, hours: 3 });
  assert.deepEqual(s.months[10], { month: "2026-11", flights: 2, hours: 3 });
  assert.deepEqual(s.totals, { flights: 3, hours: 6, active_30d: 2 });
  assert.deepEqual(s.fields.map((f) => [f.id, f.count]), [["KOLM", 2], ["KTIW", 1]]);
  assert.deepEqual(s.roads.map((r) => r.road), ["I-5", "SR 167"]);
  assert.equal(s.roads[0]!.place, "Fife");
  assert.ok(s.peak_hours);
  assert.match(agencyDescription(s), /Flies aerial speed enforcement/);
});

test("an agency with no tracks gets an honest empty summary and no speed claim", () => {
  const s = agencySummary({ code: "KCSO", fleet: FLEET, docs: [], nowMs: NOW })!;
  assert.equal(s.totals.flights, 0);
  assert.equal(s.speed.status, "no_record");
  assert.equal(s.speed.source, undefined);
  assert.deepEqual(s.fields, []);
  assert.equal(agencySummary({ code: "NOPE", fleet: FLEET, docs: [], nowMs: NOW }), null);
});

test("JSON-LD: a GovernmentOrganization owning its aircraft, with the speed source cited", () => {
  const s = agencySummary({ code: "WSP", fleet: FLEET, docs: DOCS, nowMs: NOW })!;
  const o = JSON.parse(JSON.stringify(agencyPageJsonLd({ ...s, speedSource: s.speed.source })));
  assert.equal(o.about["@type"], "GovernmentOrganization");
  assert.equal(o.about.name, "Washington State Patrol");
  assert.ok(o.about.owns.some((x: { "@id": string }) => x["@id"].endsWith("/plane/N2446X#aircraft")));
  assert.deepEqual(o.citation, [s.speed.source]);
});

test("sitemap lists agency pages", () => {
  const slugs = agencySlugs().map((a) => a.slug);
  const map = buildSitemap({
    now: new Date(NOW),
    builtAt: new Date(NOW),
    tails: [],
    corridorIds: [],
    agencySlugs: slugs,
    wrapYears: [],
    blog: [],
    sessions: [],
  });
  assert.ok(map.some((u) => u.url.endsWith("/agency/washington-state-patrol")));
});

test("fleetKinds and modelList: the words people search, most common model first", () => {
  assert.equal(fleetKinds([]), "");
  assert.equal(fleetKinds(["Cessna 182T Skylane"]), "a fixed-wing plane");
  assert.equal(fleetKinds(["Bell 407GXi", "Bell UH-1H Iroquois"]), "all helicopters");
  assert.equal(fleetKinds(["Cessna 182T Skylane", "Bell 206B", "Bell 206B"]), "1 fixed-wing, 2 helicopters");
  assert.equal(modelList(["A"]), "A");
  assert.equal(modelList(["B", "A", "A"]), "A and B");
  assert.equal(modelList(["D", "C", "B", "A", "A"]), "A, B, C and 1 more");
  assert.equal(modelList(["Cessna 182T Skylane", "Cessna 182T Skylane (Textron, 2015)"]), "Cessna 182T Skylane");
});

test("agency lede names the kind and the models", () => {
  const s = agencySummary({ code: "KCSO", fleet: FLEET, docs: [], nowMs: NOW })!;
  const d = agencyDescription(s);
  assert.match(d, /^King County Sheriff's Office: \d+ aircraft we track \(all helicopters: Bell /);
  assert.ok(!/!/.test(d));
});
