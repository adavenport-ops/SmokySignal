// The radar's key (B02, #75): what each mark on /radar means. Pure, so
// the LAYERS panel renders it and a test pins the copy and colours to
// the layers that actually draw them.

import { AIRCRAFT_COLORS } from "./brand/aircraft-glyphs";
import { KIND_COLOR } from "./cameras";
import { heatGradientCss, type RadarPalette } from "./radar-palettes";
import { SS_TOKENS } from "./tokens";

export type LegendSwatch =
  | { kind: "glyph"; fill: string; stroke: string | null }
  | { kind: "line"; color: string; dashed?: boolean }
  | { kind: "gradient"; css: string }
  | { kind: "dot"; color: string; halo?: string }
  | { kind: "ring"; color: string; dashed?: boolean; fill?: string }
  | { kind: "dots"; colors: string[] };

export type LegendEntry = { id: string; label: string; detail: string; swatch: LegendSwatch };

/** Grey used by the coverage-gap layer. Never alert orange. */
export const COVERAGE_COLOR = SS_TOKENS.fg2;

/** Fuchsia used by the Seattle traffic-stops layer (B60c). Clear of alert orange and the camera colours. */
export const STOPS_COLOR = "#E879F9";

export function radarLegend(p: RadarPalette): LegendEntry[] {
  return [
    {
      id: "alert",
      label: "Smokey or patrol",
      detail: "White glyph, orange ring. Up now.",
      swatch: { kind: "glyph", fill: AIRCRAFT_COLORS.ALERT_FILL, stroke: AIRCRAFT_COLORS.ALERT_STROKE },
    },
    {
      id: "muted",
      label: "Rescue or transport",
      detail: "Grey glyph. Up, no alert.",
      swatch: { kind: "glyph", fill: AIRCRAFT_COLORS.MUTED_FILL, stroke: null },
    },
    {
      id: "trail",
      label: "Live trail",
      detail: "Where a bird has been in the last few minutes.",
      swatch: { kind: "line", color: "#FFFFFF" },
    },
    {
      id: "heat",
      label: "Hot zones",
      detail: "30 days of time aloft. Brighter means more.",
      swatch: { kind: "gradient", css: heatGradientCss(p) },
    },
    {
      id: "routes",
      label: "Flight paths",
      detail: "30 days of tracks, one thread per flight.",
      swatch: { kind: "line", color: p.route.color },
    },
    {
      id: "you",
      label: "You",
      detail: "Your position. Never leaves the phone.",
      swatch: { kind: "dot", color: SS_TOKENS.sky, halo: SS_TOKENS.sky },
    },
    {
      id: "zones",
      label: "Your zones",
      detail: "Circles you drew with +.",
      swatch: { kind: "ring", color: SS_TOKENS.sky, dashed: true, fill: SS_TOKENS.sky },
    },
    {
      id: "rings",
      label: "Rings",
      detail: "5, 10 and 15 mi from you.",
      swatch: { kind: "line", color: SS_TOKENS.fg1, dashed: true },
    },
    {
      id: "cameras",
      label: "Cameras",
      detail: "Plate reader, speed, red light.",
      swatch: { kind: "dots", colors: [KIND_COLOR.alpr, KIND_COLOR.speed, KIND_COLOR.red_light] },
    },
    {
      id: "coverage",
      label: "Coverage gaps",
      detail: "Low flights often drop off here. Quiet can mean unseen.",
      swatch: { kind: "ring", color: COVERAGE_COLOR, fill: COVERAGE_COLOR },
    },
    {
      id: "stops",
      label: "Traffic stops",
      detail: "Seattle and Everett streets, 90 days of traffic stops. Days old.",
      swatch: { kind: "ring", color: STOPS_COLOR, fill: STOPS_COLOR },
    },
  ];
}

export type CoverageCellLike = { id: string; lat: number; lon: number; count: number; tails: string[] };

/** Coverage cells as GeoJSON points for the radar layer. Drops junk rows. */
export function coverageGeoJson(cells: ReadonlyArray<CoverageCellLike>): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
  for (const c of cells) {
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon) || !(c.count > 0)) continue;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [c.lon, c.lat] },
      properties: { id: c.id, count: c.count, tails: c.tails.length },
    });
  }
  return { type: "FeatureCollection", features };
}

/** One line for a tapped coverage cell. */
export function coverageCellLine(count: number, tails: number, days: number): string {
  const times = count === 1 ? "once" : `${count} times`;
  const birds = tails === 1 ? "1 aircraft" : `${tails} aircraft`;
  return `Contact lost here ${times} in ${days} days (${birds}). Quiet here can mean unseen.`;
}
