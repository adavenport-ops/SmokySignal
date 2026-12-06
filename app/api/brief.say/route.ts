// Helmet-on brief (B58). One short paragraph for a phone to read when
// helmet coms pair: status (or ?road=<corridor id>), any Smokey circling,
// then field weather, trimmed to fit BRIEF_MAX_CHARS. Same stale rule and
// cache as /api/status.say. See /help/siri.

import { beaconResponse } from "@/lib/beacon-route";
import { circlingSentence, spokenWeather } from "@/lib/brief";
import { getCirclingNow } from "@/lib/circling-server";
import { getWeatherMetar } from "@/lib/weather";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function extras() {
  const [circ, metar] = await Promise.all([
    getCirclingNow().catch(() => null),
    getWeatherMetar().catch(() => null),
  ]);
  return {
    circling: circ ? circlingSentence(circ.patterns) : null,
    weather: metar ? spokenWeather(metar) : null,
  };
}

export async function GET(req: Request) {
  return beaconResponse(req, "brief", extras);
}
