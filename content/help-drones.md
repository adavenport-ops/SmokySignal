# Drones: what we can and can't see

SmokySignal watches aircraft that broadcast ADS-B. Most sheriff's office and patrol drones don't, so they don't show up on the map. Here is why, and what we do show.

## Small drones don't broadcast ADS-B

ADS-B is the radio broadcast planes and helicopters send about once a second: position, altitude, speed. It is what every antenna on the [antenna page](/help/antenna) hears.

Drones under 55 lb fly under the FAA's small drone rules, which bar them from transmitting ADS-B Out unless the FAA authorises it (14 CFR 107.53). That is on purpose: thousands of small drones beaconing on 1090 MHz would drown out the airliners. So the quadcopters agencies fly over a crash scene or a search are invisible to every ADS-B network, ours included.

## Remote ID is local only

Since 2024 most registered drones must send Remote ID (14 CFR Part 89): a short-range Bluetooth or Wi-Fi beacon with a serial number, position, altitude and the operator's location.

- It carries only a few hundred metres, sometimes a little more. There is no public network collecting it the way adsb.fi and adsb.lol collect ADS-B.
- It names a serial number, not an agency. A sheriff's drone and a wedding photographer's drone look the same.
- The rule lets the FAA authorise exceptions, so an agency drone may not send it at all.

A phone app or a small receiver can pick up Remote ID nearby. It can tell you a drone is overhead. It can't tell you whose it is.

## What SmokySignal does show

Every few seconds we read every aircraft the networks hear over the state. Each one carries a category, and one category is "unmanned aerial vehicle". When an aircraft in that category is in range, the home page shows it, with its registration or callsign, altitude and speed.

Those are large drones flying with a transponder: federal border and test programmes, military, research. Not the small ones. We show what the broadcast says and nothing more; we don't guess who is flying it.

## Agency drone programs

Each [agency page](/program) lists whether that agency runs a drone program, since when, and whether it sends drones to 911 calls, with sources. That is a record of programs, not live positions.
