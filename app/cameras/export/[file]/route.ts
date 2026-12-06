// Camera files for sat-navs (B64): /cameras/export/wa.gpx, wa.csv, or.gpx,
// or.csv. Built at deploy from the committed camera files; the download
// name carries the OSM fetch date (lib/camera-export.ts).

import { CAMERA_FILES } from "@/lib/cameras-data";
import { CAMERA_STATES, type CameraState } from "@/lib/cameras";
import { EXPORT_FORMATS, camerasGarminCsv, camerasGpx, exportFilename, parseExportSlug } from "@/lib/camera-export";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return (Object.keys(CAMERA_STATES) as CameraState[]).flatMap((st) =>
    EXPORT_FORMATS.map((fmt) => ({ file: `${st.toLowerCase()}.${fmt}` })),
  );
}

export function GET(_req: Request, { params }: { params: { file: string } }) {
  const p = parseExportSlug(params.file);
  if (!p) return new Response("Not found", { status: 404 });
  const file = CAMERA_FILES[p.state];
  const body = p.fmt === "gpx" ? camerasGpx(p.state, file) : camerasGarminCsv(p.state, file);
  return new Response(body, {
    headers: {
      "content-type": p.fmt === "gpx" ? "application/gpx+xml; charset=utf-8" : "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${exportFilename(p.state, file, p.fmt)}"`,
      "cache-control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
