// Radar traffic-stops layer visibility pref (B60c), shared by
// components/StopsLayer.tsx and the LAYERS panel. Same event as the
// other layer toggles (lib/camera-toggle.ts). Off by default.

import { LAYER_VISIBILITY_EVENT } from "./camera-toggle";

export const STOPS_VISIBLE_KEY = "ss_stops_visible";

export function readStopsVisible(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STOPS_VISIBLE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setStopsVisible(next: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STOPS_VISIBLE_KEY, next ? "1" : "0");
  } catch {
    /* storage blocked: the event still flips the layer for this view */
  }
  window.dispatchEvent(
    new CustomEvent(LAYER_VISIBILITY_EVENT, { detail: { key: STOPS_VISIBLE_KEY, enabled: next } }),
  );
}
