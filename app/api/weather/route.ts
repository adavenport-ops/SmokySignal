// GET /api/weather: the home weather line (B03) as JSON. 200 with
// { line, station, obs_ms, source } or 204 when the source is down or stale.

import { getWeatherLine } from "@/lib/weather";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const w = await getWeatherLine();
  if (!w) return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  return Response.json(w, {
    headers: { "cache-control": "public, s-maxage=600, stale-while-revalidate=300" },
  });
}
