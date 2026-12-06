"use client";

// Sets the PWA app icon badge to the count of currently-airborne
// alert-class fleet members (smokey + patrol + unknown). SAR /
// transport are explicitly NOT counted — riders care about
// enforcement, not rescues. Pure browser API, no server changes.
// Fails silently on browsers that don't support the Badging API
// (Safari, most desktop installs).

import { useEffect } from "react";
import { countsAsSmokey } from "@/lib/mission";
import { sharedAircraftPolling, watchSharedAircraft } from "@/lib/hooks/useAircraft";

type BadgeNavigator = Navigator & {
  setAppBadge?: (count?: number) => Promise<void> | void;
  clearAppBadge?: () => Promise<void> | void;
};

const POLL_INTERVAL_MS = 30_000;

export function AppBadge() {
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const nav = navigator as BadgeNavigator;
    if (typeof nav.setAppBadge !== "function") return;

    let cancelled = false;

    type Row = { airborne: boolean; role?: string; scope?: "wa" | "mutual_aid"; lat?: number; lon?: number };
    const apply = async (aircraft: Row[]) => {
      if (cancelled) return;
      const count = aircraft.filter((a) => a.airborne && countsAsSmokey(a)).length;
      try {
        if (count > 0) await nav.setAppBadge?.(count);
        else await nav.clearAppBadge?.();
      } catch {
        /* badge writes can throw on locked / focused-mode contexts */
      }
    };

    // When a page already polls /api/aircraft (useAircraft), ride along
    // on its ticks instead of adding a request of our own (B11).
    const unwatch = watchSharedAircraft((snap) => void apply(snap.aircraft as Row[]));

    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      if (sharedAircraftPolling()) return;
      try {
        const r = await fetch("/api/aircraft", { cache: "no-store" });
        if (!r.ok) return;
        const data = (await r.json()) as { aircraft: Row[] };
        await apply(data.aircraft);
      } catch {
        /* transient — try again next tick */
      }
    };

    void refresh();
    const id = setInterval(refresh, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      unwatch();
      clearInterval(id);
      try {
        void nav.clearAppBadge?.();
      } catch {
        /* ignore */
      }
    };
  }, []);

  return null;
}
