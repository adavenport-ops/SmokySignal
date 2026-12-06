# Announced patrols: where they come from

The State Patrol, the Traffic Safety Commission and some counties say ahead of time when they will put extra officers on a road: a holiday weekend, a rally, a college break, the July motorcycle safety emphasis. SmokySignal reads those releases once a day and shows the ones in the next seven days on the [weekend page](/weekend) and the home screen, and the last year of them on each [agency page](/program).

## What we read

- Washington State Patrol news releases (wsp.wa.gov)
- Washington Traffic Safety Commission releases (wtsc.wa.gov)
- Pierce, Snohomish and Spokane County news

Each of these publishes a public feed meant for exactly this. Agencies without a feed are listed in the [data notes](/api/announced) with the reason. Nothing here comes from a person's post or a tip line.

## How a release becomes an entry

Fixed rules, the same every day, no guessing model:

- It has to announce something: an emphasis patrol, high-visibility enforcement, increased patrols, DUI patrols.
- It needs dates. "November 20th through November 30th", "Friday, Sept. 26, through Sunday", "April 6-13" all read. A release about a patrol that already ended is a results release and is left out.
- It needs a place: a road, a county, or agencies across the whole state. Roads read as the sign does: SR 2 is US-2.
- We note what it focuses on (speed, impaired driving, motorcycles, trucks) and whether the release names the bird or its aviation unit.

A release with no dates or no place is held back rather than shown half right. Every entry links to the release it came from, so you can read the agency's own words.

Some entries are checked by hand, such as the Commercial Vehicle Division's fatigue patrols that list every date in one release. A hand-checked entry replaces whatever the rules read from the same release, and a rule that reads one wrong can be switched off for that entry.

## Traffic stops on the radar

Two cities publish where their officers made traffic stops, block by block: Seattle and Everett. Turn on **Traffic stops** under LAYERS on the [radar](/radar) to see the last 90 days, grouped into squares about 450 m across. Tap a circle for the count, the busiest hour and the latest date.

- Seattle: calls closed as a moving violation or school-zone enforcement, from the city's [Call Data](https://data.seattle.gov/Public-Safety/Call-Data/33kz-ixgy).
- Everett: traffic incidents an officer started, from the city's [incident data](https://data.everettwa.gov/d/f6vp-3svh).

Both cities publish a few days late and round each point to the block, so a circle says where stops have happened, not where anyone is now. City streets only. King County and the state open-data portal publish no stop locations that we found, and the State Patrol's freeway stops are not in either city's data.

## What we don't use, and why

- **Waze and Google Maps reports.** Drivers can report a speed trap in those apps, but neither offers a public feed of those reports. Waze shares its data only with approved city and state partners, and reading its live map breaks its terms.
- **X, Facebook and Nextdoor.** Many district accounts post there first. Those sites forbid automated reading without their own paid or approved access, so we don't.
- **Scanner audio.** Not ours to republish.

## What it is not

An announcement says where agencies plan to be. It does not say an officer is on a given mile right now, and a road with nothing announced is not a promise of anything. Ride the posted limit and treat this as context, the same as the flight log.
