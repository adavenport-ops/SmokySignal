import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  baseFromDepartures,
  buildDossierFile,
  dossierSentence,
  dossierView,
  firstClause,
  isoDate,
  titleCase,
  validateDossier,
  type DossierFile,
  type DossierListRow,
} from "./dossier";
import { DOSSIERS } from "./dossier-index";
import { FLEET } from "./seed";
import { planePageJsonLd } from "./seo/jsonld";
import { fleetHex } from "./seed";
import type { Logbook } from "./logbook";

const LIST = JSON.parse(
  readFileSync(join(__dirname, "..", "data", "wa-gov-aircraft.json"), "utf8"),
) as DossierListRow[];
const row = (tail: string) => LIST.find((r) => r.tail === tail)!;
const entry = (tail: string) => FLEET.find((e) => e.tail === tail)!;

test("dates: FAA YYYYMMDD and list MM/DD/YYYY both become ISO", () => {
  assert.equal(isoDate("20190314"), "2019-03-14");
  assert.equal(isoDate("09/30/2029"), "2029-09-30");
  assert.equal(isoDate("2029-09-30"), "2029-09-30");
  assert.equal(isoDate(""), null);
  assert.equal(isoDate("soon"), null);
});

test("titleCase keeps model numbers and acronyms", () => {
  assert.equal(titleCase("CESSNA 206H"), "Cessna 206H");
  assert.equal(titleCase("KING COUNTY SHERIFF'S OFFICE"), "King County Sheriff's Office");
  assert.equal(titleCase("USDA FOREST SERVICE FEPP"), "USDA Forest Service FEPP");
  assert.equal(titleCase("DEPT OF FISH AND WILDLIFE"), "Dept of Fish and Wildlife");
});

test("firstClause trims to the first sentence and drops asides", () => {
  assert.equal(firstClause("Statewide from Olympia. Documented corridors: I-5."), "Statewide from Olympia");
  assert.equal(firstClause("Bellingham-based with rotations (RadioReference note)."), "Bellingham-based with rotations");
  assert.equal(firstClause(""), null);
  assert.equal(firstClause("x".repeat(200)), null);
});

test("N2446X builds 3 to 5 sourced facts, FAA first, registration date when the FAA file is on hand", () => {
  const f = buildDossierFile({
    entry: entry("N2446X"),
    row: row("N2446X"),
    dates: { certIssue: "20221104", lastAction: "20240117", expiration: "20280131" },
    prev: null,
    today: "2026-12-05",
  });
  assert.deepEqual(validateDossier(f), []);
  assert.ok(f.facts.length >= 3 && f.facts.length <= 5);
  assert.match(f.facts[0]!.text, /Washington State Patrol of Olympia, WA/);
  assert.match(f.facts[1]!.text, /2000 Cessna 206H, serial 20608097/);
  assert.match(f.facts[2]!.text, /issued 4 November 2022 and runs to 31 January 2028/);
  assert.equal(f.faa.cert_issued, "2022-11-04");
  assert.ok(f.facts.every((x) => x.source.startsWith("https://")));
});

test("owner names the brand voice never prints are not printed", () => {
  for (const tail of ["N17386", "N2163J"]) {
    const f = buildDossierFile({ entry: entry(tail), row: row(tail), dates: null, prev: null, today: "2026-12-05" });
    const text = f.facts.map((x) => x.text).join(" ");
    assert.doesNotMatch(text, /police/i, tail);
    assert.match(f.facts[0]!.text, /registered to the agency in/, tail);
  }
});

test("hand facts and review survive a rebuild that changes nothing; a changed script fact clears review", () => {
  const base = { entry: entry("N305DK"), row: row("N305DK"), dates: null, today: "2026-12-05" };
  const first = buildDossierFile({ ...base, prev: null });
  const hand = { text: "WSP flies it on Target Zero Aerial Patrol.", source: "https://wsp.wa.gov/?p=74948", by: "hand" as const };
  const reviewed: DossierFile = { ...first, facts: [...first.facts, hand], reviewed: true };
  const again = buildDossierFile({ ...base, prev: reviewed });
  assert.equal(again.reviewed, true);
  assert.ok(again.facts.some((x) => x.by === "hand"));
  const changed = buildDossierFile({ ...base, row: { ...row("N305DK"), year_mfr: 1998 }, prev: reviewed });
  assert.equal(changed.reviewed, false);
});

test("validate refuses crew mentions and sourceless facts", () => {
  const f = DOSSIERS.N305DK!;
  const crew = { ...f, facts: [...f.facts.slice(0, 2), { text: "The pilot is named here.", source: "https://x.test", by: "hand" as const }] };
  assert.ok(validateDossier(crew).some((p) => /crew/.test(p)));
  const nosrc = { ...f, facts: [{ ...f.facts[0]!, source: "" }, f.facts[1]!] };
  assert.ok(validateDossier(nosrc).some((p) => /https/.test(p)));
});

test("every committed dossier passes and matches a registry tail", () => {
  const tails = new Set(FLEET.map((e) => e.tail));
  assert.ok(Object.keys(DOSSIERS).length >= 50);
  for (const [tail, f] of Object.entries(DOSSIERS)) {
    assert.ok(tails.has(tail), `${tail} not in FLEET`);
    assert.deepEqual(validateDossier(f), [], tail);
  }
});

test("base from takeoffs needs 3 known departures and a majority", () => {
  assert.equal(baseFromDepartures([{ id: "KOLM", count: 2 }], 2), null);
  assert.equal(baseFromDepartures([{ id: "KOLM", count: 2 }, { id: "KRNT", count: 2 }], 5), null);
  const b = baseFromDepartures([{ id: "KRNT", count: 1 }, { id: "KOLM", count: 7 }], 9);
  assert.equal(b?.id, "KOLM");
  assert.equal(b?.count, 7);
  assert.equal(b?.of, 9);
  assert.match(b!.name, /Olympia/);
});

const LB: Logbook = {
  tail: "N2446X",
  since: "2026-10-14",
  months: [
    { month: "2026-09", sorties: 3, airborne_s: 10_800 },
    { month: "2026-10", sorties: 9, airborne_s: 30_600 },
    { month: "2026-11", sorties: 14, airborne_s: 46_800 },
    { month: "2026-12", sorties: 2, airborne_s: 5_400 },
  ],
  totals: { sorties: 28, airborne_s: 93_600 },
  avg_sortie_s: 3343,
  longest: null,
  hour_minutes: Array(24).fill(0),
  peak_hours: { start: 14, end: 17, minutes: 900 },
  departures: [{ id: "KOLM", count: 20 }, { id: "KTIW", count: 3 }],
  departures_known: 23,
  station: {
    orbit_s: 40_000,
    flights_with_detail: 20,
    corridors: [
      { road: "I-5", s: 20_000, place: "Fife" },
      { road: "SR 167", s: 9_000, place: "Kent" },
      { road: "I-90", s: 30, place: null },
    ],
  },
  recent: [],
};

test("view folds file, entry and logbook: newest month first, roads and hours, base from takeoffs", () => {
  const v = dossierView(entry("N2446X"), DOSSIERS.N2446X!, LB);
  assert.equal(v.agency, "Washington State Patrol");
  assert.equal(v.year, 2000);
  assert.deepEqual(v.months.map((m) => m.month), ["2026-12", "2026-11", "2026-10"]);
  assert.equal(v.months[1]!.hours, 13);
  assert.equal(v.usualHours, "14:00 to 17:00");
  assert.deepEqual(v.usualRoads, ["I-5 near Fife", "SR 167 near Kent"]);
  assert.equal(v.baseFromTracks?.id, "KOLM");
  assert.match(dossierSentence(v), /^N2446X is a 2000 .* flown by the Washington State Patrol, most often taking off from .*Olympia/);
});

test("a unit name the brand voice never prints is left off the card", () => {
  const v = dossierView(entry("N2163J"), DOSSIERS.N2163J!, null);
  assert.equal(v.unit, null);
  assert.equal(dossierView(entry("N2446X"), DOSSIERS.N2446X!, null).unit, "WSP Aviation Section");
});

test("view without a file or logbook still names agency and base on file, no facts", () => {
  const v = dossierView(entry("N2446X"), null, null);
  assert.equal(v.facts.length, 0);
  assert.equal(v.baseFromTracks, null);
  assert.ok(v.baseOnFile);
  assert.deepEqual(v.months, []);
});

test("plane JSON-LD carries the dossier sentence and fact citations", () => {
  const e = entry("N2446X");
  const v = dossierView(e, DOSSIERS.N2446X!, LB);
  const o = JSON.parse(JSON.stringify(planePageJsonLd(e, fleetHex(e), v)));
  assert.ok(Array.isArray(o.citation) && o.citation.length >= 2);
  assert.ok(o.citation.every((u: string) => u.startsWith("https://")));
  assert.match(o.about[0].description, /flown by the Washington State Patrol/);
  assert.equal(o.about[0].additionalProperty[0].value, 2000);
});
