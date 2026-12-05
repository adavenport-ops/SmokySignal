import { test } from "node:test";
import assert from "node:assert/strict";
import { FLEET } from "../seed";
import type { Aircraft, Snapshot } from "../types";
import type { SeenBody } from "../seen-view";
import { buildTools, seenParams, seenText, url, type McpDeps } from "./tools";

const NOW = Date.parse("2026-12-04T22:00:00Z"); // 14:00 PT

function snap(up: Record<string, { lat: number; lon: number; alt?: number }>, ageMs = 10_000): Snapshot {
  const aircraft: Aircraft[] = FLEET.map((f) => {
    const u = up[f.tail];
    return u
      ? { ...f, icao24: "a00000", airborne: true, lat: u.lat, lon: u.lon, altitude_ft: u.alt ?? 1500, time_aloft_min: 22 }
      : { ...f, icao24: "a00000", airborne: false };
  });
  return { fetched_at: NOW - ageMs, source: "fi+lol", aircraft, live_seen_count: 40 } as Snapshot;
}

function deps(s: Snapshot | null, loadSeen: McpDeps["loadSeen"] = null): McpDeps {
  return { getSnapshot: async () => s, getRegistry: async () => FLEET, loadSeen, now: () => NOW };
}

const tool = (d: McpDeps, name: string) => {
  const t = buildTools(d).find((x) => x.name === name);
  assert.ok(t, name);
  return t;
};

test("three read-only tools", () => {
  const tools = buildTools(deps(null));
  assert.deepEqual(tools.map((t) => t.name), ["status", "aircraft", "what_flew_over"]);
  for (const t of tools) assert.equal(t.config.annotations.readOnlyHint, true);
});

test("status: up, with a link back", async () => {
  const r = await tool(deps(snap({ N2446X: { lat: 47.24, lon: -122.42 } })), "status").handler({});
  assert.equal(r.structuredContent?.state, "up");
  assert.equal(r.structuredContent?.count, 1);
  assert.equal(r.content[0]!.text, `Smokey's up. One bird in the air. Last read 13:59 PT. Live: ${url("/")}`);
});

test("status: an old read is unknown, never clear", async () => {
  const r = await tool(deps(snap({}, 10 * 60_000)), "status").handler({});
  assert.equal(r.structuredContent?.state, "stale");
  assert.match(r.content[0]!.text, /^No fresh read\. Status unknown\./);
});

test("aircraft: names, mission, nearest town, plane link; no coordinates", async () => {
  const r = await tool(deps(snap({ N2446X: { lat: 47.24, lon: -122.42, alt: 2400 } })), "aircraft").handler({});
  const t = r.content[0]!.text;
  assert.match(t, /^1 up now:\n- Smokey 3 \(N2446X\), Smokey, WSP near Tacoma, 2,400 ft\. https:\/\/www\.smokysignal\.app\/plane\/N2446X/);
  assert.doesNotMatch(t, /47\.24|122\.42/);
  const none = await tool(deps(snap({})), "aircraft").handler({});
  assert.match(none.content[0]!.text, /^Nothing up over Washington on the last read\./);
  const stale = await tool(deps(snap({}, 10 * 60_000)), "aircraft").handler({});
  assert.match(stale.content[0]!.text, /^The feed is quiet; this is the last good read, not live\./);
});

test("what_flew_over: rounds the point, rejects out of range, links /seen", async () => {
  const p = seenParams({ lat: 47.18934, lon: -122.29321, when: "2026-12-03T14:30:00-08:00" }, NOW);
  assert.equal(p.get("lat"), "47.19");
  assert.equal(p.get("lon"), "-122.29");
  assert.equal(p.get("t"), "2026-12-03T22:30:00Z");
  assert.equal(p.get("radius_nm"), "4.34");

  let seenLat: number | null = null;
  const body = (lat: number): SeenBody => ({
    v: 1,
    query: { lat, lon: -122.29, t: "2026-12-03T22:30:00Z", window_min: 30, radius_nm: 4.34, radius_mi: 5, from_ts: 0, to_ts: 0 },
    data: { status: "ok", earliest: "2026-10-14", includes_now: false },
    area: "Puyallup",
    aircraft: [],
  });
  const d = deps(snap({}), async (q) => {
    seenLat = q.lat;
    return { ok: true, body: body(q.lat) };
  });
  const r = await tool(d, "what_flew_over").handler({ lat: 47.18934, lon: -122.29321, when: "2026-12-03T14:30:00-08:00" });
  assert.equal(seenLat, 47.19);
  assert.match(r.content[0]!.text, /^No tracked aircraft within 5 mi near Puyallup, 30 min either side of 2026-12-03 14:30 PT\./);
  assert.match(String(r.structuredContent?.url), /^https:\/\/www\.smokysignal\.app\/seen\?lat=47\.19&lon=-122\.29&date=2026-12-03&time=14%3A30&w=30&r=5$/);

  const bad = await tool(d, "what_flew_over").handler({ lat: 47.2, lon: -122.3, when: "yesterday" });
  assert.equal(bad.isError, true);
  const off = await tool(deps(snap({})), "what_flew_over").handler({ lat: 47.2, lon: -122.3 });
  assert.equal(off.isError, true);
});

test("seenText lists closest approach and the flight link", () => {
  const t = seenText(
    {
      v: 1,
      query: { lat: 47.19, lon: -122.29, t: "2026-12-03T22:30:00Z", window_min: 30, radius_nm: 4.34, radius_mi: 5, from_ts: 0, to_ts: 0 },
      data: { status: "ok", earliest: "2026-10-14", includes_now: false },
      area: "Puyallup",
      aircraft: [
        {
          tail: "N9446P",
          name: "Pierce One",
          closest: { ts: Date.parse("2026-12-03T22:41:00Z"), distance_mi: 1.24, direction: "north" },
          mission_label: "Smokey",
          pattern: { working: true, over: "SR-512 · Puyallup" },
          flight: { id: "20261203T2113", href: "/flight/N9446P/20261203T2113" },
        } as unknown as SeenBody["aircraft"][number],
      ],
    },
    "https://www.smokysignal.app/seen?x",
  );
  assert.equal(
    t,
    "1 aircraft within 5 mi near Puyallup, 30 min either side of 2026-12-03 14:30 PT:\n" +
      "- Pierce One (N9446P), Smokey: closest 1.2 mi north at 14:41 PT, working a pattern over SR-512 · Puyallup. https://www.smokysignal.app/flight/N9446P/20261203T2113\n" +
      "https://www.smokysignal.app/seen?x",
  );
});
