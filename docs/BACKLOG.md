# SmokySignal backlog

A ranked, living list. The weekly job on helm reads it, and so do people.
Seeded 2026-11-18 from `docs/AUDIT-2026-11.md` plus the items the audit
named that are not built yet. Rank is rider value over cost; re-rank freely.

## How the weekly job uses this file

1. On its run, the job picks the highest-ranked item marked
   **One weekly run: yes** that is not blocked (no **Blocked:** line), and moves it under
   `## This week` (keep the whole item, fields and all).
2. It builds that item on a branch and opens a PR.
3. `npm run blog:weekly -- --week-ending YYYY-MM-DD` prints the first item
   under `## This week` as the post's "Feature of the week", using its
   **Blog line**. Leave `## This week` empty (only the placeholder line)
   when nothing was picked.
4. Once the PR merges, the job moves the item to `## Shipped` as one line:
   `- YYYY-MM-DD · B0x · Title · #PR`, newest at the top.

Item fields: id, title, **Route** (optional: the in-app path that shows
it, e.g. `/road/i-5`; the weekly post's screenshots are taken there),
**Why** (rider value), **Size** (S = one sitting,
M = a few days, L = a project), **One weekly run** (yes when it fits one
automated run end to end), **Files** (likely touched), **Acceptance**, and
**Blog line** (one sentence for the weekly post, brand voice: no emoji, no
exclamation marks, none of the voice-gate words).

## This week

_Nothing picked yet._

## Roadmap

`docs/PLAN-2027.md` holds the themes, personas and every planned feature
(P01 to P72) through June 2027, month by month. When fewer than six
unblocked one-run items remain below, a run expands the next P-items for the
current month into full items here and ranks them.

## Ranked

### B54 · Work-zone speed cameras
- **Route:** `/cameras`
- **Why:** WSDOT has run work-zone speed cameras on highways since April 2025 (first on I-5 near JBLM), and they move with the work. OSM cannot keep up; WSDOT publishes where they are.
- **Size:** S
- **One weekly run:** no
- **Blocked:** checked 2026-12-06: WSDOT publishes no location list, map or feed for work-zone cameras (program page, news releases, annual report); trailers move between job sites and enforce only with crews present. Unblocks if WSDOT or 511 starts publishing locations.
- **Files:** a new `lib/work-zone-cameras.ts`, `/cameras`, `components/CameraLayer.tsx`, `lib/camera-callouts.ts`
- **Acceptance:** current WSDOT work-zone camera locations shown on /cameras and the radar with source and date; Ride mode calls them out like speed cameras; stale data older than a week is hidden; tests.
- **Blog line:** Highway work-zone speed cameras are on the map now, from WSDOT's own list.

### B27 · Telegram go-live and locked-phone audio guide
- **Why:** The only path that speaks with the phone locked is a messaging app the phone reads aloud (iPhone Announce Notifications, CarPlay, Android Auto). The Telegram bot is built and waits for a token.
- **Size:** S
- **One weekly run:** yes
- **Blocked:** needs `TELEGRAM_BOT_TOKEN` in Vercel (Alex, via @BotFather)
- **Files:** `lib/bots/telegram*`, `docs/bots.md`, a new section on `/help/iphone`
- **Acceptance:** webhook registered, /start and /stop work on prod, a test alert arrives; help text explains turning on Announce Notifications for Telegram on iPhone and Android Auto; p14 claim for the bot status endpoint.
- **Blog line:** Want alerts read into your helmet with the phone locked: the Telegram bot does that now.

### B34b · Feeds per region
- **Size:** M
- **One weekly run:** yes
- **Blocked:** Alex, 2026-12-05: leave alone for now (changes how every snapshot tick reads feeds).
- **Acceptance:** each snapshot tick covers every enabled region within the B30 budget; the snapshot carries a region per aircraft; KV keys for non-WA regions go through regionPrefix; WA keys unchanged byte for byte; health reports per-region freshness.
- **Blog line:** Behind the scenes: the feeds can now watch more than one state at a time.

<!-- B56 to B67 and the idea pool below: brainstorm of 2026-12-06. Sources: an
Antigravity review of this repo (agy CLI, Gemini 4 Neon, marked AG), rider and
agency sources (WSP and WTSC releases, WSDOT APIs), and Claude (CC). Claims
about current code were checked against main at f2e2f44. -->

### B56 · Clock-face callouts and a heading-up pointer
- **Route:** `/glance`
- **Why:** "Three miles southeast" makes a rider do compass maths at 65 mph. "Smokey 4, eleven o'clock, four miles, closing" does not. Ride mode already knows the rider's heading for camera callouts (`headingFrom()` in `lib/camera-callouts.ts`) but bird callouts still say compass words (`compassWord()` in `lib/ride-callouts.ts`). (AG)
- **Size:** S
- **One weekly run:** yes
- **Files:** `lib/ride-callouts.ts`, `lib/glance.ts`, `lib/camera-callouts.ts` (read only), `app/glance/GlanceView.tsx`
- **Acceptance:** while moving (heading from 50 m or more of travel above 15 mph), callouts say clock positions ("at your six, opening"); slow, stopped or no fix falls back to compass words; /glance shows a pointer that turns with the rider's heading; heading is computed on the phone and never sent; node:test covers the clock maths and the jitter fallback.
- **Blog line:** Ride mode calls the bird by the clock now, eleven o'clock, four miles, the way you would say it to a riding partner.

### B57 · Dead-zone honesty: cached cameras in a dead zone
- **Route:** `/glance`
- **Why:** SR-410 past Greenwater, US-2 past Index and Hood Canal lose signal for half an hour. Ride mode now says so (B57a); the fixed-camera callouts still need the camera list in hand when the signal goes. (AG, sharpened)
- **Size:** S
- **One weekly run:** yes
- **Files:** `public/sw.js`, `lib/camera-callouts.ts`, `app/glance/GlanceView.tsx`
- **Acceptance:** with CAMERAS ON, the speed and red-light camera list is kept on the phone, stamped with its OSM fetch date, and callouts keep working offline; the cache is replaced when the dataset date changes; aircraft JSON is never cached; tested with the network off in dev.
- **Blog line:** Lose signal on a mountain road and the camera callouts keep working, while the sky is called unknown, not clear.

### B58 · Helmet-on brief: road filter, brief.say and a Bluetooth trigger
- **Route:** `/help/siri`
- **Why:** `/api/status.say` gives a bare count. Riders want one line with the road and the field weather, spoken the moment the helmet coms pair, phone in the jacket. A road slug is all that leaves the phone. (AG, CC)
- **Size:** S
- **One weekly run:** yes
- **Files:** `app/api/status.say/route.ts`, a new `app/api/brief.say/route.ts`, `lib/beacon.ts`, `lib/bots/spoken.ts`, `lib/corridor.ts`, `lib/weather.ts`, `content/help-siri.md`
- **Acceptance:** `?road=<corridor id>` on status.say counts only birds within 5 nm of that corridor and adds "one more up elsewhere" when true; `/api/brief.say` returns status, any circling line and field weather in under 160 characters, same stale rule; /help/siri gains a "When your coms connect" automation (Shortcuts Bluetooth trigger, Run Immediately) and the Android routine equivalent; p14 claim for brief.say.
- **Blog line:** Pair your helmet and your phone reads you the sky, your road and the field weather, without being asked.

### B59 · All-clear push when the last bird lands
- **Why:** Takeoffs push; landings do not, so a rider waiting one out keeps unlocking the phone. The landing diff exists (`lib/activity-diff.ts`) and the clear earcon already maps landed titles (`lib/earcon-core.ts`); `lib/push/dispatcher.ts` only sends takeoffs. (AG)
- **Size:** S
- **One weekly run:** yes
- **Files:** `lib/push/dispatcher.ts`, `lib/push/alert-copy.ts`, `lib/push/types.ts`, `lib/airports.ts`, `components/AlertsSettings.tsx`
- **Acceptance:** opt-in toggle on /settings/alerts; fires once when the last matching bird lands, only when the last fix was descending or within 3 nm of a field (`inferArrival`), otherwise stays silent; replaces the takeoff notification by tag; legacy prefs unchanged; node:test for the landing rule.
- **Blog line:** Opt in and you get one more ping when the last bird is down, so you can leave the phone in your pocket.

### B60 · Announced emphasis patrols
- **Route:** `/weekend`
- **Why:** WSP and the Traffic Safety Commission announce emphasis patrols ahead of time, with dates, roads and sometimes the aviation unit, including a statewide motorcycle safety emphasis each July. It is public, sourced and aimed at riders, and nothing on the site shows it. (CC)
- **Size:** M
- **One weekly run:** yes (slice 1: the data file and display; the fetch comes after)
- **Files:** a new `data/announced-patrols.json`, a new `lib/announced-patrols.ts`, `lib/weekend-outlook.ts`, `app/(tabs)/weekend/page.tsx`, home hero area
- **Acceptance:** each entry has agency, title, start and end dates, roads or counties, aircraft named yes or no, and the source URL; /weekend and home show any entry live in the next 7 days with its source; expired entries drop off; a check script validates the file; later slice: a helm job reads the WSP and WTSC press feeds (the container proxy blocks both) and drafts entries for a person to approve.
- **Blog line:** When WSP announces an emphasis patrol, it shows on the weekend page with the dates and the release it came from.

### B61 · Helmet audio check and tones-only mode
- **Route:** `/settings`
- **Why:** Mesh intercoms clip the first half second of audio, longer than the 180 ms gap in `EARCON_SPEECH_GAP_MS`, and group riders want tones without speech over the intercom. Riders also need a way to hear a test before pulling out. (AG, CC)
- **Size:** S
- **One weekly run:** yes
- **Files:** `lib/earcon-core.ts`, `lib/earcon.ts`, `lib/voice-mode.ts`, `app/(tabs)/settings/page.tsx`
- **Acceptance:** a Helmet audio block: wake lead 0 to 1,000 ms, tones-only toggle (distinct tones for up, near, camera, clear, unknown), local voices only and speech rate 0.85 to 1.15; a 5-second countdown test that plays the earcon and one line; all stored in localStorage; defaults unchanged.
- **Blog line:** Tune the alert sound to your intercom, or run tones only, and test it in the driveway before you go.

### B62 · Warm-up note: transponder lit on the ramp
- **Why:** A Smokey powers up and taxis 5 to 12 minutes before it leaves the ground. Ground rows arrive today (`alt_baro === "ground"` in `lib/adsb.ts`) and are folded into airborne false. A calm "warming up at Olympia" note is an early heads-up. (AG)
- **Size:** S
- **One weekly run:** yes
- **Files:** `lib/adsb.ts`, `lib/types.ts`, `lib/airports.ts`, `lib/status.ts`, `components/Glanceable.tsx`
- **Acceptance:** a ground row on a known field with ground speed of 4 kt or more on two ticks shows a "warming up" line; it never flips SMOKEY UP, never pushes and never starts a track; run-ups in place stay silent; fixture tests. Risk to check first: how often the aggregators see ground rows at KOLM and the other bases at all.
- **Blog line:** When a Smokey starts taxiing, the home screen says so before it is in the air.

### B63 · Time aloft and a heading-home cue
- **Why:** "Aloft 2 h 08, usually 2 h 10" and "descending toward Olympia" tell a rider whether a bird just launched or is wrapping up. Flight starts live in memory today and reset on a cold start. (AG, CC)
- **Size:** M
- **One weekly run:** no
- **Files:** `lib/activity-diff.ts`, `lib/track-point.ts`, `lib/airports.ts`, `lib/rollup-read.ts`, `lib/circling.ts`, `components/Glanceable.tsx`
- **Acceptance:** live cards show time aloft from the flight's first point today and the tail's median flight length with its sample count; a sustained descent (300 fpm or more) tracking within 25 degrees of its home field shows "heading home"; never an estimated landing time, never a status downgrade while airborne; circling pages add the usual orbit length for that road.
- **Blog line:** Each bird now shows how long it has been up, what is usual for it, and when it turns for home.

### B64 · Camera files for Garmin and other sat-navs
- **Route:** `/cameras`
- **Why:** Plenty of touring and ADV riders run a Zumo, TomTom or Beeline and keep the phone off the bars. A dated GPX and Garmin POI file of the WA and OR speed and red-light cameras puts the data on that hardware with no account. (AG)
- **Size:** S
- **One weekly run:** yes
- **Files:** `lib/cameras.ts`, `lib/cameras-data.ts`, a new `app/cameras/export/route.ts`, `app/(tabs)/cameras/page.tsx`
- **Acceptance:** GPX and Garmin CSV downloads per state with the OSM fetch date in the filename and metadata and the ODbL notice inside each file; plate readers left out; hot zones, if offered, are a separate file with a different symbol; p14 claim for the download.
- **Blog line:** Speed and red-light cameras now download as a file for your Garmin or TomTom, dated and attributed.

### B65 · Field weather decoded and a pass strip
- **Route:** `/weekend`
- **Why:** "KBFI 1,200 OVC 3SM BR" means nothing to most riders. A VFR, MVFR, IFR or LIFR badge from the ceiling and visibility we already parse, a plain decode of the four fields, Stampede Pass weather, and pass status for the Cascade crossings are real pre-ride context. (AG, CC)
- **Size:** S
- **One weekly run:** yes
- **Note:** pass status needs a free WSDOT Traveler API access code (Alex registers with an email, same code as B67); ship the weather parts first and add passes when the code is in Vercel.
- **Files:** `lib/weather-core.ts`, `lib/weather.ts`, `app/api/weather/route.ts`, `app/(tabs)/weekend/page.tsx`, `app/(tabs)/road/[id]/page.tsx`
- **Acceptance:** flight-category badge and a tap-to-decode line on home; KSMP added; with the code, open, closed and restrictions for Snoqualmie, Stevens, White, Chinook, Cayuse and the SR-20 passes on /weekend and the matching road pages; observation only, fails silent behind the existing cache.
- **Blog line:** The weather line now says plainly whether the fields are clear or socked in, and which passes are open.

### B66 · Position uncertainty ring for MLAT and late fixes
- **Route:** `/radar`
- **Why:** Some rotor tails show by multilateration, which can jump a mile or more. `lib/track-point.ts` already captures the MLAT flag, containment radius and fix age, and nothing uses them, so a jump can fire a false "close" ping. (AG)
- **Size:** S
- **One weekly run:** yes
- **Files:** `lib/track-point.ts`, `lib/adsb.ts`, `components/RadarMap.tsx`, `lib/proximity-tiers.ts`
- **Acceptance:** a dashed ring only when the fix is MLAT, the containment radius is 500 m or more, or the fix is 20 s old or more (MLAT with no radius draws 1 nm); the card says "est."; proximity tiers widen their hysteresis for those fixes; clean ADS-B targets unchanged.
- **Blog line:** When a position is a rough estimate, the radar draws it as one, and the proximity ping waits for a better fix.

### B67 · Why it might be circling: WSDOT incidents nearby
- **Route:** `/circling`
- **Why:** A bird orbiting over a collision or a closure is not working traffic. WSDOT publishes highway alerts with locations; showing "near a reported collision on I-5 at milepost 110, per WSDOT" cuts false alarms and explains the sky. (CC)
- **Size:** M
- **One weekly run:** yes
- **Blocked:** needs a free WSDOT Traveler API access code in Vercel (`WSDOT_ACCESS_CODE`; Alex registers with an email)
- **Files:** a new `lib/wsdot-alerts.ts`, `lib/circling.ts`, `lib/circling-server.ts`, `app/(tabs)/circling/page.tsx`
- **Acceptance:** highway alerts cached 5 minutes, fail silent; a circling item within 1 nm of an open alert shows the alert line with WSDOT as the source; wording says near, never because; tests with recorded alert fixtures.
- **Blog line:** When a bird circles near a reported crash or closure, the circling page says so, with WSDOT as the source.

### B34c · Region-scoped history, hot zones, forecast and alerts
- **Size:** M
- **One weekly run:** yes
- **Acceptance:** /, /radar, /forecast, /stats and push alerts read the rider's home state; a state switcher; WA unchanged; p14 claims for one non-WA region on a preview deploy.
- **Blog line:** Each state gets its own sky: hot zones, history, forecast and alerts.

### B43 · National map and every-state pages
- **Why:** The goal is every state. Once tracking is by tail (B30) and registries are pulled (B31), each state can show its active aircraft without a hand-built region.
- **Route:** `/states`
- **Size:** M
- **One weekly run:** yes
- **Files:** a new `app/(tabs)/states/page.tsx`, `app/(tabs)/state/[st]/page.tsx`, `lib/seo/*`
- **Acceptance:** a national map of active police aircraft; one page per state (active fleet, agencies, aerial enforcement status with sources, drone programs); a state with none says so plainly; sitemap and llms.txt updated.
- **Blog line:** All 50 states are on the map now, each with its own page.

### B32 · Research check: confirm the next states
- **Why:** The 2026-11 research (`docs/research/us-police-aircraft-2026-11.md`) is mostly secondary sources. Confirm before building: who flies, how often, and whether they broadcast.
- **Size:** S
- **One weekly run:** yes
- **Files:** `docs/research/`
- **Acceptance:** run the B31 pipeline for OR, ID, CO, OH, MO, MN, FL; sample the live feeds by hex for 7 days; a table of tails found, hours airborne and share hidden (LADD or PIA); a recommended launch order.
- **Blog line:** We checked which states' patrol aircraft actually fly and broadcast, before promising any.
- **Note (2026-11-23, #203 review):** the 22 ID USDA Forest Service "FIRE & AVIATION" rows classify as `natural_resources`, which `lib/seed.ts` maps to mission `unknown`; map them to wildfire before any state loader is wired in.

### B33 · Infra check before more states
- **Why:** More states means more KV, more requests per tick and more push fan-out on a Vercel Hobby plan and one helm pinger.
- **Size:** S
- **One weekly run:** yes
- **Files:** `docs/ops/`, `lib/feed-budget.ts`
- **Acceptance:** projected KV size, requests per day per feed, function invocations and push volume for 1, 3 and 8 states; the point at which Vercel Pro or a second pinger is needed; Upstash daily backup confirmed on.
- **Blog line:** Behind the scenes: sizing the plumbing before the map gets bigger.

### B34 · Region model: states as first-class
- **Why:** Everything assumes one region. States need their own home view, hot zones, history, forecast and alerts, without breaking Washington URLs.
- **Size:** L (split into B34a to B34c)
- **One weekly run:** no
- **Files:** `lib/storage-keys.ts` (regionPrefix exists), `lib/feeds/region.ts`, `lib/hotzones.ts`, `lib/history*.ts`, `lib/forecast*.ts`, `lib/push/*`
- **Acceptance:** see B34a to B34c.
- **Blog line:** SmokySignal can hold more than one state now.

### B35 · Oregon and Idaho launch
- **Why:** Riders cross the Columbia and the Idaho line all season, and those fleets already show up as mutual aid.
- **Route:** `/state/or`
- **Size:** M
- **One weekly run:** yes
- **Blocked:** needs B34a to B34c and the B32 check
- **Acceptance:** OR and ID registries reviewed and loaded; both selectable; state landing pages with sourced facts; SEO and llms.txt updated; blog post.
- **Blog line:** Oregon and Idaho are on the map now, with their own skies and alerts.

### B37 · State landing pages and SEO
- **Why:** Riders search "aircraft speed enforcement [state]". Each state should have a page that answers it with sourced facts.
- **Route:** `/state/<st>`
- **Size:** S each
- **One weekly run:** yes
- **Blocked:** needs B34a
- **Files:** a new `app/(tabs)/state/[st]/page.tsx`, `lib/seo/*`, `app/sitemap.ts`
- **Acceptance:** per state: status of aerial enforcement with sources, fleet table, where signs are posted when known, link to the live view; JSON-LD; in the sitemap; SEO audit with 0 P0.
- **Blog line:** Every state we cover gets a plain page on how its patrol uses aircraft, with sources.

### B36 · Next state launches (one per run)
- **Why:** Ranked by the 2026-11 research: Colorado, Ohio, Missouri, Minnesota, Florida, then Pennsylvania, South Dakota and Nebraska. All run active aerial speed programs; the order is set by B32's numbers.
- **Route:** `/state/<st>`
- **Size:** M each
- **One weekly run:** yes (one state per run)
- **Blocked:** needs B35 shipped
- **Acceptance:** per state: registry reviewed, region config, landing page, sitemap, llms.txt facts, IndexNow, blog paragraph; nothing launches with fewer than 3 confirmed police aircraft broadcasting.
- **Blog line:** [State] is live: its patrol aircraft, hot roads and alerts.

### B01 · Corridor push alerts
- **Why:** Riders care about their road, not the whole state. "Smokey up over SR-512" beats "Smokey up somewhere in WA".
- **Size:** M
- **One weekly run:** no (push prefs schema, dispatcher matching and the alerts UI)
- **Files:** `lib/push/types.ts`, `lib/push/validate.ts`, `lib/push/dispatcher.ts`, `lib/corridor.ts`, `app/(tabs)/settings/alerts/page.tsx`, `components/AlertsSettings.tsx`
- **Acceptance:** a rider can pick one or more corridors in /settings/alerts; a takeoff or a pass within 2 nm of a picked corridor pushes, others do not; legacy prefs without corridors behave as before; node:test covers matching and validation.
- **Blog line:** Alerts can follow your road now: pick I-5 or SR-167 and you only hear about the bird over it.

### B04 · Signature moment: bird-up takeover
- **Why:** The moment Smokey goes up should read across a parking lot: full-bleed orange edge, a 96 px readout, a needle toward the bird.
- **Size:** S
- **One weekly run:** yes
- **Files:** `components/Glanceable.tsx`, `components/StatusPill.tsx`, a new `components/BirdUpTakeover.tsx`, `lib/tokens.ts` (read only)
- **Acceptance:** shows for 8 s on an up transition while the page is visible, then settles to the normal hero; respects reduced motion; orange only on up; verified with `?mock=up` in dev.
- **Blog line:** When the bird goes up, the home screen says so edge to edge, then gets out of the way.

### B05 · Signature moment: radar sweep
- **Why:** An idle map looks frozen. A slow CB-radio sweep says the receiver is live without adding noise.
- **Size:** S
- **One weekly run:** yes, once B02 has landed (radar files)
- **Files:** `components/RadarMap.tsx` (one overlay layer), `lib/radar-zoom.ts`
- **Acceptance:** a faint sweep every 8 s when nothing is up and the tab is visible; off under reduced motion; never orange; no extra network requests.
- **Blog line:** The radar sweeps now when the sky is quiet, so you can tell it is listening.

### B06 · Accessibility v2
- **Why:** A live status sentence for screen readers, reduced motion everywhere, and large-text layouts that hold together for riders who need them.
- **Size:** M
- **One weekly run:** no
- **Files:** `components/Glanceable.tsx`, `components/StatusPill.tsx`, `app/globals.css`, `tests/visual/specs/a11y.spec.ts`
- **Acceptance:** an `aria-live="polite"` status sentence on home and /glance; all motion honours prefers-reduced-motion; 200 % text zoom has no clipped controls on the five tabs; axe clean.
- **Blog line:** The status now reads itself to screen readers, and the app holds together at double text size.

### B07 · Route loading and error states
- **Why:** A blank screen on a bad connection reads as "all clear". Riders need "no signal, last update 14:02" instead.
- **Size:** S
- **One weekly run:** yes
- **Files:** new `app/(tabs)/loading.tsx`, `app/(tabs)/error.tsx`, `app/(tabs)/radar/loading.tsx`, `components/FreshnessLabel.tsx`
- **Acceptance:** each tab shows a skeleton while loading and a calm error with retry; the error never shows an up or clear state; verified by throttling in dev.
- **Blog line:** Lose signal mid-ride and the app says so plainly, with the time of the last good read.

### B08 · Ride check
- **Why:** "What flew over my route last Sunday?" without the route ever leaving the phone.
- **Size:** M
- **One weekly run:** no
- **Files:** a new `app/(tabs)/ride/page.tsx`, `lib/ride-check.ts` (pure, on device), `GET /api/history` (read only)
- **Acceptance:** a rider draws or picks a route from corridors; matching happens in the browser against /api/history; nothing about the route is sent or stored; history framing only.
- **Blog line:** Ride check lays your route over what flew, and the route never leaves your phone.

### B10 · Desktop ops console
- **Why:** At 1280 px and up the app is still a stretched phone. A roster, a central map and a radio-log ticker use the room.
- **Size:** L
- **One weekly run:** no
- **Files:** `app/(tabs)/page.tsx`, a new `components/OpsConsole.tsx`, `components/ActivityFeed.tsx`
- **Acceptance:** at ≥ 1280 px home shows a fleet roster with uptime sparklines, the live map, a mono event ticker and a 24 h timeline strip; phones unchanged.
- **Blog line:** On a big screen, home is an ops console now: roster, map and a running radio log.

### B11 · Shared aircraft poller and CDN caching
- **Why:** Every open tab polls on its own. One shared poller and proper `s-maxage` cut load and keep a busy Saturday fast.
- **Size:** M
- **One weekly run:** no
- **Files:** a new `lib/hooks/useAircraft.ts`, `components/DashShell.tsx`, `components/RadarShell.tsx`, `app/api/aircraft/route.ts`, `app/api/activity/route.ts`
- **Acceptance:** one poll per tab, paused when hidden; healthy aircraft and activity responses carry `s-maxage`; degraded stays `no-store`; p14 #22 still passes.
- **Blog line:** The app asks the server for aircraft once per tab now, and pauses when you look away.

### B13 · Rotorcraft debounce tuning
- **Why:** Rotor tails working low over hills drop in and out more than fixed-wing. A per-class debounce stops the odd split flight.
- **Size:** S
- **One weekly run:** yes
- **Files:** `lib/activity-diff.ts`, `lib/flights.ts`, `lib/mission.ts` (`isRotorcraftModel`), `lib/activity-diff.test.ts`
- **Acceptance:** rotor tails get a longer landing debounce (start at 5 min) and session gap; fixed-wing unchanged; a replay of a week of rotor tracks shows fewer split sessions.
- **Blog line:** Rotor flights that duck behind a ridge stay one flight now instead of two.

### B14 · Telegram send queue
- **Why:** The bot sends inside the snapshot request today. A queue survives a burst of takeoffs and Telegram's rate limits.
- **Size:** M
- **One weekly run:** no (needs the bot switched on to test end to end)
- **Files:** `lib/bots/telegram.ts`, `lib/bots/dispatch.ts`, `lib/storage-keys.ts`, a new cron or the helm pinger
- **Acceptance:** sends go to a KV list and drain at 25 msg/s with retry on 429; a burst of 500 subscribers delivers within a minute; no duplicate per (chat, tail) cooldown.
- **Blog line:** Telegram alerts queue up now, so a busy morning reaches everyone, in order.

### B15 · Medevac tails research
- **Why:** Air ambulances are tracked but thinly labelled. Riders should see Medevac, not Unconfirmed, on a patient run.
- **Size:** S
- **One weekly run:** yes
- **Files:** `data/wa-gov-aircraft.json`, `lib/seed.ts`, `docs/registry-research-2026-11.md`
- **Acceptance:** Airlift Northwest, Life Flight and MultiCare tails sourced from the FAA registry plus an operator page, mission `medevac`, confidence marked; registry migration dry run clean.
- **Blog line:** Air ambulances now carry their own Medevac label, sourced, so nobody mistakes a patient run for the bird.

### B16 · Idaho State Police recheck
- **Why:** The ISP record near the border is tentative. A mutual-aid tail flips the pill inside WA, so it has to be right.
- **Size:** S
- **One weekly run:** yes
- **Files:** `data/wa-gov-aircraft.json`, `lib/seed.ts`, `docs/registry-research-2026-11.md`
- **Acceptance:** each ISP tail is confirmed or dropped with a source; scope stays `mutual_aid`; registry migration dry run clean.
- **Blog line:** We rechecked the Idaho side of the border fleet, tail by tail, with sources.

### B17 · Next.js 15 upgrade
- **Why:** Closes the remaining RSC and Server Action advisories and keeps the stack supported.
- **Size:** L
- **One weekly run:** no
- **Files:** `package.json`, `lib/user-prefs.ts`, `lib/admin-auth.ts`, every page taking `params` or calling `cookies()`
- **Acceptance:** Next 15.5 plus React 19; async `cookies()` and Promise params everywhere; `npx next build`, `npm test` and the p14 audit pass. Then maplibre 6 and web-push 4 as separate PRs.
- **Blog line:** Under the hood: a framework upgrade, faster pages and fewer security advisories, nothing to relearn.

### B18 · Softer first-visit alerts card (#71)
- **Why:** The opt-in card asks before a new visitor knows the app is for them.
- **Size:** S
- **One weekly run:** yes
- **Files:** `components/ArmAlertsCallout.tsx`, `components/AlertsOptInCard.tsx`, `app/(tabs)/page.tsx`
- **Acceptance:** first visit shows a one-line "Get a ping when Smokey goes up" link instead of the card; the card appears from the second visit or after a tap; closes #71.
- **Blog line:** First-time visitors see the sky first and the alerts pitch second.

### Idea pool (2026-12-06, not ranked)

One line each; expand into a full item before building. AG = Antigravity, CC = Claude.

- Rain lock and pause on /glance: swallow wet taps, hold to unlock; PAUSE keeps the ride summary and releases GPS and wake lock for a fuel stop or ferry (AG)
- Intercom button control: Media Session handlers in Ride mode so next track reads the status and previous repeats the last line; spike first, iOS may drop focus when music plays (AG)
- School-zone and posted-speed context on cameras from OSM `maxspeed` and zone tags; context only, never suppresses a callout (AG)
- FAA TFR layer: wildfire, stadium and VIP flight restrictions on /radar with the NOTAM source, fail silent (AG)
- Observed callsigns and squawks on live cards and dossiers, as transponder facts with a neutral note (AG)
- Ride presets on the phone (Commute, Backroads, Touring) with a URL-fragment share, never sent over HTTP (AG)
- Relay corridor filters and a "pattern started" event for club channels; overlaps B01 (AG)
- Night dim and eco polling on /glance: red or amber on black, 45 s polls while clear, back to 15 s the moment a bird is up (AG)
- Weather hold line: "ceiling 700 ft at Olympia; on days like this the birds flew 2 of 41", from an IEM METAR backfill on helm (CC)
- Season log on the phone: ride summaries folded across rides ("41 rides, Smokey up on 12"), never sent (CC)

## Shipped

<!-- The weekly job prepends one line per shipped item: - YYYY-MM-DD · B0x · Title · #PR -->
- 2026-12-06 · B12 · Key indexes replace the Redis SCANs · #254
- 2026-12-06 · B02 · Radar key and coverage gaps layer · #252
- 2026-12-05 · B03 · Weather line: one-line field ceiling, visibility and wind under the hero · #251
- 2026-12-05 · B29 · Flight split audit: a receiver gap no longer splits a flight · #249
- 2026-12-06 · B55 · Friday weekend push · #246
- 2026-12-06 · B53 · Weekend outlook · #244
- 2026-12-06 · B50 · Ride summary at STOP: what was up, how close, cameras passed, on the phone only · #240
- 2026-12-06 · B52 · Road pages say how long since Smokey last worked them · #238
- 2026-12-06 · B51 · Oregon fixed cameras: 725 points, Portland included · #236
- 2026-12-06 · B49 · Fixed cameras near each road, by stretch, on road pages · #235
- 2026-12-06 · B48 · Camera direction cones on the radar, facing you or away in Ride mode · #234
- 2026-12-06 · B38 · Proximity tiers: a heads-up in the area, a closer call when near · #233
- 2026-12-05 · B34a · Home state picker: Washington is the default and the only state lit · #232
- 2026-12-05 · B44 · Monthly data report: draft generator for who flew, how much and where · #231
- 2026-12-05 · B41 · Drone programs on agency pages, sourced, Atlas of Surveillance attributed · #227
- 2026-12-05 · B42 · Agency pages: fleet, monthly activity, where it flies, speed status with source · #226
- 2026-12-05 · B40 · Aircraft dossiers: agency, base, type, activity and sourced facts on every plane page · #225
- 2026-12-05 · B47 · MCP server, slice 1: status, aircraft, what_flew_over at /mcp · #224
- 2026-12-05 · B26 · Spoken callouts while riding: distance, direction, clear · #223
- 2026-12-05 · B25 · Ride mode: one tap for screen on, voice on, glance view · #222
- 2026-12-04 · B46 · Flight narratives: a written account on every flight page · #221
- 2026-12-04 · B28 · Nightly archive reconcile (helm job; install pending) · #220
- 2026-12-04 · B39 · Activity status: idle tails step back on /aircraft · #219
- 2026-12-04 · B45 · "Hey Siri, is Smokey up" Shortcut and /api/status.say · #217
- 2026-12-02 · B30a · adsb.fi circle to the v3 endpoint · #213
- 2026-11-30 · B24 · Lock-screen alert copy · #210
- 2026-11-30 · B30 · Multi-state spike: track by tail list, home-region circle (ADR) · #209
- 2026-11-25 · B23 · Alert earcon before voice · #205
- 2026-11-23 · B31 · State registry pipeline (WA, OR, ID pulled; `npm run registry:state`) · #203
- 2026-11-23 · B22 · iPhone setup page · #202
- 2026-11-21 · B21 · Alerts-reset nudge · #200
- 2026-11-21 · B20 · Speed warning range setting · #199
- 2026-11-19 · B19 · Desktop layout for plane and flight pages · #186
- 2026-11-19 · B09 · Neighbourhood pages · #183
