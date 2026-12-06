# Raise an antenna

SmokySignal hears what the public ADS-B networks hear. Over flat water and the I-5 corridor that is plenty. Behind ridges, down river valleys and over the passes, a bird working low drops off until a receiver somewhere gets line of sight again. Those gaps show up as drop-outs on the [road pages](/road), and the only fix is more antennas.

One receiver on a roof near a road you ride fills a gap for every rider. It costs about the price of a tank of gas and an evening.

## What you need

- A 1090 MHz USB receiver with a built-in filter. The common hobby sticks sold for ADS-B are fine.
- A 1090 MHz antenna. A quarter-wave whip works; an outdoor collinear on a mast works much better. Height and a clear view of the horizon beat everything else.
- A Raspberry Pi 4 or 5, or any small Linux box that stays on.
- Short, good coax. Every metre of thin cable costs range.

## Set it up

The easiest path is the [adsb.im](https://adsb.im) image: flash it to an SD card, boot the Pi, open its web page and follow the prompts.

1. Enter your location and antenna height. Round your position if you like; a few hundred metres off does not hurt.
2. Turn on feeding to **adsb.fi** and **adsb.lol**. Those are the two networks SmokySignal reads. Add any others you like.
3. Leave MLAT on. It places aircraft that don't send a position, which several of the birds we track don't.
4. Save and reboot.

Already run a receiver for another site? Add adsb.fi and adsb.lol as extra feeds. Most feeder software, ultrafeeder included, takes one line each.

## Check it is feeding

- The adsb.im page shows each feed as connected.
- Open the local map on the Pi. You should see traffic within a few minutes.
- adsb.lol gives feeders an API key once the station has fed for a couple of weeks. If you build tools of your own, that is your key.

## Privacy

Feeding shares what your antenna hears, not you. Your station's position is used for MLAT timing. Most feeder software can hide your site from public MLAT maps; turn that on if you'd rather not show up.

## Where it helps most

High ground above the roads you ride, river valleys, the peninsulas and the passes. If a road or town page shows drop-outs near you, you are in the right place.

Questions: **feedback@smokysignal.app**. Back to [Help](/help).
