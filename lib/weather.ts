// IO half of the home weather line (B03). Pulls the latest METARs for the
// Puget Sound fields from aviationweather.gov (NOAA, public, no key) and
// folds them with lib/weather-core.ts. The raw text is cached 10 min with
// unstable_cache (the home page is force-dynamic, so the fetch cache alone
// would not hold); a failed fetch throws, is not cached, the line hides
// itself, and this instance leaves the source alone for a minute.

import { unstable_cache } from "next/cache";
import { PASS_STATIONS, WEATHER_STATIONS, decodeMetar, newestFor, flightCategory, parseMetar, pickStation, weatherLine, type FlightCategory, type Metar } from "./weather-core";

const SOURCE = "https://aviationweather.gov/api/data/metar";
const TIMEOUT_MS = 2_000;
/** After a failed fetch this instance skips the source for a minute, so an outage costs a render nothing. */
const FAIL_BACKOFF_MS = 60_000;
let failedUntil = 0;

export type WeatherRead = {
  line: string;
  station: string;
  /** FAA flight category (B65). */
  category: FlightCategory;
  /** Plain-English decode of the report (B65). */
  decoded: string;
  /** Observation time, unix ms. */
  obs_ms: number;
  source: "aviationweather.gov";
};

async function fetchRaw(): Promise<string> {
  const r = await fetch(`${SOURCE}?ids=${[...WEATHER_STATIONS, ...PASS_STATIONS].join(",")}&format=raw`, {
    headers: { "user-agent": "smokysignal.app weather line" },
    // no-cache, not no-store: a no-store fetch throws during static generation
    // even inside unstable_cache, and /weekend (ISR) reads the pass line.
    cache: "no-cache",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`metar ${r.status}`);
  const text = await r.text();
  if (!text.trim()) throw new Error("metar empty");
  return text;
}

const cachedRaw = unstable_cache(fetchRaw, ["weather-metar-v2"], { revalidate: 600 });

async function readReports(nowMs: number): Promise<Metar[] | null> {
  if (Date.now() < failedUntil) return null;
  try {
    return (await cachedRaw())
      .split("\n")
      .map((l) => parseMetar(l, nowMs))
      .filter((m): m is Metar => m !== null);
  } catch {
    failedUntil = Date.now() + FAIL_BACKOFF_MS;
    return null;
  }
}

/** Latest usable METAR for the line's station pick, or null on any failure. */
export async function getWeatherMetar(nowMs = Date.now()): Promise<Metar | null> {
  const reports = await readReports(nowMs);
  return reports ? pickStation(reports, nowMs) : null;
}

/** Stampede Pass (KSMP) decoded, for /weekend and the I-90 road page (B65). Null when down or stale. */
export async function getPassWeather(nowMs = Date.now()): Promise<{ line: string; decoded: string; category: FlightCategory; obs_ms: number } | null> {
  const reports = await readReports(nowMs);
  const m = reports ? newestFor(reports, "KSMP", nowMs) : null;
  if (!m) return null;
  return { line: weatherLine(m), decoded: decodeMetar(m), category: flightCategory(m), obs_ms: m.obsMs };
}

export async function getWeatherLine(nowMs = Date.now()): Promise<WeatherRead | null> {
  const m = await getWeatherMetar(nowMs);
  if (!m) return null;
  return {
    line: weatherLine(m),
    station: m.station,
    category: flightCategory(m),
    decoded: decodeMetar(m),
    obs_ms: m.obsMs,
    source: "aviationweather.gov",
  };
}
