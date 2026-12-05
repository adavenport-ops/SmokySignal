import { NextResponse } from "next/server";
import { CAMERAS } from "@/lib/cameras-data";
import { camerasGeoJson } from "@/lib/cameras";

// Static GeoJSON of fixed cameras for the radar layer (lib/cameras.ts).
// OSM data, ODbL 1.0: the attribution rides along in the body.
export const dynamic = "force-static";

export function GET() {
  return NextResponse.json(
    {
      ...camerasGeoJson(CAMERAS.cameras),
      fetched: CAMERAS.fetched,
      osm_base: CAMERAS.osm_base,
      attribution: `© ${CAMERAS.source.name}, ${CAMERAS.source.license}`,
    },
    { headers: { "cache-control": "public, max-age=3600, s-maxage=86400" } },
  );
}
