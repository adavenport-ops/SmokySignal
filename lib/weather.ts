// IO half of the home weather line (B03). Pulls the latest METARs for the
// Puget Sound fields from aviationweather.gov (NOAA, public, no key) and
// folds them with lib/weather-core.ts. The raw text is cached 10 min with
// unstable_cache (the home page is force-dynamic, so the fetch cache alone
// would not hold); a failed fetch throws, is not cached, and the line
// hides itself.

import { unstable_cache } from "next/cache";
import { WEATHER_STATIONS, parseMetar, pickStation, weatherLine, type Metar } from "./weather-core";

const SOURCE = "https://aviationweather.gov/api/data/metar";
const TIMEOUT_MS = 1_500;

export type WeatherRead = {
  line: string;
  station: string;
  /** Observation time, unix ms. */
  obs_ms: number;
  source: "aviationweather.gov";
};

async function fetchRaw(): Promise<string> {
  const r = await fetch(`${SOURCE}?ids=${WEATHER_STATIONS.join(",")}&format=raw`, {
    headers: { "user-agent": "smokysignal.app weather line" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`metar ${r.status}`);
  const text = await r.text();
  if (!text.trim()) throw new Error("metar empty");
  return text;
}

const cachedRaw = unstable_cache(fetchRaw, ["weather-metar-v1"], { revalidate: 600 });

export async function getWeatherLine(nowMs = Date.now()): Promise<WeatherRead | null> {
  try {
    const reports = (await cachedRaw())
      .split("\n")
      .map((l) => parseMetar(l, nowMs))
      .filter((m): m is Metar => m !== null);
    const m = pickStation(reports, nowMs);
    if (!m) return null;
    return { line: weatherLine(m), station: m.station, obs_ms: m.obsMs, source: "aviationweather.gov" };
  } catch {
    return null;
  }
}
