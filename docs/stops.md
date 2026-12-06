# Traffic stops layer (B60c)

Radar layer **Traffic stops** (off by default, LAYERS panel): grid cells
about 450 m square of officer-initiated traffic stops over the last 90
days, from the two city open datasets that publish stops with a place.

| City | Dataset | Rule |
| --- | --- | --- |
| Seattle | data.seattle.gov `33kz-ixgy` Call Data | `final_call_type` is `TRAFFIC - MOVING VIOLATION` or `TRAFFIC - SCHOOL ZONE ENFORCEMENT` |
| Everett | data.everettwa.gov `f6vp-3svh` Police Incidents | `incidenttype = 'TRAFFIC'` and `howreceived = 'OFFICER-INITIATED'` |

Checked 2026-12-06: Seattle about 4,400 rows and Everett about 5,400 rows
per 90 days, under 1 MB each; Seattle's latest row was five days old,
Everett's three. Both round points to the block. Everett has a few rows
dated weeks ahead; anything after today (Pacific) is dropped.

## How it runs

- `GET /api/cron/stops` (Vercel cron, daily 15:25 UTC; `?dry_run=1` reads
  and folds without writing). One Socrata query per city, no app token.
- `lib/stops/core.ts` (pure): parsers, `foldStops()` (count, latest day,
  peak Pacific hour per cell), `mergeCityCells()` (a city whose read fails
  or comes back empty keeps its stored cells), the tap line.
- `lib/stops/run.ts`: fetch, fold, write KV `stops:v1` (no TTL).
- `GET /api/stops`: cells plus per-city source, rule, rows and `through`
  date; 204 before the first build. `components/StopsLayer.tsx` draws it.

## What it is not

Where stops happened, never where anyone is. City streets only: the State
Patrol publishes no stop locations, and neither King County nor the state
open-data portal has a stop dataset (checked 2026-12-06). No composite
"likelihood" score: the sources cover different agencies, places and lags,
so a single number would claim precision nobody has.

## Adding a city

Add a `STOP_CITIES` entry (bounds, source URLs), a parser, and the SoQL in
`stopsQueryUrl()`. Only datasets that mark a traffic stop as such and give
a block-level point qualify.
