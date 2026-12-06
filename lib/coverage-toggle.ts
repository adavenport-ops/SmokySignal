// Radar coverage-gap layer visibility pref, shared by
// components/CoverageLayer.tsx and the LAYERS panel. Same event as the
// other layer toggles (lib/camera-toggle.ts). Off by default.

import { LAYER_VISIBILITY_EVENT } from "./camera-toggle";

export const COVERAGE_VISIBLE_KEY = "ss_coverage_visible";

export function readCoverageVisible(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(COVERAGE_VISIBLE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setCoverageVisible(next: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COVERAGE_VISIBLE_KEY, next ? "1" : "0");
  } catch {
    /* storage blocked: the event still flips the layer for this view */
  }
  window.dispatchEvent(
    new CustomEvent(LAYER_VISIBILITY_EVENT, { detail: { key: COVERAGE_VISIBLE_KEY, enabled: next } }),
  );
}
