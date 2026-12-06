// Camera files for sat-navs (B64). Pure: turns one state's committed
// camera file into GPX 1.1 or a Garmin POI Loader CSV. Speed and
// red-light cameras only; plate readers are left out (a sat-nav alert for
// them would be noise, and riders asked for the ones that ticket).
// Every file carries the OSM fetch date and the ODbL notice.

import { CAMERA_STATES, KIND_ONE, type Camera, type CameraFile, type CameraKind, type CameraState } from "./cameras";

export type ExportFormat = "gpx" | "csv";
export const EXPORT_KINDS: readonly CameraKind[] = ["speed", "red_light"];
export const EXPORT_FORMATS: readonly ExportFormat[] = ["gpx", "csv"];

export function exportCameras(file: CameraFile): Camera[] {
  return file.cameras.filter((c) => EXPORT_KINDS.includes(c.kind));
}

/** "smokysignal-cameras-wa-2026-12-05.gpx" */
export function exportFilename(state: CameraState, file: CameraFile, fmt: ExportFormat): string {
  return `smokysignal-cameras-${state.toLowerCase()}-${file.fetched.slice(0, 10)}.${fmt}`;
}

/** Served path, e.g. /cameras/export/wa.gpx */
export function exportPath(state: CameraState, fmt: ExportFormat): string {
  return `/cameras/export/${state.toLowerCase()}.${fmt}`;
}

export function parseExportSlug(slug: string): { state: CameraState; fmt: ExportFormat } | null {
  const m = /^(wa|or)\.(gpx|csv)$/.exec(slug.toLowerCase());
  if (!m) return null;
  return { state: m[1]!.toUpperCase() as CameraState, fmt: m[2] as ExportFormat };
}

function notice(file: CameraFile): string {
  return `Data © ${file.source.name}, ${file.source.license} (${file.source.license_url}). OSM copy as of ${
    (file.osm_base ?? file.fetched).slice(0, 10)
  }. Fetched ${file.fetched.slice(0, 10)} by smokysignal.app. Locations are as mapped; check signs.`;
}

const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function waypointName(c: Camera): string {
  return c.kind === "speed" ? "Speed camera" : "Red-light camera";
}

function waypointDesc(c: Camera): string {
  return [c.operator, c.direction ? `facing ${c.direction}` : null, `OSM ${c.id}`].filter(Boolean).join(" · ");
}

export function camerasGpx(state: CameraState, file: CameraFile): string {
  const cams = exportCameras(file);
  const name = `${CAMERA_STATES[state].name} speed and red-light cameras`;
  const wpts = cams
    .map(
      (c) =>
        `  <wpt lat="${c.lat.toFixed(6)}" lon="${c.lon.toFixed(6)}">\n    <name>${xml(waypointName(c))}</name>\n    <desc>${xml(
          waypointDesc(c),
        )}</desc>\n    <sym>${c.kind === "speed" ? "Speed Camera" : "Traffic Light"}</sym>\n    <type>${KIND_ONE[c.kind]}</type>\n  </wpt>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="smokysignal.app" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${xml(name)}</name>
    <desc>${xml(notice(file))}</desc>
    <copyright author="${xml(file.source.name)}">
      <license>${xml(file.source.license_url)}</license>
    </copyright>
    <link href="https://smokysignal.app/cameras"><text>SmokySignal cameras</text></link>
    <time>${file.fetched}</time>
  </metadata>
${wpts}
</gpx>
`;
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * Garmin POI Loader CSV: lon,lat,name,comment, no header and no comment
 * lines (POI Loader has no documented comment syntax). The date and the
 * ODbL notice ride in every row's comment, short enough for a sat-nav.
 */
export function camerasGarminCsv(_state: CameraState, file: CameraFile): string {
  const tag = `© OSM contributors ODbL ${(file.osm_base ?? file.fetched).slice(0, 10)}`;
  const rows = exportCameras(file).map((c) =>
    [c.lon.toFixed(6), c.lat.toFixed(6), csvCell(waypointName(c)), csvCell([waypointDesc(c), tag].join(" · "))].join(","),
  );
  return rows.join("\r\n") + "\r\n";
}
