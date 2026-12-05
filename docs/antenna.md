# Home receiver: runbook

Status 2026-12-04: **no receiver exists.** SmokySignal reads adsb.fi and
adsb.lol only (`lib/types.ts` `FeedSrc`; prod `/api/health` `feeds`).
`docs/beacon.md` is an output (a status light), not an input.

This runbook is the plan for adding one. Public how-to for anyone else:
`/help/antenna` (`content/help-antenna.md`).

## Why

1. **Freshness.** adsb.lol gives feeders a key. Unkeyed is 500 requests
   a day, so `lib/feed-budget.ts` asks lol once every 192 s. The feeder
   tier is 7,200 a day (measured, `docs/adr/ADR-multi-state-tracking.md`),
   which takes the interval to about 12 s. No code change: two env vars.
2. **Coverage.** Low flights near the house that the networks miss today.
   The data reaches SmokySignal through adsb.fi and adsb.lol like everyone
   else's. Worth it only if the antenna has line of sight the existing
   feeders lack; measure before building anything (see Option B).

## Hardware (Alex)

- [ ] 1090 MHz RTL-SDR with built-in LNA and filter.
- [ ] 1090 MHz antenna, outdoor collinear on a mast, as high as the roof allows. LMR-240 or better, short run.
- [ ] Host: a Pi 4/5 with the adsb.im image, or ultrafeeder in Docker on an always-on box near the antenna. Not forge-ai: GPU host reboots take the feed down.
- [ ] Location: rounded to about 100 m. Antenna height above sea level.

## Software: ultrafeeder (if not using adsb.im)

Image `ghcr.io/sdr-enthusiasts/docker-adsb-ultrafeeder`. USB:
`device_cgroup_rules: ["c 189:* rwm"]`, volume `/dev/bus/usb:/dev/bus/usb:rw`.

```
READSB_LAT=<rounded>
READSB_LON=<rounded>
READSB_ALT=<metres>m
TZ=America/Los_Angeles
MLAT_USER=<no real name>
ULTRAFEEDER_CONFIG=
  adsb,feed.adsb.fi,30004,beast_reduce_plus_out;
  mlat,feed.adsb.fi,31090;
  adsb,in.adsb.lol,30004,beast_reduce_plus_out;
  mlat,in.adsb.lol,31090
```

(One line in the real env file, entries separated by `;`.) Turn on the
MLAT client's privacy option so the site stays off public MLAT maps;
check the ultrafeeder README for the current syntax.

Source: sdr-enthusiasts/docker-adsb-ultrafeeder README, aggregator table.

## Wire it to SmokySignal (Alex, then me)

- [ ] Get the adsb.lol feeder key (adsb.lol issues it to feeders; see their feeding docs).
- [ ] Vercel, Production and Preview: `ADSBLOL_API_KEY=<key>`, `ADSBLOL_DAILY_QUOTA=7200`. Redeploy.
- [ ] Check: `/api/health` `feeds.lol.status` stays `ok`; no 429 `retry_at` for a day.

## Option B: direct ingest (not built, on purpose)

A `home` `FeedSrc` fed by a push from the receiver (Vercel can't reach the
tailnet). Size M: an authenticated ingest route, a new secret, merge in
`lib/feed-select.ts`. Build it only if two weeks of the receiver's own
`aircraft.json` shows tracked tails that adsb.fi and adsb.lol missed.
Until then it is a write endpoint and a single point of failure for no gain.
