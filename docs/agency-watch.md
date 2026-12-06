# Agency watch (B60)

A daily read of what the agencies in `lib/agencies.ts` publish, to catch
announced emphasis patrols: dates, roads, counties, what they focus on, and
whether the release names the aircraft. Feed entries join the hand-filled
list in `data/announced-patrols.json` (B60, #269) through
`getAnnouncedPatrols()` (`lib/agency-watch/read.ts`), so they show wherever
that list shows (`components/AnnouncedPatrols.tsx` on `/weekend` and home),
and as JSON at `GET /api/announced`. `SS_AGENCY_WATCH_PUBLISH=0` hides the
feed entries and leaves the hand-filled ones.

## How it runs

- `GET /api/cron/agency-watch` (Bearer `CRON_SECRET`), Vercel cron daily at
  15:05 UTC (07:05 PST, 08:05 PDT). `?dry_run=1` reads and extracts without
  writing. Manual trigger from helm:
  `curl -H "Authorization: Bearer $(cat ~/.config/smokysignal/cron-secret)" "https://www.smokysignal.app/api/cron/agency-watch?dry_run=1"`
- `lib/agency-watch/run.ts` fetches every row of `WATCH_SOURCES`
  (`lib/agency-watch/sources.ts`), parses (`parse.ts`), extracts
  (`extract.ts`), merges (`store.ts`) into KV `agencywatch:items` and
  writes per-source health to `agencywatch:status`.
- A failed source keeps what it had; the error is in the status and in the
  cron response (`failed`).
- Cost: one function call and about ten small fetches a day. No model, no
  API key, nothing billed beyond the Hobby plan.

## Sources (checked 2026-12-06)

| Source | Agency | Shape |
| --- | --- | --- |
| wsp.wa.gov WordPress REST, 30 newest posts | WSP | `wp-json` |
| wtsc.wa.gov WordPress REST, 20 newest posts | Traffic Safety Commission | `wp-json` |
| Pierce, Snohomish, Spokane County news flash | county sheriffs | CivicPlus RSS |

Every other registry agency is in `NOT_WATCHED` with the reason (no feed,
FlashAlert email only, no traffic duty). Kootenai was read at first and
dropped on 2026-12-06: its county news feed was empty on the first prod run
and has no sheriff category. A test fails when a new registry
agency is in neither list.

Not used, on purpose:

- **Waze.** No public API for user reports. The Waze for Cities data feed
  is for approved partners under a data-sharing agreement, and reading the
  live map breaks its terms.
- **X, Facebook, Nextdoor.** Their terms bar automated reading without
  their paid or approved APIs. WSP is not on Bluesky (checked 2026-12-06).
- **FlashAlert** (Oregon agencies). Email subscription only; no feed.

## The rules

`extract.ts`, tested on real posts in `extract.test.ts`:

1. Announce words: "emphasis patrol", "traffic safety emphasis", "high
   visibility enforcement", "increased patrols", "DUI patrols", "Click It
   or Ticket". "With an emphasis on" alone does not count.
2. Dates: "July 20 through July 27", "Friday, Sept. 26, through Sunday",
   "April 6-13", "November 3rd and 4th", "beginning this week and
   continuing through Labor Day, Monday, September 7" (starts on the post
   date), "on Wednesday, November 26", "New Year's Eve". Year from the
   post; a December post about January rolls over. Ranges over four months
   are campaigns, not patrols, and are skipped.
3. A range that ended before the post went up is a results release:
   dropped, as is any title starting "Results".
4. Places: roads ("I-90", "SR 2", "State Routes 26 & 195", "Snoqualmie
   Pass"), mapped to `lib/corridor.ts` ids where we draw them; counties in
   front of "County"/"counties"; statewide only when agencies or patrols
   are "across the state" or a "statewide ... emphasis". In a statewide
   release a road counts only in a sentence about the patrol.
5. **high** = announce words + dates + a place: published. **review** =
   announce words, missing dates or place: kept in KV, shown in the cron
   response, never on the site.

## Fixing a reading by hand

`data/announced-patrols.json` (validated by `npm run patrols:check`):

- `hide`: feed ids (`feed-...`, as `/api/announced` shows them) to keep off
  the site (a misread).
- `patrols`: hand-filled entries. One with the same source URL as a feed
  entry replaces it, so the fix for a half-right reading is to write the
  entry by hand. Promote a `review` entry from the cron response the same
  way.

## Adding a source

Add a row to `WATCH_SOURCES` (WordPress sites: `/wp-json/wp/v2/posts`;
CivicPlus sites: `/RSSFeed.aspx?ModID=1&CID=All-newsflash.xml`), remove the
agency from `NOT_WATCHED`, run the tests, then a prod dry run from helm.
The build container's proxy blocks these hosts; check feeds from a browser.
