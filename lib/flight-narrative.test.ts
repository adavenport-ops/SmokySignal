import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DESCRIPTION_LIMIT } from "./seo/meta-fit";
import { corridorPhrase, joinList, narrateFlight, type NarrativeInput } from "./flight-narrative";

// Five real flights, 2026-11-28..12-04 (see lib/fixtures/flight-narrative/README.md).
type Fixture = { tail: string; id: string; t0: number; pts: string };
const FIXTURES: Fixture[] = JSON.parse(
  readFileSync(join(__dirname, "fixtures", "flight-narrative", "flights.json"), "utf8"),
);

function points(f: Fixture): NarrativeInput["points"] {
  return f.pts.split(" ").map((s) => {
    const [lat, lon, alt, dt] = s.split(",");
    return { lat: Number(lat), lon: Number(lon), alt: alt === "" ? null : Number(alt) * 25, ts: f.t0 + Number(dt) };
  });
}

function fixture(tail: string): Fixture {
  const f = FIXTURES.find((x) => x.tail === tail);
  assert.ok(f, tail);
  return f;
}

const narrate = (tail: string, extra: Partial<NarrativeInput> = {}) =>
  narrateFlight({ tail, nickname: null, role: "police", points: points(fixture(tail)), ...extra });

test("Smokey 3 round trip from Olympia working I-5", () => {
  const n = narrate("N2446X", { nickname: "Smokey 3" })!;
  assert.equal(
    n.text,
    "Smokey 3 (N2446X), on file as Smokey, took off from Olympia Regional (KOLM) at 17:29 PT on Saturday 2026-11-28. " +
      "It flew 12 loops over I-5 near Tacoma and I-5 near Lakewood, 48m in all. " +
      "Along the way it passed Lacey, Tacoma and Parkland. " +
      "It landed at Olympia Regional (KOLM) at 19:02 PT, 1h 33m after it went up.",
  );
  assert.equal(
    n.description,
    "Smokey 3 (N2446X) flew 1h 33m on 2026-11-28 from Olympia Regional and back, 12 loops over I-5 near Tacoma and I-5 near Lakewood. Track from public ADS-B.",
  );
});

test("helicopter north to Shoreline, landing at another field", () => {
  const n = narrate("N422CT")!;
  assert.equal(
    n.text,
    "N422CT, on file as Smokey, took off from Renton Municipal (KRNT) at 12:17 PT on Tuesday 2026-12-01. " +
      "It flew 5 loops over I-5 near Shoreline and I-5 near Northgate, 21m in all. " +
      "Along the way it passed Northgate and Shoreline. " +
      "It landed at Crest Airpark (S36) at 13:29 PT, 1h 12m after it went up.",
  );
  assert.equal(n.facts.arr?.id, "S36");
});

test("loops away from mapped roads fall back to a place or region", () => {
  const n = narrate("N9446P")!;
  assert.match(n.text, /It flew 2 loops near South Hill, 4m in all\./);
  assert.match(n.text, /took off from Thun Field \(KPLU\) at 13:13 PT on Thursday 2026-12-03\./);
  const m = narrate("N67817")!;
  assert.match(m.text, /It flew 6 loops in Southwest WA, 16m in all\./);
  assert.match(m.text, /It landed at Olympia Regional \(KOLM\) at 14:17 PT, 1h 04m after it went up\./);
});

test("a session that starts already up is not a takeoff", () => {
  const n = narrate("N790RJ")!;
  assert.equal(
    n.text,
    "N790RJ, on file as Smokey, was first picked up near Kent at 15:24 PT on Thursday 2026-12-03. " +
      "It did not circle anywhere we could see. " +
      "It landed at Renton Municipal (KRNT) at 15:31 PT, 7m after the first fix.",
  );
  assert.equal(n.facts.dep, null);
});

test("every fixture: description fits, no purpose words, 24-hour PT times", () => {
  for (const f of FIXTURES) {
    const n = narrate(f.tail)!;
    assert.ok(n.description.length <= DESCRIPTION_LIMIT, `${f.tail} ${n.description.length}`);
    assert.doesNotMatch(n.text, /police|cop\b|enforc|ticket|speed trap|patrol|drone|!/i, f.tail);
    assert.doesNotMatch(n.text, /\b(AM|PM)\b/, f.tail);
    for (const t of n.text.match(/\d{1,2}:\d{2} PT/g) ?? []) assert.match(t, /^\d{2}:\d{2} PT$/);
  }
});

test("other missions say only their label", () => {
  const n = narrate("N790RJ", { role: "sar", nickname: "Guardian Two" })!;
  assert.match(n.text, /^Guardian Two \(N790RJ\), on file as Search & Rescue,/);
});

test("in progress: no landing, says still up", () => {
  const n = narrate("N2446X", { inProgress: true })!;
  assert.match(n.text, /Still up after 1h 33m\.$/);
  assert.equal(n.facts.arr, null);
  assert.match(n.description, /, still up,|, still up\./);
});

test("too few fixes gives null", () => {
  assert.equal(narrateFlight({ tail: "N1", nickname: null, role: "police", points: [] }), null);
  assert.equal(
    narrateFlight({ tail: "N1", nickname: null, role: "police", points: [{ lat: 47, lon: -122, alt: 1000, ts: 1 }] }),
    null,
  );
});

test("helpers", () => {
  assert.equal(joinList([]), "");
  assert.equal(joinList(["a"]), "a");
  assert.equal(joinList(["a", "b"]), "a and b");
  assert.equal(joinList(["a", "b", "c"]), "a, b and c");
  assert.equal(corridorPhrase("I-5 · Fife"), "I-5 near Fife");
  assert.equal(corridorPhrase("SR 167"), "SR 167");
});
