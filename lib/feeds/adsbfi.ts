// adsb.fi open data adapter.
//
// Endpoint: GET https://opendata.adsb.fi/api/v3/lat/{lat}/lon/{lon}/dist/{nm}
// (radius up to 250 nm). The v2 circle (/api/v2/lat/...) answered in a
// different envelope and is deprecated in the README; moved 2026-12-02 (B30a).
// Terms (github.com/adsbfi/opendata, checked 2026-11-18): personal,
// non-commercial use; public endpoints limited to 1 request per second;
// cite adsb.fi with a link to its home page. Repeated 4xx/429 responses
// count toward a temporary IP block, so failures are not retried here.
//
// v3 envelope: `ac` rows and `now` in epoch milliseconds, the same shape as
// adsb.lol. The old v2 circle used `aircraft` and seconds; an `aircraft`
// envelope now throws (FeedPayloadError) rather than reading as an empty sky.

import type { NormalizedAc } from "../types";
import { feedSignal, fetchFeedJson } from "./http";
import { normalizeReadsb } from "./readsb";
import { radiusSegment, type Region } from "./region";

export const ADSBFI_TIMEOUT_MS = 4000;

export function adsbFiUrl(region: Region): string {
  return `https://opendata.adsb.fi/api/v3/lat/${region.lat}/lon/${region.lon}/dist/${radiusSegment(region)}`;
}

export function normalizeAdsbFi(body: unknown, fetchedAtMs: number): NormalizedAc[] {
  return normalizeReadsb(body, "ac", "fi", fetchedAtMs);
}

export async function fetchAdsbFi(
  region: Region,
  budget?: AbortSignal,
): Promise<NormalizedAc[]> {
  const t = Date.now();
  const body = await fetchFeedJson(
    "fi",
    adsbFiUrl(region),
    feedSignal(ADSBFI_TIMEOUT_MS, budget),
  );
  return normalizeAdsbFi(body, t);
}
