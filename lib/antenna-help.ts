// The "Raise an antenna" page (/help/antenna). Pure and client-safe.
// Coverage holes are receiver holes: a low bird over a ridge drops off
// until someone nearby hears it. This page asks riders and radio people
// to put up a receiver and feed the two networks SmokySignal reads.

export const ANTENNA_HELP_PATH = "/help/antenna";

export const ANTENNA_HELP_TITLE = "Raise an antenna: fill the coverage gaps";

export const ANTENNA_HELP_DESCRIPTION =
  "Put up a small ADS-B receiver and feed adsb.fi and adsb.lol. Every new antenna near a road fills a gap where low flights drop off the map. About an evening and the price of a tank of gas.";

/** The networks SmokySignal reads (lib/feeds). The page tells feeders to send to both. */
export const FEED_NETWORKS = ["adsb.fi", "adsb.lol"] as const;
