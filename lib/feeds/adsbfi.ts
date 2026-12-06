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
import { hexListUrls, normalizeHexes } from "./hex-list";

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

// ─── Registry hex list (B34b) ────────────────────────────────────────────
//
// The circle only sees what is within 250 nm of central Washington. A
// registry tail working Oregon, Montana or a ferry flight is invisible to
// it. Unless SS_FEED_HEXLIST=0, the adsb.fi leg also asks for the registry
// tails the circle did not return, as one comma list (ADR
// docs/adr/ADR-multi-state-tracking.md). adsb.fi allows 1 request per
// second, so the list waits until ADSBFI_LIST_SPACING_MS after the circle
// went out. A list failure never fails the circle: the tick keeps the
// circle rows and the list is retried next tick.

export const ADSBFI_LIST_SPACING_MS = 1100;

/** On by default since step 2; SS_FEED_HEXLIST=0 is the kill switch. */
export function hexListEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.SS_FEED_HEXLIST !== "0";
}

/** Registry hexes the circle did not return, normalized. */
export function missingHexes(fleetHexes: readonly string[], circleRows: readonly NormalizedAc[]): string[] {
  const have = new Set(circleRows.map((r) => r.hex.toLowerCase()));
  return normalizeHexes(fleetHexes).filter((h) => !have.has(h));
}

export type FiListResult = { rows: NormalizedAc[]; asked: number; found: number; error?: string };

export type FiListDeps = {
  fetchJson: (url: string, signal: AbortSignal) => Promise<unknown>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

const defaultListDeps: FiListDeps = {
  fetchJson: (url, signal) => fetchFeedJson("fi", url, signal),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
};

/** One pass of the hex list for `missing` (already normalized). A failure
 *  is returned as `error`, never thrown, so the caller keeps its circle. */
export async function fetchFiHexList(
  missing: readonly string[],
  budget?: AbortSignal,
  depsIn: Partial<FiListDeps> = {},
): Promise<FiListResult> {
  const deps = { ...defaultListDeps, ...depsIn };
  if (missing.length === 0) return { rows: [], asked: 0, found: 0 };
  const rows: NormalizedAc[] = [];
  try {
    for (const url of hexListUrls("fi", missing)) {
      const t = deps.now();
      const body = await deps.fetchJson(url, feedSignal(ADSBFI_TIMEOUT_MS, budget));
      rows.push(...normalizeAdsbFi(body, t));
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn("[adsbfi] hex list failed, keeping circle rows:", msg);
    return { rows: [], asked: missing.length, found: 0, error: msg.slice(0, 120) };
  }
  const want = new Set(missing);
  const extra = rows.filter((r) => want.has(r.hex.toLowerCase()));
  return { rows: extra, asked: missing.length, found: extra.length };
}

/**
 * Fold a hex-list result fetched on an earlier tick into this tick's
 * circle. Only rows for tails the circle still misses are added, so a tail
 * that has come back inside the circle is never doubled or held "away".
 * `asked` is this tick's missing count; `found` counts what was added.
 */
export function mergeListRows(
  circle: readonly NormalizedAc[],
  missing: readonly string[],
  earlier: FiListResult | null,
): { rows: NormalizedAc[]; list: FiListResult } {
  const want = new Set(missing);
  const extra = (earlier?.rows ?? []).filter((r) => want.has(r.hex.toLowerCase()));
  return {
    rows: [...circle, ...extra],
    list: {
      rows: extra,
      asked: missing.length,
      found: extra.length,
      ...(earlier?.error && missing.length > 0 ? { error: earlier.error } : {}),
    },
  };
}

/**
 * Circle, then (flag on) the list for whatever the circle missed, inline:
 * waits out the spacing, so it takes over a second. The snapshot uses the
 * background path in lib/fi-list-cache.ts instead; scripts use this one.
 */
export async function fetchAdsbFiWithList(
  region: Region,
  fleetHexes: readonly string[],
  budget?: AbortSignal,
  opts: { enabled?: boolean; deps?: Partial<FiListDeps> } = {},
): Promise<{ rows: NormalizedAc[]; list: FiListResult | null }> {
  const deps = { ...defaultListDeps, ...opts.deps };
  const started = deps.now();
  const circle = await fetchAdsbFi(region, budget);
  const enabled = opts.enabled ?? hexListEnabled();
  if (!enabled) return { rows: circle, list: null };
  const missing = missingHexes(fleetHexes, circle);
  if (missing.length === 0) return { rows: circle, list: { rows: [], asked: 0, found: 0 } };
  const wait = started + ADSBFI_LIST_SPACING_MS - deps.now();
  if (wait > 0) await deps.sleep(wait);
  const list = await fetchFiHexList(missing, budget, deps);
  return { rows: [...circle, ...list.rows], list };
}
