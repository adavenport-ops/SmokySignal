# Drone programs by agency (B41)

Agency pages (`/agency/[slug]`) and the /program agency cards say whether
each agency runs a drone program, since when, whether it sends drones to
911 calls (drone as first responder), and where that comes from.

Data: `data/drone-programs.json`. Code: `lib/drone-programs.ts`,
`components/DronePrograms.tsx`.

## Sources, in order of preference

1. The agency's own page or press release.
2. FAA records (certificates of waiver or authorization).
3. State records (Oregon Department of Aviation registrations, via MuckRock).
4. News reports.
5. EFF's Atlas of Surveillance (CC BY 4.0). Cite the record id in `atlas`
   and keep the attribution on the page. Atlas rows often point at a
   compiled map; prefer the underlying report as the source link.

## Rules

- A "yes" needs at least one https source a reader can open. The tests fail otherwise.
- Say only what the source says. "Has flown drones since at least 2019",
  not "flies drones daily".
- No live positions. These drones rarely broadcast ADS-B and Remote ID is
  local radio; the page says so and links /help/drones. The only live
  drones SmokySignal shows are ADS-B rows with emitter category B6
  (`lib/uas.ts`), operator unknown.
- No crew, no names.
- Voice: "drone" is allowed everywhere (Alex, 2026-12-05: "Rider pages
  can show this"). The bird is still never a drone.

## Refresh

```
# download https://atlasofsurveillance.org/download.csv in a browser, then
npm run drone-programs -- --atlas ~/Downloads/download.csv
```

It lists Atlas drone rows for registry agencies and marks the ones not on
file as NEW. Check each NEW row's sources before adding it.
