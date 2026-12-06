# Home receiver: runbook

Status 2026-12-06: **a receiver is live and feeding.** It feeds adsb.fi,
adsb.lol and airplanes.live like any other station; SmokySignal still reads
those networks only (`lib/types.ts` `FeedSrc`; prod `/api/health` `feeds`),
so the home antenna reaches the app through them. There is no direct
ingest (Option B). `docs/beacon.md` is an output (a status light), not an
input.

Public how-to for anyone else: `/help/antenna` (`content/help-antenna.md`).

## What is running

- Host: the Home Assistant box (Home Assistant OS, amd64, wired, IoT VLAN).
  Not forge-ai, not on the tailnet.
- Software: the local Home Assistant add-on **SDR Explorer** (web UI and
  JSON API on port 8099 of the HA box: `/api/status`, `/api/aircraft`,
  `/api/settings`). It drives two RTL-SDR dongles:
  - Radio 2, RTL2832U with serial `1090` and a 1090 MHz filter: ADS-B,
    full time. This is the one for aircraft.
  - Radio 1, generic RTL2838: spectrum survey and rtl_433 sensors on a tour.
- Feeds (`/api/settings` `feeds`): adsb.fi, adsb.lol and airplanes.live,
  Beast plus MLAT. MLAT privacy is on and the MLAT name carries no real
  name; the site position is rounded to about 100 m.
- Feeding since 2026-12-01. Home Assistant has `attic_sdr_explorer_*`
  sensors per feed and an automation that alerts when the add-on is
  offline for 10 minutes.
- Antenna: indoors, upstairs, for now. Measured 2026-12-06: about 10
  messages a second at the receiver, 1-minute range 8 to 33 nm, longest
  contact 102 nm (jets at altitude), about 900 aircraft a day. Moving it
  outdoors and up is the coverage fix; low flights are what an indoor
  antenna misses first.

Checks, from a machine on the home network:

- `http://<ha-host>:8099/api/status`: `adsb.running`, `adsb.stats`
  (`msg_rate`, `max_range_nm_1min`), `feeds.sites[].seen`.
- `https://api.adsb.lol/0/me` (only answers usefully from the home public
  IP): Beast and MLAT clients, `privacy: true`.

## The adsb.lol key

Unkeyed is 500 requests a day, so `lib/feed-budget.ts` asks lol once every
192 s. A key raises the daily quota; the interval is
`ceil(86400 / (quota * 0.9))`, floored at the 30 s snapshot tick:

| key    | per day | budget | asked about every |
|--------|---------|--------|-------------------|
| none   | 500     | 192 s  | 210 s (7 ticks)   |
| adhoc  | 1,000   | 96 s   | 120 s (4 ticks)   |
| feeder | 7,200   | 14 s   | 30 s (every tick) |

No code change for any tier: two env vars in Vercel, Production and
Preview, then redeploy.

- `ADSBLOL_API_KEY=<key>` (sent as `x-api-key`, `lib/feeds/adsblol.ts`)
- `ADSBLOL_DAILY_QUOTA=1000` (adhoc) or `7200` (feeder)

The quota must match the key's real tier. The gate trusts
`ADSBLOL_DAILY_QUOTA`; set it higher than the key allows and the 30 s tick
spends the whole day's allowance in about eight hours, then lol answers
429 until 00:00 UTC. That is what the nightly 429s on 2026-12-01 and
2026-12-06 were: a 1,000/day key with the quota set to 7200.

Where it stands (2026-12-06):

- Production has carried an adhoc key (1,000/day) since 2026-11-19.
  Production `ADSBLOL_DAILY_QUOTA` is to be set to `1000` until the
  feeder key lands.
- Preview carries an anonymous key (500/day, 30 days, from the
  proof-of-work page). Preview's quota stays at the 500 default.

How each key is issued (read 2026-12-06):

- **Anonymous**, adsb.lol/pow: a proof-of-work puzzle in the browser,
  500/day, expires after 30 days. A stopgap, not a tier worth running prod
  on.
- **Adhoc**, adsb.lol/request: name, email, use, ODbL answer. Email is
  verified by sending one mail from that address; then a person reviews
  it. Approved 2026-11-19 for SmokySignal. A second request on
  2026-12-06 duplicates it and can lapse.
- **Feeder**, adsb.lol/receiver: receiver id and email, requested from the
  same public IP the receiver feeds from. A station is not queued until it
  has fed for "a couple of weeks". Tried 2026-12-06: refused, station
  seen for less than two weeks. Eligible from about 2026-12-15; on
  issue, swap the key and set the quota to `7200` together.

Check after any key or quota change: `/api/health` `feeds.lol.status` stays `ok`
and no 429 `retry_at` for a day.

## Option B: direct ingest (not built, on purpose)

A `home` `FeedSrc` fed by a push from the receiver (Vercel can't reach the
home network). Size M: an authenticated ingest route, a new secret, merge
in `lib/feed-select.ts`. Build it only if two weeks of the receiver's own
aircraft list shows tracked tails that adsb.fi and adsb.lol missed. Until
then it is a write endpoint and a single point of failure for no gain.
