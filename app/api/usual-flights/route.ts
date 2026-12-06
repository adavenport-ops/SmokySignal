// GET /api/usual-flights: median flight length per tail over the last 90
// days, with the count behind it (B63). { [tail]: { medianMin, n } }.
// Tails with fewer than three flights are left out.

import { loadUsualFlights } from "@/lib/rollup-read";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const usual = await loadUsualFlights();
    return Response.json(usual, {
      headers: { "cache-control": "public, s-maxage=3600, stale-while-revalidate=600" },
    });
  } catch {
    return Response.json({}, { headers: { "cache-control": "no-store" } });
  }
}
