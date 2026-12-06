"use client";

// Traffic stops on the radar (B60c): ~450 m cells of officer-initiated
// traffic stops over the last 90 days in Seattle and Everett, from each
// city's open data (lib/stops/ via /api/stops). Fuchsia, never
// alert orange: it says where stops have happened, not that anything is up.
// Off by default; the LAYERS panel toggles it (lib/stops-toggle.ts).
// Fetched the first time it turns on.

import { useEffect, useRef, useState } from "react";
import type { Map as MaplibreMap, MapGeoJSONFeature, MapMouseEvent } from "maplibre-gl";
import { SS_TOKENS } from "@/lib/tokens";
import { attachWhenReady } from "@/lib/map-attach";
import { LAYER_VISIBILITY_EVENT } from "@/lib/camera-toggle";
import { STOPS_VISIBLE_KEY, readStopsVisible } from "@/lib/stops-toggle";
import { STOPS_COLOR } from "@/lib/radar-legend";
import { stopCellLine, stopCity, stopsGeoJson, type StopCell } from "@/lib/stops/core";

const SOURCE_ID = "traffic-stops";
const LAYER_ID = "traffic-stops-circle";

type Picked = { city: string; count: number; last: string; peak: number };

export function StopsLayer({ map, suppressed = false }: { map: MaplibreMap | null; suppressed?: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [data, setData] = useState<GeoJSON.FeatureCollection | null>(null);
  const [days, setDays] = useState(90);
  const [through, setThrough] = useState<Record<string, string | null>>({});
  const [picked, setPicked] = useState<Picked | null>(null);
  const visibleRef = useRef(false);
  visibleRef.current = enabled && !suppressed;

  useEffect(() => {
    if (typeof window === "undefined") return;
    setEnabled(readStopsVisible());
    const onVis = (e: Event) => {
      const d = (e as CustomEvent<{ key: string; enabled: boolean }>).detail;
      if (d?.key === STOPS_VISIBLE_KEY) setEnabled(d.enabled);
    };
    window.addEventListener(LAYER_VISIBILITY_EVENT, onVis);
    return () => window.removeEventListener(LAYER_VISIBILITY_EVENT, onVis);
  }, []);

  useEffect(() => {
    if (!enabled || data) return;
    let dead = false;
    fetch("/api/stops")
      .then((r) => (r.status === 200 ? r.json() : null))
      .then((j: { window_days?: number; cities?: { id: string; through?: string | null }[]; cells?: StopCell[] } | null) => {
        if (dead || !j) return;
        setData(stopsGeoJson(j.cells ?? []));
        if (typeof j.window_days === "number") setDays(j.window_days);
        setThrough(Object.fromEntries((j.cities ?? []).map((c) => [c.id, c.through ?? null])));
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [enabled, data]);

  useEffect(() => {
    if (!map || !data) return;
    const attach = () => {
      const beforeId = map.getLayer("aircraft") ? "aircraft" : undefined;
      if (!map.getSource(SOURCE_ID)) map.addSource(SOURCE_ID, { type: "geojson", data });
      map.addLayer(
        {
          id: LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          layout: { visibility: visibleRef.current ? "visible" : "none" },
          paint: {
            "circle-color": STOPS_COLOR,
            "circle-opacity": ["interpolate", ["linear"], ["get", "count"], 1, 0.12, 20, 0.35],
            "circle-stroke-color": STOPS_COLOR,
            "circle-stroke-opacity": 0.6,
            "circle-stroke-width": 1,
            // Square-root size so one busy arterial does not swallow the city.
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              9,
              ["min", 8, ["+", 1.5, ["*", 0.6, ["sqrt", ["get", "count"]]]]],
              14,
              ["min", 28, ["+", 5, ["*", 2, ["sqrt", ["get", "count"]]]]],
            ],
          },
        },
        beforeId,
      );
      map.getContainer().setAttribute("data-stops-cells", String(data.features.length));
    };
    const stop = attachWhenReady(map, {
      done: () => !!map.getLayer(LAYER_ID),
      attach,
      layers: [LAYER_ID],
      sources: [SOURCE_ID],
    });
    const onClick = (e: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
      if (map.queryRenderedFeatures(e.point, { layers: ["aircraft"] }).length > 0) return;
      const p = e.features?.[0]?.properties as { city?: string; count?: number; last?: string; peak?: number } | undefined;
      if (p?.count) setPicked({ city: String(p.city ?? ""), count: Number(p.count), last: String(p.last ?? ""), peak: Number(p.peak ?? 0) });
    };
    const onEnter = () => (map.getCanvas().style.cursor = "pointer");
    const onLeave = () => (map.getCanvas().style.cursor = "");
    map.on("click", LAYER_ID, onClick);
    map.on("mouseenter", LAYER_ID, onEnter);
    map.on("mouseleave", LAYER_ID, onLeave);
    return () => {
      stop();
      map.off("click", LAYER_ID, onClick);
      map.off("mouseenter", LAYER_ID, onEnter);
      map.off("mouseleave", LAYER_ID, onLeave);
      try {
        if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
        if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      } catch {
        /* map torn down */
      }
    };
  }, [map, data]);

  useEffect(() => {
    if (!map) return;
    try {
      if (map.getLayer(LAYER_ID)) {
        map.setLayoutProperty(LAYER_ID, "visibility", enabled && !suppressed ? "visible" : "none");
      }
    } catch {
      /* not attached */
    }
    if (!enabled || suppressed) setPicked(null);
  }, [map, enabled, suppressed, data]);

  if (!enabled || suppressed || !picked) return null;
  const city = stopCity(picked.city);
  const asOf = through[picked.city];
  return (
    <div
      data-testid="stops-card"
      role="dialog"
      aria-label="Traffic stops"
      className="ss-mono"
      style={{
        position: "absolute",
        left: 12,
        right: 12,
        bottom: "calc(150px + var(--ss-install-prompt-h, 0px))",
        maxWidth: 360,
        zIndex: 14,
        padding: "10px 12px",
        borderRadius: 12,
        background: "rgba(11,13,16,0.94)",
        border: `.5px solid ${SS_TOKENS.hairline2}`,
        fontSize: 12.5,
        color: SS_TOKENS.fg0,
        display: "flex",
        gap: 8,
        alignItems: "flex-start",
        justifyContent: "space-between",
      }}
    >
      <span>
        {stopCellLine(picked, days)}
        <span style={{ display: "block", marginTop: 4, color: SS_TOKENS.fg1, fontSize: 12 }}>
          {city ? `${city.name} city streets only.` : ""}
          {asOf ? ` Data through ${asOf}.` : ""} Where stops happened, not where anyone is.{" "}
          {city ? (
            <a href={city.source.url} target="_blank" rel="noopener noreferrer" style={{ color: SS_TOKENS.fg1, textDecoration: "underline" }}>
              City data
            </a>
          ) : null}
        </span>
      </span>
      <button
        type="button"
        onClick={() => setPicked(null)}
        aria-label="Close"
        style={{ minWidth: 44, minHeight: 44, margin: "-12px -12px -12px 0", background: "none", border: 0, color: SS_TOKENS.fg1, cursor: "pointer" }}
      >
        ×
      </button>
    </div>
  );
}
