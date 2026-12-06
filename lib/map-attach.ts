// Attach map sources and layers without trusting isStyleLoaded().
//
// MapLibre v5 under Next.js can report isStyleLoaded() false indefinitely
// once live GeoJSON sources keep updating, and "styledata" does not fire
// again, so a layer gated on it never attaches (the radar camera layer and
// aircraft trails were dead on prod for that reason). HotZoneLayer and
// FlightPathLayer already retried on "data"; this is that pattern, shared.
//
// attach() may throw while the style is not ready; partial adds are rolled
// back so the next try starts clean. Retries on load, styledata and data
// until done() is true; done() is cheap, so running it per data tick is fine.

import type { Map as MaplibreMap } from "maplibre-gl";

export type AttachSpec = {
  /** True once everything is on the map. */
  done: () => boolean;
  /** Add sources and layers. May throw. */
  attach: () => void;
  layers: readonly string[];
  sources: readonly string[];
};

export function rollBack(map: Pick<MaplibreMap, "getLayer" | "removeLayer" | "getSource" | "removeSource">, spec: Pick<AttachSpec, "layers" | "sources">): void {
  try {
    for (const id of spec.layers) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of spec.sources) if (map.getSource(id)) map.removeSource(id);
  } catch {
    // map torn down
  }
}

/** Returns a function that stops retrying (does not remove what was added). */
export function attachWhenReady(map: MaplibreMap, spec: AttachSpec): () => void {
  const tryAttach = () => {
    if (spec.done()) return;
    try {
      spec.attach();
    } catch {
      rollBack(map, spec);
    }
  };
  tryAttach();
  map.on("load", tryAttach);
  map.on("styledata", tryAttach);
  map.on("data", tryAttach);
  return () => {
    map.off("load", tryAttach);
    map.off("styledata", tryAttach);
    map.off("data", tryAttach);
  };
}
