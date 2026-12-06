"use client";

// Wipes every rider-side preference back to defaults — both the
// localStorage keys (region, voice, proximity, zones, hot-zone
// filter, install-prompt dismiss flags, distance-rings visibility)
// and the server-readable cookies (time format, contrast, palette, home state). Confirms
// before firing because the wipe is irreversible.
//
// Server cookie clear runs via the imported server action; the
// localStorage clear runs inline before that action fires so a
// failure on the server side doesn't leave the rider half-reset.

import { useState } from "react";
import { SS_TOKENS } from "@/lib/tokens";
import { resetPreferenceCookiesAction } from "@/app/(tabs)/settings/alerts/actions";

const LOCAL_STORAGE_KEYS = [
  "ss_voice_mode_enabled",
  "ss_proximity_enabled",
  "ss_proximity_threshold_nm",
  "ss_user_zones",
  "ss_region_pref",
  "ss_hotzones_filter",
  "ss_hotzones_visible",
  "ss_flight_paths_visible",
  "ss_install_dismissed",
  "ss_post_install_dismissed",
  "ss_first_standalone_visit",
  "ss_distance_rings_visible",
  "ss_wake_lock",
] as const;

function clearLocalStorage(): void {
  if (typeof window === "undefined") return;
  for (const key of LOCAL_STORAGE_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // best-effort
    }
  }
  // Drop any per-tail proximity cooldown stamps too — they share a
  // common prefix and clearing them avoids stale "already pinged"
  // suppression after a reset.
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith("ss_proximity_lastfired_")) toRemove.push(k);
    }
    for (const k of toRemove) window.localStorage.removeItem(k);
  } catch {
    // best-effort
  }
}

export function ResetPreferencesButton() {
  const [busy, setBusy] = useState(false);

  return (
    <section
      style={{
        background: SS_TOKENS.bg1,
        border: `.5px solid ${SS_TOKENS.hairline}`,
        borderRadius: 14,
        padding: "16px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div>
        <div
          className="ss-mono"
          style={{
            fontSize: 12,
            color: SS_TOKENS.fg1,
            letterSpacing: ".12em",
            textTransform: "uppercase",
            marginBottom: 6,
          }}
        >
          Reset
        </div>
        <h2
          style={{
            fontSize: 18,
            fontWeight: 700,
            color: SS_TOKENS.fg0,
            margin: 0,
            letterSpacing: "-.01em",
          }}
        >
          Restore defaults
        </h2>
        <p
          style={{
            fontSize: 13,
            color: SS_TOKENS.fg1,
            lineHeight: 1.5,
            marginTop: 6,
            marginBottom: 0,
          }}
        >
          Clears every preference on this device — display, audio,
          alerts, zones, region. Push subscriptions stay armed until
          you disarm them on Alerts.
        </p>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          if (typeof window === "undefined") return;
          if (!window.confirm("Reset all preferences. Continue?")) return;
          setBusy(true);
          clearLocalStorage();
          try {
            await resetPreferenceCookiesAction();
          } catch {
            // server action failed — localStorage is already cleared, the
            // cookie clear can be retried on next page load
          }
          window.location.reload();
        }}
        style={{
          padding: "12px 16px",
          minHeight: 44,
          borderRadius: 12,
          border: `.5px solid ${SS_TOKENS.hairline2}`,
          background: SS_TOKENS.bg2,
          color: SS_TOKENS.fg0,
          fontSize: 13,
          fontWeight: 600,
          cursor: busy ? "default" : "pointer",
          opacity: busy ? 0.6 : 1,
          touchAction: "manipulation",
          WebkitTapHighlightColor: "transparent",
        }}
      >
        {busy ? "Resetting…" : "Reset preferences"}
      </button>
    </section>
  );
}
