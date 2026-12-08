# SmokySignal — AGENTS.md

> Canonical operating context for any agent working on SmokySignal. Brain surface at `~/Brain/01-Projects/smokysignal/AGENTS.md`. Voice rules at `~/Dev/SmokySignal/design/BRAND.md` §3 (trucker-CB nostalgia, laconic, no emoji, no exclamation marks, "Smokey" with the e for the bird/agency, "SmokySignal" without for the product).

Real-time tracker for Washington State Patrol speed-enforcement aircraft.
Audience: Puget Sound motorcyclists. Brand voice: dark theme, mono numerics,
24-hour clock, no exclamation marks, "Smokey" with E.

## Commands

- `npm run dev` — local dev server
- `npm run build` — production build (must pass before push)
- `npx tsc --noEmit` — type check
- `npm test` — node:test units (`lib/**/*.test.ts` + `.github/scripts/**/*.test.mjs`)
- `npm run lint` — ESLint flat config (`eslint.config.mjs`, next/core-web-vitals)
- `npm run verify-prod` — live-prod audit (see below)
- `cd tests/visual && npx playwright test` — visual + coherence specs

## Verification habits

- **"Shipped" means observable on https://smokysignal.app, not green CI.**
  Build-pass + tests-pass is necessary but not sufficient. Conditional
  renders, async race conditions, and feature-flag gates have shipped
  green and stayed dead in prod (e.g. ArmAlertsCallout PR #39 returned
  null while waiting on a SW promise that never resolved on first
  visit). Before claiming a PR ships a feature, capture screenshot or
  DOM evidence from prod after the Vercel auto-deploy completes.
- `npm run verify-prod` runs the canonical live-prod audit
  (`tests/visual/specs/p14-live-prod-audit.spec.ts`) against
  www.smokysignal.app and writes findings + screenshots to
  `/tmp/p14-audit/` (`findings.json`, `run.log`). `-- desktop` adds
  chromium-desktop, `-- all` runs every chromium project, `-- webkit`
  adds webkit-mobile. It runs `npm ci` in tests/visual on first use but
  never downloads browsers; set `SS_CHROMIUM_EXECUTABLE_PATH` to reuse an
  installed Chromium. Exit 0 = no failures (indeterminate allowed),
  1 = a claim failed, 2 = the run broke. Add new claims to that spec
  when you ship a user-visible feature, so the next audit catches
  regressions automatically.
- Run `npm run build` before pushing — CI mirrors it.
- Type-check via `npx tsc --noEmit` for fast feedback during edits.
- For UI changes, manually exercise the page in dev — type checks don't
  catch behavioral regressions.
- For radar / map changes, verify on `/radar` with the dev tools console
  open — MapLibre layer errors only show up at render time.
- When generating code that calls a third-party library (Next.js, React,
  MapLibre, web-push, @vercel/kv, @axe-core/playwright, etc.) or
  referencing API surfaces that change across versions, append
  `use context7` to the prompt. Context7 fetches current docs into the
  model's context — beats relying on training-cutoff knowledge.

### Continuous testing surfaces (P20 wired, all off since 2026-11-19)

**State as of 2026-12-07:** all nine workflows in `.github/workflows/` are
disabled (eight manually, `deploy-watchdog.yml` by inactivity); the last
Actions run was 2026-11-19. Decision 2026-12-05: no CI on this repo. The
gate is `npm run preflight` (secret scan, voice gate, typecheck, lint,
tests, build) before every merge, then the Vercel build. Nothing below
runs until someone re-enables it.

Four GitHub Actions / spec layers, when enabled, run in addition to `npm run verify-prod`:

- **Voice gate** (`.github/workflows/voice-gate.yml`) — every PR. Pure
  regex/wordlist (no LLM, no auth) checking rider-facing copy against
  `design/BRAND.md` §3+§8. Fails on banned vocab, emoji, exclamation
  marks. Posts P1 nudges as a comment. Source of truth: the rule lists
  in `.github/scripts/voice-gate.mjs` (tests + fixtures beside it;
  "cop" is a whole-word match for cop/cops/copper so "helicopter",
  "copy" and "scope" pass).
- **PR persona walks** (`.github/workflows/persona-walk-pr.yml`) —
  every PR with rider-facing changes. Walks 3 personas (sport-bike-rider,
  skeptic, lurker) × routes inferred from the diff against the Vercel
  preview URL. Posts a single PR comment with the consensus. Requires
  `VERCEL_TOKEN` + `VERCEL_PROJECT_ID` secrets and one of
  `CLAUDE_CODE_OAUTH_TOKEN` (subscription, preferred) /
  `ANTHROPIC_API_KEY`. Auto-skips with a warning when secrets missing.
- **Nightly persona sweep** (`.github/workflows/persona-walk-nightly.yml`)
  — cron 04:00 PT. Full 8-personas × 8-routes sweep against prod,
  uploads 90-day artifact with `consensus.md` + `findings.json`.
- **Findings → issues** (`.github/scripts/findings-to-issues.mjs`,
  invoked at the end of the nightly workflow) — opens one GitHub issue
  per high-signal finding (≥3 personas, no matching open issue).
  Auto-labels by category.

Behavioral persona walks (`tests/visual/personas/behavioral-walks.spec.ts`)
exercise act-and-observe goals (tap, scroll, navigate) and emit a
JSON action log per (persona, route). Run alongside the static specs.

### Mock state machine

`?mock=<state>` query param drives reproducible UI states for QA.
States: `up`, `down`, `eyes-up`, `multiple`, `stale`, `uas` (snapshot) and
`learning`, `full-data` (forecast). Source: `lib/mock-state.ts`.

**Off in production.** `parseMockState()` returns null whenever
`VERCEL_ENV === "production"` (`mockStatesEnabled()`), so every page and
API that reads it (home, radar, flights, forecast, plane, `/api/aircraft`,
the beacon `/api/status.{txt,json}`, `/board`, `/glance`, `/embed`)
ignores `?mock=` on smokysignal.app. Nobody can share a fake "all clear"
link. It still works under `npm run dev` and on preview deploys; point
specs at those with `SS_VISUAL_BASE_URL=...`. Against prod, p14 claims
that need a mocked state record "indeterminate (mock disabled in prod)",
and claim 62 asserts the gate itself.

## Architecture quick-reference

- `lib/snapshot.ts` — fleet snapshot (hot cache 10 s; a regen writes the hot cache, returns, and runs the track log, activity diff, canary and health mirror after the response via `waitUntil`). Pages call `getSnapshotForRender()`: on a hot miss they show the last good snapshot (health mirror) when it is at most 45 s old, with its own `fetched_at`, and regen after the response; APIs, beacon, bots, MCP, /board and share images keep `getSnapshot()`. The home context line and /forecast share one cached grid (`lib/forecast-grid.ts`, 5 min); `lib/adsb.ts` merges adsb.fi + adsb.lol (+ airplanes.live when `SS_FEED_APL=1`) by ICAO hex via `lib/feed-select.ts` / `lib/feed-merge.ts` (all feeds failing or empty marks the tick degraded); adapters in `lib/feeds/`, rate budget in `lib/feed-budget.ts`, live check `npm run feeds:check`
- Registry hex list (B34b): on by default (`SS_FEED_HEXLIST=0` kills it), the adsb.fi leg also asks `/api/v2/icao/{hex,...}` for registry tails the circle missed. Off the critical path since 2026-12-06 (`lib/fi-list-cache.ts`): a regen folds in the last list result from KV (`feed:fi:hexlist:v1`, `mergeListRows()` keeps only tails the circle still misses) and, when it is over 60 s old, one instance (SET NX claim) refreshes it after the response via `waitUntil`, 1.1 s after its circle (1 req/s). Inline, the spacing made every regen wait over a second. `fetchAdsbFiWithList()` keeps the inline path for scripts; list failure keeps the circle rows. Rows only the list saw are `away` on the Aircraft (`splitLiveAway()` in `lib/adsb.ts`): airborne stays false, so no status change, push or track; /plane shows AWAY · OUT OF STATE. Stats on `Snapshot.hexlist` and `/api/health` `hexlist`
- `lib/tracks.ts` — per-tail position history, KV-backed, permanent (no TTL since 2026-11-18). `listTrackKeys()` reads one cached scan of every track key (`lib/track-index.ts`, data cache 10 min plus a 5 min process memo) and EXISTS-probes the days since that scan; never SCAN per tail in a request path
- `lib/flight-gap.ts` — where one flight ends (B29): a gap up to 5 min never splits, over 30 min always does, between it stays one flight when both sides are at 1,500 ft or more (gaps up to 15 min) or the distance leaves no time to land. Used by `sessionsFromDay`, the rollup's 00:00 UTC stitch and the logbook (rollup sessions carry `ends` since B29; docs built before 2026-12-05 keep the old 5 min cut until rebuilt). Public wording: `FLIGHT_RULE_COPY`. `lib/seen-core.ts`, `lib/road.ts` and `lib/town-stats.ts` still cut passes at 5 min. `npm run flights:audit` compares counts on public `/api/history`
- `lib/track-point.ts` — TrackPoint shape + per-point capture (alt_geom, vertical rate, squawk, MLAT flag, category, NIC/RC, seen_pos, RSSI, callsign, `src` feed tag) via `captureFields()`; rows are normalized once in `lib/feeds/readsb.ts` and merged in `lib/feed-merge.ts`
- `lib/history-core.ts` + `lib/history.ts` — `GET /api/history` (sessions, simplified polylines, heat grid, summary for a PT date range ≤ 366 days)
- `lib/forecast-month.ts` — monthly hour × weekday view on /forecast, folded from `rollup:daily:*`
- `activity:day:{YYYYMMDD}` — permanent per-day activity archive (`lib/activity.ts`), backfilled from `activity:feed` by the rollup cron
- `lib/hotzones.ts` — 30-day grid aggregate; geo-fenced via `SS_REGION_*` env vars
- `lib/push/*` — VAPID push pipeline (subscribe / dispatcher / dedupe / quiet hours)
- `lib/radar-filter.ts` — shared filter state (operator/tail/region) for /radar
- `lib/nav.ts` — the navigation model: six sections (Now, History, Aircraft, Alerts & sharing, Modes, About), active-route matching, NEW badges (`SHIPPED` dates, 14-day window), recently-up. Feeds `components/Sidebar.tsx` (desktop >= 1024px, 240px, collapses to an 80px rail; choice in localStorage `ss:nav-collapsed`, applied to `<html data-ss-nav>` before paint), `components/MoreSheet.tsx` (/about, the phone More tab) and search. `lib/nav-index.ts` — ⌘K palette index + in-house fuzzy scorer (pages with synonyms, settings anchors, corridors, towns, registry tails from `GET /api/nav-index`). Add a page: add it to `navSections()` and, if new, a `SHIPPED` row. `<Related>` / `<Breadcrumbs>` sit at the foot / top of key pages
- `lib/basemap.ts` — shared MapTiler dataviz-dark basemap: pinned greys plus the palette road tint (`RadarPalette.roadTint`), road layers found by `classifyRoadLayer()` (fixture: `lib/fixtures/maptiler-dataviz-dark-layers.json`), repainted in place on a palette pick. Contrast / salience / CVD numbers in `lib/basemap.test.ts`
- `components/Map3DControls.tsx` + `lib/map3d.ts` — rotate / tilt / compass / Orbit cluster in every 3D view (mounted by `components/Flight3D.tsx`); Q/E/W/S keys, Shift-drag tilt, one-time gesture hint. Stamps `data-bearing` / `data-pitch` for QA
- `lib/mission.ts` — mission taxonomy (police = Smokey, federal_le, sar, wildfire, medevac, survey, transport, unknown), legacy role mapper, `countsAsSmokey()` (mutual aid only in WA airspace). Labels in `lib/role-display.ts`
- `lib/circling.ts` (+ `circling-server.ts`) — /circling and /api/circling: airborne tails working a pattern now, plain-language line, mission label. `lib/road.ts` — /road/[id] pass filter (~2 nm of a corridor) and summaries; `lib/road-quiet.ts` — days since a Smokey pass and the longest quiet run in the 30-day digest window (B52, `RoadSummary.quiet`; digest cache key v3); `lib/road-cameras.ts` — fixed cameras within 0.3 nm of the corridor line, by stretch (B49, `RoadCamerasCard`). `lib/coverage.ts` — lost-contact drop-outs into hot-zone cells for /api/coverage and `<CoverageNote/>`. `lib/history-digest.ts` reads 30 days of tracks once (5 min cache) for roads + coverage
- `lib/towns.ts` (the town list, frozen from `selectTowns()`; `npm run towns:check` re-runs it on public `/api/history`) + `lib/town-stats.ts` (passes within ~8 nm, weekday/hour, missions, agencies, roads; folded in `lib/history-digest.ts`) + `lib/town-live.ts` — `/near` and `/near/[town]` ("Plane circling over Puyallup?"), share card `lib/og/town-card.tsx`. Local preview without KV: `SS_DEV_HISTORY_BASE=https://www.smokysignal.app` (non-production only, `lib/dev-history-source.ts`) fills the digest from the public history endpoint
- `lib/share-text.ts` — share lines for a /seen answer, a town page and a finished flight replay; never a coordinate
- `lib/seo/indexnow.ts` + `scripts/indexnow.ts` (`npm run seo:indexnow -- --all | --since <ref> | --urls a,b [--dry-run]`) + `lib/seo/indexnow-server.ts` (daily ping from `/api/cron/rollup`: every live sitemap URL plus new flights and posts, production only, deduped in `seo:indexnow:submitted`, so each URL goes out once); key served at `public/<key>.txt`
- `lib/seen-view.ts` (client-safe contract, PT time, URL state, copy) + `lib/seen-core.ts` (validation, UTC-day split, closest approach, fold) + `lib/seen.ts` (IO) — /seen "Was that the plane I saw?" and `GET /api/seen`. Rider point rounded to 2 decimals client-side, never logged or stored; non-canonical queries 308 to the rounded URL; share card at `/seen/og`
- `lib/registry-state-core.ts` + `scripts/registry-state.ts` — `npm run registry:state -- --state OR [--compare data/wa-gov-aircraft.json]` lists every government aircraft owned in a state from the FAA releasable database (cache `~/.cache/smokysignal/faa`), police vs other with the matched owner-name rule, into `data/gov-aircraft/<st>.json`. Not loaded at runtime (`stateFleet()` in `lib/seed.ts`, `lib/gov-aircraft-load.ts`). Review flow: `docs/registry-state.md`
- `lib/dossier.ts` + `scripts/dossier.ts` (`npm run dossier [-- --check]`) — aircraft dossiers (B40): `data/dossiers/<tail>.json` (FAA facts, list unit and base, hand facts) imported via generated `lib/dossier-index.ts`, folded with the logbook into `components/Dossier.tsx` on /plane/[tail] and the plane JSON-LD. Review: `docs/dossiers.md`
- `lib/weekend-outlook.ts` — /weekend (B53): the last eight Saturdays and Sundays with data (no-data days skipped, today never counted), flew-days, average airborne minutes, busiest Pacific hours and roads by orbit time, Smokey-class tails only, folded from rollups (10 min cache, hour-keyed). Friday push (B55): opt-in `prefs.weekend` (toggle on /settings/alerts), `lib/push/weekend-push.ts` (window Fri 18:00-21:00 PT, copy, id `weekend-<date>`), `GET /api/cron/weekend-push` (CRON_SECRET; `?dry_run=1` previews) through `runAnnouncement` with an `audience` filter; helm launchd `scripts/helm-weekend/` fires it Fridays 18:02. /settings/alerts now reads stored prefs back via `GET /api/push/prefs?id=`
- `lib/agency-page.ts` — /agency/[slug] (B42): per-agency fleet (active first), 12 months of flights and hours, departure fields, roads worked, busiest hours, folded from rollups (10 min cache). Slugs, areas and the sourced aerial speed-enforcement status live in `lib/agencies.ts` (`agencyPath()`); linked from the plane Dossier and /program; in the sitemap
- `lib/drone-programs.ts` + `data/drone-programs.json` + `components/DronePrograms.tsx` — drone programs by agency (B41) on /agency/[slug] and /program cards: program, since, first-responder flights, sources, Atlas of Surveillance attribution (CC BY). `npm run drone-programs [-- --atlas <csv>]`. "drone" is allowed everywhere since 2026-12-05. Rules: `docs/drone-programs.md`
- `lib/uas.ts` + `components/UasStrip.tsx` — drones on ADS-B: snapshot `uas` holds category B6 rows from the regional circle (any operator); the home strip shows only when one is in range (`?mock=uas` off prod). `/help/drones` (`content/help-drones.md`) says why small agency drones never show (107.53, Remote ID is local)
- `lib/cameras.ts` + `data/cameras/{wa,or}.json` (`npm run cameras [-- --state OR] [--check|--from ov.json]`, Overpass; per-state query and bounds in `CAMERA_STATES`, merged and tagged with `state` in `lib/cameras-data.ts`; run on helm, the container proxy blocks it) — fixed cameras from OpenStreetMap (ODbL): plate readers (`surveillance:type=ALPR`, mostly DeFlock-mapped), speed (`highway=speed_camera`, enforcement maxspeed) and red-light (enforcement traffic_signals). `/cameras` page, `/api/cameras` GeoJSON, `components/CameraLayer.tsx` radar layer (off by default, Cameras pill under LAYERS, pref in `lib/camera-toggle.ts`). Ride mode: `lib/camera-callouts.ts` speaks speed and red-light cameras within half a mile ("Speed camera, a quarter mile ahead, facing you"; facing comes from the OSM `direction` tag via `parseDirections()`, which also draws view wedges on the radar from zoom 13, B48), CAMERAS ON/OFF button on the ride screen, off by default, shares the one-line-a-minute budget with bird callouts; plate readers are never called out. The callable list is kept on the phone (B57, `lib/camera-store.ts`, localStorage `ss_ride_cameras_v1`, stamped with the OSM fetch date, replaced when that date changes) so callouts work when `/api/cameras` cannot be reached; the service worker still never caches JSON. Ride summary (B50, `lib/ride-summary.ts`): folded in memory while riding, a sheet at STOP with ride time, miles, each Smokey-class bird's time up and closest approach (Pacific time), cameras passed when camera callouts were on; never sent or stored
- `lib/agency-watch/*` — agency announcements (B60): daily Vercel cron `/api/cron/agency-watch` reads WSP and WTSC WordPress REST plus county CivicPlus RSS (`sources.ts`; every registry agency is either read or in `NOT_WATCHED` with a reason, test-enforced), fixed rules in `extract.ts` pull dates, roads, counties, focus and whether the aircraft is named (no model), KV `agencywatch:items` / `agencywatch:status`; `getAnnouncedPatrols()` merges confidence-high feed entries into the hand-filled `data/announced-patrols.json` list (`lib/announced-patrols.ts`, file wins on the same source URL, `hide` drops feed ids, `SS_AGENCY_WATCH_PUBLISH=0` shows the file only); `GET /api/announced`. Rules, sources and what is not used (Waze, X, Facebook): `docs/agency-watch.md`
- `lib/stops/*` — traffic stops layer (B60c): daily Vercel cron `/api/cron/stops` reads Seattle Call Data and Everett Police Incidents (Socrata) for 90 days of officer-initiated traffic stops, folds them into ~450 m cells (`core.ts`, pure), KV `stops:v1`; `GET /api/stops`; radar `components/StopsLayer.tsx`, Traffic stops pill under LAYERS (off by default, `lib/stops-toggle.ts`). A city whose read fails keeps its cells. `docs/stops.md`
- `lib/registry-migrate.ts` + `/api/admin/migrate-taxonomy` — KV registry v3→v4 migration (GET = dry run, POST = apply, admin cookie)
- `lib/user-zones.ts` — rider-defined geofences (localStorage); managed at `/settings/zones`
- `lib/user-prefs.ts` — cookie-backed display prefs (12/24-hour, normal/high contrast, home state). The root layout must not read cookies (it would make every route dynamic): contrast and the 12-hour clock are applied by an inline pre-paint script in `app/layout.tsx` (`body[data-contrast]`, `html[data-hour12]`) and re-synced after a change by `components/ContrastSync.tsx` and `components/TimeFormatSync.tsx`. Pages render times with `components/Ts.tsx` (`<Ts ts style>`, `<Hour h>`), which ships both clocks and lets `app/globals.css` show one, so they never call `getTimeFormatPref()`; strings that cannot hold markup (aria-labels) keep the 24-hour default. The settings actions do not call `revalidatePath`: a cookie set in a Server Action already refreshes the current page, and `revalidatePath("/", "layout")` purged every ISR page and cached KV read on each tap. `lib/states.ts` — home-state table (B34a): code, name, centre, bounds, feeds, `populated`; Washington only is populated, the rest are "not lit yet" rows for B36; `parseHomeState()` reads the `ss_home_state` cookie and falls back to WA for anything unpopulated; picker in /settings (`components/HomeStateSetting.tsx`). Nothing reads it yet: B34b/B34c scope feeds and pages by it. Not the same as `lib/regions.ts` (camera presets inside WA)
- `lib/weather-core.ts` (pure METAR parse, station pick, line) + `lib/weather.ts` (aviationweather.gov raw METARs for KOLM, KBFI, KTIW, KPAE, `unstable_cache` 10 min, null on any failure) — home weather line under the hero (B03, `data-testid="weather-line"`) and `GET /api/weather` (204 when down). Observation only, never a prediction
- `lib/voice-mode.ts` — speechSynthesis readback toggle (foreground only)
- `lib/proximity-alert.ts` — foreground proximity pings when an alert-tier tail comes in: two tiers (B38, pure rules in `lib/proximity-tiers.ts`), heads-up at the outer ring, close at the inner, once each per pass; `ahead` and `near` earcons
- `lib/speed-warning.ts` — pure `evaluateWarning()` for N1a dryrun pipeline
- `lib/blog-core.ts` (pure: frontmatter, ordering, JSON-LD, Atom entries) + `lib/blog.ts` (reads `content/blog/YYYY-MM-DD-slug.md`) — `/blog`, `/blog/[slug]` (SSG), `/blog/[slug]/og`, `/blog/feed.xml`. Weekly posts: `npm run blog:weekly -- --week-ending YYYY-MM-DD [--dry-run] [--force]` (`scripts/blog-weekly.ts`, core in `lib/blog-weekly.ts`), reads public `/api/history`, merged PRs via `gh`, and the `## This week` pick in `docs/BACKLOG.md`. Screenshots and clips in posts: `npm run blog:media -- --post <slug> [--only <id>]` (`scripts/blog-media.ts`, pure core + step DSL in `lib/blog-media-core.ts`) reads `content/blog/media/<slug>.json`, writes `public/blog/media/<slug>/` (WebP + PNG, MP4 + WebM + poster, `manifest.json`), budget 1.5 MB per clip rendition and 12 MB per post; `![alt](/blog/media/<slug>/<id>.webp|.mp4 "caption")` renders a figure (clips via `components/BlogVideo.tsx`). Monthly data report draft (B44): `npm run blog:monthly -- --month YYYY-MM` (`scripts/blog-monthly.ts`, core in `lib/blog-monthly.ts`) writes `content/blog-drafts/<month>-monthly-report.md`, not published until a person moves it to `content/blog/`. Flow: `docs/BLOG.md`
- `lib/bots/*` — Telegram DM alerts (read aloud in-car), Discord `/smokey`, Bluesky autopost. Env-gated, 503 `not_configured` until set; `dispatchBots()` rides the push `waitUntil` in `lib/activity.ts`. Setup: `docs/bots.md`
- `lib/storage-keys.ts` — canonical KV key formatter (NX7 foundation; route all `tracks:*`/`spots:*`/`hotzones:*`/`flights:*` through this)
- `components/FilterPanel.tsx` — radar filter UI (extracted from HotZoneLayer P16); multi-select roles supported
- `app/(tabs)/` — main app routes (home, radar, flights, plane, settings, etc.; /dash and /activity redirect to /flights)
- `app/api/cron/` — scheduled refreshes (snapshot, hotzones, predictor)
- `public/sw.js` — service worker (push + minimal offline shell: `/offline`, hashed chunks, icons; never API JSON or HTML)
- `lib/seo/*` — SEO / GEO: `pageMeta()` (title, description, canonical, OG, Twitter in one call), JSON-LD builders + validator, registry-computed Key facts, llms.txt bodies, sitemap assembly, audit parsers. Routes: `app/sitemap.ts`, `app/robots.ts`, `app/llms.txt`, `app/llms-full.txt`. Weekly audit `npm run seo:audit`; how to add metadata for a new page: `docs/seo/PLAYBOOK.md`
- `app/embed` (framable status widget, only path with `frame-ancestors *`), `app/glance` (handlebar screen), `app/calendar.ics` (busy-window feed), `lib/ics.ts`, `lib/glance.ts`, `lib/embed.ts`

## Privacy posture

- No accounts. Rider-side state lives in localStorage (zones, dismissals,
  region pref, proximity threshold, voice mode) or cookies (time-format
  pref, contrast pref).
- The only server-side identifier is the push subscription endpoint —
  required by Web Push, treated as PII-equivalent in the schema.
- Telegram bot: chat id + filters only, keyed by a hash of the chat id
  (raw id inside the record). PII-equivalent, same footing as a push
  endpoint. `/stop` deletes it.
- Geolocation is browser-only, never persisted server-side.
- Speed data: device reports it, we do not display or store it.

## Operational notes

- OpenSky was removed 2026-11 (integration, backfill scripts and
  `OPENSKY_*` env vars). adsb.fi has no historical equivalent, so the
  track tank fills forward via the live feeds only. Stored points tagged
  `src: "os"` stay readable (`StoredFeedSrc` in `lib/types.ts`).
- History backfill: adsb.lol publishes a full daily archive
  (github.com/adsblol/globe_history_<year>, ODbL, ~3.5 GB/day, a few hours
  after the UTC day ends). `npm run backfill:adsblol -- --from D --to D
  [--write] [--merge]` rebuilds `tracks:*` for registry tails at the live
  30 s cadence; default writes only empty keys, `--merge` prepends points
  older than a key's first point. Used to restore 2026-10-14..11-18 after
  the 2026-11-19 KV overwrite (the store had no backups; push
  subscriptions re-register via `/api/push/resync`).
- Data sources: adsb.fi + adsb.lol merged by ICAO hex (#153),
  airplanes.live behind `SS_FEED_APL=1`. Track history is permanent:
  `tracks:*` daily keys have no TTL since 2026-11-18 (#149; the legacy
  35-day TTL was stripped).
- Snapshot cadence: the helm launchd pinger (`scripts/helm-pinger/`,
  #138) hits `/api/cron/refresh-snapshot` every 30s; the Vercel cron in
  `vercel.json` is daily only (Hobby). Liveness is the snapshot age:
  `/api/health` reports `snapshot_age_s` and `last_refresh_age_s`. The
  GitHub `heartbeat.yml` workflow (and `last_heartbeat_*` fields) was
  retired; it never had its KV secrets.
- Feed-down alerting (disabled with the rest of Actions since 2026-11-19, so
  nothing alerts on a dead feed today; `/api/health` and the beacon are the
  checks): `.github/workflows/feed-health.yml` (hourly) reads
  `/api/health` and opens one `infra-alert` issue when `ok` is false,
  `snapshot_age_s` > 600, `feeds.fi` is not ok, or `kv` is not ok, then
  closes it on recovery. Rules: `.github/scripts/feed-health.mjs`.
  `deploy-watchdog.yml` covers failed prod deploys.
- Vercel preview-scope env vars for VAPID + ADMIN_PASSCODE are
  intentionally empty — `vercel env pull` cannot decrypt sensitive
  vars from production. Generate fresh values manually if you need
  push to work in preview deploys.
- Static and ISR pages that read KV: the Upstash client uses `cache: "no-cache"` (`lib/cache.ts`), because Next 14 throws on any `no-store` fetch during static generation, even inside `unstable_cache`, and try/catch fallbacks then cached the fallback (ISR /help showed the seed registry). In a static or ISR page every KV read must go through `unstable_cache` (`getRegistryCached()`, `loadLedgerRows()`, `getDataSince()`); a direct read marks the route dynamic at build, and during ISR regeneration can break it. /about, /program, /agency/[slug] (all slugs prebuilt), /weekend, /data are ISR (10 min, 5 min while the registry cache is the shorter); /help hourly; /road, /road/[id], /near, /near/[town], /stats (all prebuilt, 5 min) and /wrap/[year] (10 min). A cached page must not render live state: /near/[town] passes no snapshot to `TownLive`, which shows its loading state until the client poll answers.
- KV key construction: route through `lib/storage-keys.ts` (`trackKey()`,
  `spotKey()`, `hotzonesCurrentKey()`, etc.) instead of inlining
  string literals like `\`tracks:\${tail}:\${date}\``. The default-region
  shape is byte-for-byte identical to the prior literals; the
  formatter is the only knob for future regional namespacing.
- ArmAlertsCallout returns null on iOS Safari (Notification API
  absent) — that's correct behavior; the IOSInstallPrompt handles
  riders in that path. The verify-prod assertion #9 was updated in
  P16 to recognize either rendered surface as a pass.

## Brand voice

See `lib/brand/` for tokens; see roadmap "Tradeoff conversations" section in
`docs/ROADMAP.md` for the dark-mode-only, no-light-mode, no-emoji decisions.
