"use client";

// Coverage gaps on the radar (B02): grid cells where a tail's track ended
// mid-air in the last 30 days (lib/coverage.ts via /api/coverage). Grey,
// never alert orange: it says "quiet here can mean unseen", not "up".
// Off by default; the LAYERS panel toggles it (lib/coverage-toggle.ts).
// Fetched the first time it turns on.

import { useEffect, useRef, useState } from "react";
import type { Map as MaplibreMap, MapGeoJSONFeature, MapMouseEvent } from "maplibre-gl";
import { SS_TOKENS } from "@/lib/tokens";
import { attachWhenReady } from "@/lib/map-attach";
import { LAYER_VISIBILITY_EVENT } from "@/lib/camera-toggle";
import { COVERAGE_VISIBLE_KEY, readCoverageVisible } from "@/lib/coverage-toggle";
import { COVERAGE_COLOR, coverageCellLine, coverageGeoJson, type CoverageCellLike } from "@/lib/radar-legend";

const SOURCE_ID = "coverage-gaps";
const LAYER_ID = "coverage-gaps-circle";

type Picked = { count: number; tails: number };

export function CoverageLayer({ map, suppressed = false }: { map: MaplibreMap | null; suppressed?: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [data, setData] = useState<GeoJSON.FeatureCollection | null>(null);
  const [days, setDays] = useState(30);
  const [picked, setPicked] = useState<Picked | null>(null);
  const visibleRef = useRef(false);
  visibleRef.current = enabled && !suppressed;

  useEffect(() => {
    if (typeof window === "undefined") return;
    setEnabled(readCoverageVisible());
    const onVis = (e: Event) => {
      const d = (e as CustomEvent<{ key: string; enabled: boolean }>).detail;
      if (d?.key === COVERAGE_VISIBLE_KEY) setEnabled(d.enabled);
    };
    window.addEventListener(LAYER_VISIBILITY_EVENT, onVis);
    return () => window.removeEventListener(LAYER_VISIBILITY_EVENT, onVis);
  }, []);

  useEffect(() => {
    if (!enabled || data) return;
    let dead = false;
    fetch("/api/coverage")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { window_days?: number; cells?: CoverageCellLike[] } | null) => {
        if (dead || !j) return;
        setData(coverageGeoJson(j.cells ?? []));
        if (typeof j.window_days === "number") setDays(j.window_days);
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
            "circle-color": COVERAGE_COLOR,
            "circle-opacity": 0.18,
            "circle-stroke-color": COVERAGE_COLOR,
            "circle-stroke-opacity": 0.7,
            "circle-stroke-width": 1.5,
            // Bigger with more drop-outs, and with zoom so a cell stays legible.
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              6,
              ["min", 10, ["+", 3, ["get", "count"]]],
              12,
              ["min", 26, ["+", 8, ["*", 2, ["get", "count"]]]],
            ],
          },
        },
        beforeId,
      );
      map.getContainer().setAttribute("data-coverage-cells", String(data.features.length));
    };
    const stop = attachWhenReady(map, {
      done: () => !!map.getLayer(LAYER_ID),
      attach,
      layers: [LAYER_ID],
      sources: [SOURCE_ID],
    });
    const onClick = (e: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
      if (map.queryRenderedFeatures(e.point, { layers: ["aircraft"] }).length > 0) return;
      const p = e.features?.[0]?.properties as { count?: number; tails?: number } | undefined;
      if (p?.count) setPicked({ count: Number(p.count), tails: Number(p.tails ?? 0) });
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
  return (
    <div
      data-testid="coverage-card"
      role="dialog"
      aria-label="Coverage gap"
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
      <span>{coverageCellLine(picked.count, picked.tails, days)}</span>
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
