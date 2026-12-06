// Traffic stops (B60c) for the radar layer: grid cells of officer-initiated
// traffic stops over the last 90 days in Seattle and Everett, from each
// city's open data. 204 until the first daily build.

import { NextResponse } from "next/server";
import { getStops } from "@/lib/stops/read";
import { STOP_CALL_TYPES, STOP_CITIES } from "@/lib/stops/core";

export const runtime = "nodejs";
export const revalidate = 3600;

export async function GET() {
  const doc = await getStops();
  if (!doc) return new NextResponse(null, { status: 204 });
  return NextResponse.json(
    {
      window_days: doc.window_days,
      built_at: doc.built_at,
      cities: STOP_CITIES.map((c) => ({
        id: c.id,
        name: c.name,
        source: c.source,
        bounds: c.bounds,
        rule:
          c.id === "seattle"
            ? `final call type ${STOP_CALL_TYPES.join(" or ")}`
            : "incident type TRAFFIC, received as officer-initiated",
        ...(doc.cities[c.id] ?? { ok: false, built_at: null, through: null, rows: 0 }),
      })),
      cells: doc.cells,
      note: "Where traffic stops happened, by block, days behind. Never where anyone is now.",
    },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
