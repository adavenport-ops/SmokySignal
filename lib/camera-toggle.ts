// Radar camera-layer visibility pref, shared by components/CameraLayer.tsx
// and the LAYERS panel (components/FilterPanel.tsx) without an import
// cycle through HotZoneLayer. Same event name as the other layer toggles.

export const CAMERAS_VISIBLE_KEY = "ss_cameras_visible";
export const LAYER_VISIBILITY_EVENT = "ss-radar-layer-visibility-change";

export function readCamerasVisible(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(CAMERAS_VISIBLE_KEY) === "1";
}

/** Flips the pref and broadcasts it to every listener. */
export function setCamerasVisible(next: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CAMERAS_VISIBLE_KEY, next ? "1" : "0");
  window.dispatchEvent(new CustomEvent(LAYER_VISIBILITY_EVENT, { detail: { key: CAMERAS_VISIBLE_KEY, enabled: next } }));
}
