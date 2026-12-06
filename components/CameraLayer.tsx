"use client";

// Fixed cameras on the radar (lib/cameras.ts): plate readers, speed and
// red-light cameras from OpenStreetMap. Off by default; the LAYERS panel
// toggles it (CAMERAS_VISIBLE_KEY + LAYER_VISIBILITY_EVENT, same
// contract as hot zones and flight paths; lib/camera-toggle.ts). The GeoJSON is fetched from
// /api/cameras the first time the layer turns on. Tap a dot for a card
// with kind, brand, operator and the OSM link where corrections go.

import { useEffect, useRef, useState } from "react";
import type { ExpressionSpecification, Map as MaplibreMap, MapMouseEvent, MapGeoJSONFeature } from "maplibre-gl";
import { SS_TOKENS } from "@/lib/tokens";
import {
  CAMERAS_PATH,
  KIND_COLOR,
  cameraConesGeoJson,
  cameraLine,
  osmUrl,
  type CameraKind,
} from "@/lib/cameras";
import { attachWhenReady } from "@/lib/map-attach";
import { CAMERAS_VISIBLE_KEY, LAYER_VISIBILITY_EVENT, readCamerasVisible } from "@/lib/camera-toggle";

const SOURCE_ID = "fixed-cameras";
const LAYER_ID = "fixed-cameras-dot";
const CONE_SOURCE_ID = "fixed-cameras-cone";
const CONE_LAYER_ID = "fixed-cameras-cone-fill";
/** Wedges only from street level up: at region zoom they are sub-pixel noise. */
const CONE_MIN_ZOOM = 13;

const KIND_MATCH = [
  "match",
  ["get", "kind"],
  "alpr", KIND_COLOR.alpr,
  "speed", KIND_COLOR.speed,
  "red_light", KIND_COLOR.red_light,
  SS_TOKENS.fg1,
] as unknown as ExpressionSpecification;

function conesFrom(data: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection {
  const pts: { lat: number; lon: number; kind: CameraKind; dirs: number[] }[] = [];
  for (const f of data.features) {
    if (f.geometry?.type !== "Point") continue;
    const raw = (f.properties as { dirs?: unknown; kind?: CameraKind } | null)?.dirs;
    if (typeof raw !== "string" || raw === "") continue;
    const dirs = raw.split(";").map(Number).filter(Number.isFinite);
    const [lon, lat] = f.geometry.coordinates as [number, number];
    pts.push({ lat, lon, kind: (f.properties as { kind: CameraKind }).kind, dirs });
  }
  return cameraConesGeoJson(pts);
}

type Picked = { id: string; kind: CameraKind; brand?: string; operator?: string };

export function CameraLayer({ map, suppressed = false }: { map: MaplibreMap | null; suppressed?: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [data, setData] = useState<GeoJSON.FeatureCollection | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [attribution, setAttribution] = useState<string>("");
  const visibleRef = useRef(false);
  visibleRef.current = enabled && !suppressed;

  // Persisted pref + cross-component toggle events.
  useEffect(() => {
    if (typeof window === "undefined") return;
    setEnabled(readCamerasVisible());
    const onVis = (e: Event) => {
      const d = (e as CustomEvent<{ key: string; enabled: boolean }>).detail;
      if (d?.key === CAMERAS_VISIBLE_KEY) setEnabled(d.enabled);
    };
    window.addEventListener(LAYER_VISIBILITY_EVENT, onVis);
    return () => window.removeEventListener(LAYER_VISIBILITY_EVENT, onVis);
  }, []);

  // Fetch once, on first enable.
  useEffect(() => {
    if (!enabled || data) return;
    let dead = false;
    fetch("/api/cameras")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (dead || !j) return;
        setData({ type: "FeatureCollection", features: j.features ?? [] });
        setAttribution(String(j.attribution ?? ""));
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [enabled, data]);

  // Attach the source + layer once data and the style are there.
  useEffect(() => {
    if (!map || !data) return;
    // Not gated on isStyleLoaded(): see lib/map-attach.ts.
    const cones = conesFrom(data);
    const attach = () => {
      const beforeId = map.getLayer("aircraft") ? "aircraft" : undefined;
      if (!map.getSource(SOURCE_ID)) map.addSource(SOURCE_ID, { type: "geojson", data });
      if (!map.getSource(CONE_SOURCE_ID)) map.addSource(CONE_SOURCE_ID, { type: "geojson", data: cones });
      if (!map.getLayer(CONE_LAYER_ID)) map.addLayer(
        {
          id: CONE_LAYER_ID,
          type: "fill",
          source: CONE_SOURCE_ID,
          minzoom: CONE_MIN_ZOOM,
          layout: { visibility: visibleRef.current ? "visible" : "none" },
          paint: { "fill-color": KIND_MATCH, "fill-opacity": 0.22, "fill-outline-color": KIND_MATCH },
        },
        beforeId,
      );
      map.addLayer(
        {
          id: LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          layout: { visibility: visibleRef.current ? "visible" : "none" },
          paint: {
            "circle-color": KIND_MATCH,
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2, 10, 3.5, 14, 6],
            "circle-stroke-color": SS_TOKENS.bg0,
            "circle-stroke-width": 1,
            "circle-opacity": 0.9,
          },
        },
        beforeId,
      );
      map.getContainer().setAttribute("data-cameras", String(data.features.length));
      map.getContainer().setAttribute("data-camera-cones", String(cones.features.length));
    };
    const stopAttach = attachWhenReady(map, {
      done: () => !!map.getLayer(LAYER_ID),
      attach,
      layers: [LAYER_ID, CONE_LAYER_ID],
      sources: [SOURCE_ID, CONE_SOURCE_ID],
    });

    const onClick = (e: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
      if (map.queryRenderedFeatures(e.point, { layers: ["aircraft"] }).length > 0) return;
      const p = e.features?.[0]?.properties as Picked | undefined;
      if (p?.id) setPicked({ id: p.id, kind: p.kind, brand: p.brand, operator: p.operator });
    };
    const onEnter = () => (map.getCanvas().style.cursor = "pointer");
    const onLeave = () => (map.getCanvas().style.cursor = "");
    map.on("click", LAYER_ID, onClick);
    map.on("mouseenter", LAYER_ID, onEnter);
    map.on("mouseleave", LAYER_ID, onLeave);
    return () => {
      stopAttach();
      map.off("click", LAYER_ID, onClick);
      map.off("mouseenter", LAYER_ID, onEnter);
      map.off("mouseleave", LAYER_ID, onLeave);
      try {
        if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
        if (map.getLayer(CONE_LAYER_ID)) map.removeLayer(CONE_LAYER_ID);
        if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
        if (map.getSource(CONE_SOURCE_ID)) map.removeSource(CONE_SOURCE_ID);
      } catch {
        /* map torn down */
      }
    };
  }, [map, data]);

  // Visibility follows the toggle and history/3D suppression.
  useEffect(() => {
    if (!map) return;
    try {
      for (const id of [LAYER_ID, CONE_LAYER_ID]) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, "visibility", enabled && !suppressed ? "visible" : "none");
        }
      }
    } catch {
      /* not attached */
    }
    if (!enabled || suppressed) setPicked(null);
  }, [map, enabled, suppressed, data]);

  if (!enabled || suppressed) return null;
  return (
    <>
      {picked ? (
        <div
          data-testid="camera-card"
          role="dialog"
          aria-label="Camera"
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
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
            <span>
              <span aria-hidden style={{ color: KIND_COLOR[picked.kind] }}>● </span>
              {cameraLine(picked)}
            </span>
            <button
              type="button"
              onClick={() => setPicked(null)}
              aria-label="Close"
              style={{ minWidth: 44, minHeight: 44, margin: "-12px -12px 0 0", background: "none", border: 0, color: SS_TOKENS.fg1, cursor: "pointer" }}
            >
              ×
            </button>
          </div>
          <div style={{ marginTop: 2, color: SS_TOKENS.fg2, fontSize: 12 }}>
            Crowd-mapped on OpenStreetMap.{" "}
            <a href={osmUrl(picked.id)} target="_blank" rel="noopener noreferrer" style={{ color: SS_TOKENS.fg1, textDecoration: "underline" }}>
              View or fix
            </a>
            {" · "}
            <a href={CAMERAS_PATH} style={{ color: SS_TOKENS.fg1, textDecoration: "underline" }}>
              All cameras
            </a>
          </div>
        </div>
      ) : null}
      {attribution ? (
        <div
          data-testid="camera-attribution"
          className="ss-mono"
          style={{
            position: "absolute",
            right: 12,
            bottom: "calc(118px + var(--ss-install-prompt-h, 0px))",
            zIndex: 11,
            fontSize: 12,
            color: SS_TOKENS.fg2,
            background: "rgba(11,13,16,0.7)",
            padding: "2px 6px",
            borderRadius: 6,
          }}
        >
          Cameras{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" style={{ color: SS_TOKENS.fg2 }}>
            {attribution}
          </a>
        </div>
      ) : null}
    </>
  );
}
