// B29 flight split audit. Reads the public, read-only GET /api/history in
// 7-day chunks for two periods and compares flight counts: as served, and
// after folding each tail's consecutive sessions with the gap rule in
// lib/flight-gap.ts (staysOneFlight). Writes nothing.
//
//   npm run flights:audit -- [--base https://www.smokysignal.app]
//     [--archive 2026-10-14..2026-11-18] [--live 2026-11-19..2026-12-02]
//
// Archive days were rebuilt from the adsb.lol daily archive after the
// 2026-11-19 KV overwrite (complete coverage); live days are what the feeds
// heard. History polylines carry no ground speed, so the fold assumes the
// 60 kt floor where prod uses max(60 kt, edge ground speed). A faster
// assumed speed leaves more time unaccounted for, so prod bridges the same
// or fewer gaps: "after" is a lower bound on prod's flight count. The fold
// works on sessions already cut (fragments under 3 samples were dropped
// first) and on 7-day chunks clipped at Pacific midnight, so a flight over
// a chunk edge counts twice in "served". Once the rule is deployed,
// "served" already includes it.

import { bridgeLegs, type GapLeg } from "../lib/flight-gap";
import { SITE_URL } from "../lib/seo/site";

type Vertex = [number, number, number | null, number];
type Body = {
  sessions: { tail: string; id: string; start_ts: number; end_ts: number }[];
  polylines: { tail: string; id: string; points: Vertex[] }[];
};

const DAY_MS = 86_400_000;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function range(spec: string): { from: string; to: string } {
  const m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(spec);
  if (!m) throw new Error(`bad range ${spec}, want YYYY-MM-DD..YYYY-MM-DD`);
  return { from: m[1]!, to: m[2]! };
}

function addDays(d: string, n: number): string {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

async function legsFor(base: string, from: string, to: string): Promise<Map<string, GapLeg[]>> {
  const byTail = new Map<string, GapLeg[]>();
  for (let a = from; a <= to; a = addDays(a, 7)) {
    const b = addDays(a, 6) < to ? addDays(a, 6) : to;
    const r = await fetch(`${base}/api/history?from=${a}&to=${b}`, {
      headers: { "user-agent": "smokysignal-flight-split-audit" },
    });
    if (!r.ok) throw new Error(`/api/history ${a}..${b}: ${r.status}`);
    const body = (await r.json()) as Body;
    const lines = new Map(body.polylines.map((p) => [`${p.tail}|${p.id}`, p.points]));
    for (const s of body.sessions) {
      const pts = lines.get(`${s.tail}|${s.id}`);
      if (!pts || pts.length === 0) continue;
      const edge = (v: Vertex) => ({ lat: v[0], lon: v[1], alt: v[2] });
      const list = byTail.get(s.tail) ?? [];
      list.push({ start_ts: s.start_ts, end_ts: s.end_ts, first: edge(pts[0]!), last: edge(pts[pts.length - 1]!) });
      byTail.set(s.tail, list);
    }
  }
  return byTail;
}

async function audit(base: string, label: string, spec: string) {
  const { from, to } = range(spec);
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
  const byTail = await legsFor(base, from, to);
  let served = 0;
  let folded = 0;
  const rows: string[] = [];
  for (const [tail, legs] of [...byTail].sort((x, y) => y[1].length - x[1].length)) {
    const r = bridgeLegs(legs);
    served += legs.length;
    folded += r.flights;
    if (r.bridged > 0) rows.push(`    ${tail.padEnd(8)} ${String(legs.length).padStart(4)} -> ${String(r.flights).padStart(4)}`);
  }
  const perDay = (n: number) => (n / days).toFixed(1);
  const drop = served ? Math.round(((served - folded) / served) * 100) : 0;
  console.log(`${label} ${from}..${to} (${days} days, ${byTail.size} tails)`);
  console.log(`  flights served ${served} (${perDay(served)}/day), after B29 rule ${folded} (${perDay(folded)}/day), -${drop}%`);
  for (const row of rows) console.log(row);
}

async function main() {
  const base = (arg("base") ?? SITE_URL).replace(/\/$/, "");
  await audit(base, "archive", arg("archive") ?? "2026-10-14..2026-11-18");
  await audit(base, "live   ", arg("live") ?? "2026-11-19..2026-12-02");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(2);
});
