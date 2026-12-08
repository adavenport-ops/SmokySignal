# Aircraft dossiers (B40)

Every aircraft page (`/plane/[tail]`) has a Dossier card: agency and unit,
type and year, where it takes off from, FAA registration dates, flights
and hours for the last three months, usual hours and roads, and two to
five facts, each with a source link. The same facts feed the page's
JSON-LD (`citation`, plus the aircraft's description and year built).

## Where it comes from

| Line | Source |
| --- | --- |
| Agency | `lib/agencies.ts` by the registry operator code |
| Unit, base on file | `data/wa-gov-aircraft.json` (hand-built list) |
| Type and year, owner, serial | the list, which copies the FAA registry |
| FAA registered, runs to | FAA releasable database MASTER file (`CERT ISSUE DATE`, `EXPIRATION DATE`) |
| Flies from | the aircraft's own takeoffs in the logbook: named only with 3 or more known departures and one field over half of them |
| Flights by month, usual hours, usual roads | the logbook (`lib/logbook.ts`), same numbers as the Logbook card |
| Facts | `data/dossiers/<tail>.json` |

## Build

```
npm run registry:state -- --state WA    # once, downloads the FAA file to ~/.cache/smokysignal/faa
npm run dossier                         # writes data/dossiers/*.json and lib/dossier-index.ts
npm run dossier -- --check              # validates, writes nothing
```

The script rebuilds its own facts (`"by": "script"`) on every run and
keeps hand facts (`"by": "hand"`) and the `reviewed` flag. A rebuild that
changes any script fact clears `reviewed`. Without the FAA file on hand
the registration dates keep their previous values.

## Review checklist

Before setting `"reviewed": true` on a file:

1. Open every source link. Each fact says no more than its source says.
2. Agency and aircraft only. No crew names, no pilots, deputies, troopers
   or officers, no home towns, no photos of people. The validator rejects
   the obvious words; the rest is on you.
3. Brand voice (design/BRAND.md §3): no exclamation marks, no emoji, none
   of the banned words. Owner names that carry one are not printed; the
   script says where it is registered instead.
4. Two to five facts. A hand fact needs an https source that a reader
   can open without an account.
5. If the base on file and "flies from" disagree, check the logbook
   departures before changing either.
6. Run `npm run dossier -- --check` and `npm test`.

Hand facts are the place for what the FAA cannot say: the program it
flies for, when the agency bought it, what it carries (FLIR, downlink),
with the agency page or a news report as the source.

## Hand facts log

Each run that adds hand facts records what it read and what it left out.
Files stay `"reviewed": false` until a person works the checklist above.

- 2026-12-07 (Monday run): one hand fact each on the seven WSP Aviation
  Section tails (N2446X, N305DK, N646JS, N823EG, N102LP, N305RC, N207HB),
  all from the Joint Transportation Committee's *WSP Cessna Fleet
  Evaluation* (November 2022, leg.wa.gov), which names N2446X and N305DK
  as the two 206s, N102LP as the 182 with the lowest airframe hours and
  N305RC as one of the two with the highest. Text checked against the PDF.
  Each of these files already held four script facts, so one hand fact
  fills it. Left for a later run: King County N422CT (the agency page
  lists Guardian One's equipment; its Medium post returns 403), Spokane
  N509DV and N509JS (Spokesman-Review and HeliHub read only through a
  summary, quotes not yet checked) and Pierce N9446P and N7561N
  (piercecountywa.gov returns 403 to scripts).
