"use client";

// Lazy map components for /plane/[tail]. next/dynamic called from a
// Server Component does not split the chunk in Next 14: the page's first
// load carried the whole of maplibre-gl (about 1 MB raw) on every plane
// page. Declared here, in a client module, the maps load after the page
// is interactive and the dossier, logbook and links paint first.

import dynamic from "next/dynamic";
import { SS_TOKENS } from "@/lib/tokens";

export const PlaneTrackMap = dynamic(() => import("@/components/PlaneTrackMap"), {
  ssr: false,
  loading: () => <div style={{ height: 280, background: SS_TOKENS.bg0, borderRadius: 12 }} />,
});

export const PerPlaneHeatLayer = dynamic(() => import("@/components/PerPlaneHeatLayer"), {
  ssr: false,
  loading: () => <div style={{ height: 220, background: SS_TOKENS.bg0 }} />,
});

// Flight history (period presets + custom range) on a 2D map.
export const PlaneHistory = dynamic(() => import("@/components/PlaneHistory"), {
  ssr: false,
  loading: () => <div style={{ height: 440, background: SS_TOKENS.bg0 }} />,
});
