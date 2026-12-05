Five real flights from `/api/history?from=2026-11-28&to=2026-12-04&mission=police`
(Douglas-Peucker simplified as served), pulled 2026-12-05 for
`lib/flight-narrative.test.ts`.

`flights.json` packs each flight's vertices as one string to keep the file
small: space-separated `lat,lon,alt25,dt` where `alt25` is barometric
altitude in 25 ft units (empty for none) and `dt` is seconds after `t0`
(unix seconds). Coordinates are rounded to 4 decimals (~11 m).
