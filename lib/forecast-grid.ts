// Cached 7x24 forecast grid. getForecastGrid (lib/predictor.ts) reads and
// parses the last 500 activity events from KV on every call; the home
// page did that on every render, after its other reads had finished.
// Every page goes through this one cache, so /forecast and the home
// context line share an entry. Scripts keep calling getForecastGrid
// directly (unstable_cache needs the Next.js runtime).

import { unstable_cache } from "next/cache";
import { getForecastGrid, type ForecastGrid } from "./predictor";

export const FORECAST_GRID_REVALIDATE_S = 300;

const cachedGrid = unstable_cache(
  async (tails: string[] | null): Promise<ForecastGrid> =>
    getForecastGrid({ tails: tails ? new Set(tails) : null }),
  ["forecast-grid-v2"],
  { revalidate: FORECAST_GRID_REVALIDATE_S },
);

/** Same filter in any order hits the same cache entry. */
export function getForecastGridCached(
  tails?: ReadonlySet<string> | null,
): Promise<ForecastGrid> {
  return cachedGrid(tails ? [...tails].sort() : null);
}
