# ADR: multi-state tracking, by tail list with a home-region circle

- Status: accepted
- Date: 2026-11-30
- Backlog: B30 (unblocks B43 with B39; feeds B34b)
- Plan: P01 in `docs/PLAN-2027.md`

## Context

Every feed is asked for one 250 nm circle over Washington
(`lib/feeds/region.ts`). Adding states by adding circles costs one request
per circle per feed per tick: covering the lower 48 takes 15 to 20
overlapping 250 nm circles, about 20 s of adsb.fi's 1 request per second
per tick (past the 10 s upstream budget) and 20 times adsb.lol's daily
quota. The police fleet we care about is known by
registration, so the question is whether the feeds can be asked for a list
of transponder codes instead, and what that costs.

## Measurements (2026-11-30, 21:20 to 21:40 PT, from a residential IP)

All read-only GETs with the SmokySignal User-Agent. The 60- and 300-hex
rows come from the committed probe, `npm run feeds:check -- --hex 60,300`
(`scripts/feeds-live-check.ts`): its pool is the registry hexes in
`lib/seed.ts` and `data/gov-aircraft/{wa,or,id}.json` (224 unique), padded
with hexes from the live regional circle so answers are not empty at night.
The 600, 1,000 and 1,200 rows were one-off manual GETs with that pool
padded further with synthetic codes; `--hex 600 --batch 600` repeats the
600 case with the probe.

### Multi-hex endpoints

| Feed | Endpoint | Multi-hex | Batch limit found | Cost per call | Rate limit |
|---|---|---|---|---|---|
| adsb.fi | `GET /api/v2/icao/{hex,hex,...}` (also `/v2/hex/`) | yes, documented in the README | request line: 600 hexes (4.2 KB URL) = 200, 1,200 (8.4 KB) = 414 from nginx | 1 request | 1 req/s per IP, no daily cap; 4xx/429 count toward a temporary IP block |
| adsb.lol | `GET /v2/icao/{hex,hex,...}` (also `/v2/hex/`) | yes, comma list accepted | 1,000 hexes (7.0 KB) = 200; not pushed further | 1 metered request (`x-ratelimit-remaining` fell by 1 at 1, 60, 300, 600 and 1,000 hexes) | 500/day per IP unkeyed; adhoc key 1,000/day; feeder key 7,200/day |
| airplanes.live | `GET /v2/hex/{hex}` | documented, untestable | n/a | n/a | 403 to unapproved clients (re-checked 2026-11-30); needs their approval |

Both list endpoints answer readsb v2 JSON in the `ac` envelope with `now`
in epoch milliseconds, which `lib/feeds/readsb.ts` already reads
(`epochMs()` takes seconds or milliseconds).

### One tick

| Query | adsb.fi | adsb.lol |
|---|---|---|
| Regional circle (today) | 151 aircraft, 353 ms | 137 aircraft, 525 ms |
| 60 hexes, one list | 186 to 215 ms (5 runs) | 159 to 706 ms (4 runs) |
| 300 hexes, one list | 187 to 242 ms (5 runs) | 165 to 871 ms (4 runs); one outlier at 16.1 s |
| 600 hexes, one list | 277 ms | 1,031 ms |
| 1,000 to 1,200 hexes | 414 at 1,200 | 975 ms at 1,000 |

Latency barely moves with list length. adsb.lol had one 16 s answer in
eleven; the 5 s adapter timeout already covers that.

### Other findings

- adsb.fi marks `/api/v2/lat/{lat}/lon/{lon}/dist/{nm}`, the circle we use
  today, as deprecated in favour of `/api/v3/lat/.../dist/...`. The v3 answer
  uses the `ac` envelope and millisecond `now`, not `aircraft` and seconds.
  The v2 path still works. Follow-up B30a (moved to v3 2026-12-02).
- The comment in `lib/feeds/adsblol.ts` said per-hex queries cost one metered
  request per hex. A comma list costs one request for the whole list;
  corrected.

## Decision

A mix, chosen per feed:

1. **Home region: keep one circle on adsb.fi** for discovery. A list only
   finds tails we already know; the circle still catches new or unregistered
   aircraft (P09), mutual-aid tails and PIA addresses that do not match the
   registry.
2. **Everywhere else: a hex list built from the active registry** (B31 state
   files, filtered by the B39 activity rule), sent as comma lists of at most
   500 hexes (`HEX_BATCH` in `lib/feeds/hex-list.ts`, about 3.6 KB per URL,
   half of adsb.fi's limit).
3. **adsb.fi carries the national list every tick.** It has no daily cap, so
   the cost is wall time: requests go out one after another, 1 s apart.
4. **adsb.lol switches from the circle to the list** once a second state is
   live, with no circle of its own. On the anonymous quota a single list
   then keeps today's 192 s interval; two lists double it. It stays the
   cross-check, not the primary. (Lists of 1,000 would halve adsb.lol's
   request count; one batch size for both feeds is kept until a key makes
   the quota matter less.)

### Request budget per tick (30 s cadence)

Request counts and intervals from `hexTickPlan()` in `lib/feeds/hex-list.ts`
(tested), lists of 500 on both feeds. adsb.fi wall time is estimated as
`(requests - 1) x 1 s spacing + about 0.4 s` for the last answer, from the
latencies above. The 60-tail row is today: WA is covered by the circle on
adsb.fi, and the adsb.lol column assumes it has dropped its circle for one
list (decision 4); with a circle and a list it would be 2 requests a tick,
384 s unkeyed.

| Tails tracked | adsb.fi requests/tick | adsb.fi wall time | adsb.fi req/day | adsb.lol lists | adsb.lol interval, unkeyed / adhoc / feeder |
|---|---|---|---|---|---|
| 60 (WA today) | circle only: 1 | 0.4 s | 2,880 | 1 | 192 s / 96 s / 14 s |
| 300 (WA, OR, ID and a few more) | 1 + 1 | 1.4 s | 5,760 | 1 | 192 s / 96 s / 14 s |
| 1,500 (national estimate, research section 2) | 1 + 3 | 3.4 s | 11,520 | 3 | 576 s / 288 s / 40 s |

The adsb.fi wall time fits inside the 10 s `UPSTREAM_BUDGET_MS` in
`lib/adsb.ts`. A list that grows past about 3,000 tails (7 requests, about 6.4 s)
would need the list spread across ticks or a feeder arrangement with
adsb.fi.

## Consequences

- B34b (feeds per region) builds on hex lists: one list for all enabled
  regions, rows tagged with a region from the registry, not from the circle.
- Tracking a tail by list does not depend on where it flies, so a state
  aircraft working a neighbouring state is still logged.
- PIA aircraft are invisible to lists; the research doc's per-state PIA
  check (B32) decides whether a state needs its own discovery circle.
- A free adsb.lol key (adhoc, 1,000/day) halves the cross-check interval.
  Requesting one is Alex's call (it is tied to an account); the code already
  reads `ADSBLOL_API_KEY` and `ADSBLOL_DAILY_QUOTA`.
- airplanes.live stays dark until they approve access.

## Not decided here

Region tagging, KV layout and health per region (B34b); which tails are
active (B39); launch order (B32).
