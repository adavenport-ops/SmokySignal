"use client";

// Screen wake lock: the shared preference store and the controller the
// (tabs) layout mounts. Kept apart from the toggle (ScreenAwake.tsx) so
// the layout, which every tabbed page loads, does not pull in the toggle's
// tooltip library.

import { useEffect, useRef, useSyncExternalStore } from "react";

const STORAGE_KEY = "ss_wake_lock";
const PREF_ON = "on";
const PREF_OFF = "off";

type WakeLockSentinel = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinel> };
};

// ---------------------------------------------------------------------
// Shared state. The lock is held by one controller mounted in the (tabs)
// layout, so it covers every tabbed route. The toggles (Home header,
// /settings) only read and flip the preference; they never hold a lock
// of their own. A tiny external store keeps every toggle in sync.
// ---------------------------------------------------------------------

type AwakeState = { supported: boolean; enabled: boolean; active: boolean };

// Default OFF: holding the screen on drains a phone battery fast, so it
// is opt-in. Riders who switched it on keep it (stored "on"); riders who
// never chose start off.
const SERVER_STATE: AwakeState = { supported: false, enabled: false, active: false };
let state: AwakeState = SERVER_STATE;
let booted = false;
const listeners = new Set<() => void>();

function emit(next: Partial<AwakeState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function boot() {
  if (booted || typeof window === "undefined") return;
  booted = true;
  const supported = Boolean((navigator as WakeLockNavigator).wakeLock);
  let enabled = false;
  try {
    enabled = window.localStorage.getItem(STORAGE_KEY) === PREF_ON;
  } catch {
    // storage blocked: default to off
  }
  state = { supported, enabled, active: false };
}

function subscribe(l: () => void) {
  boot();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

function getSnapshot() {
  boot();
  return state;
}

function getServerSnapshot() {
  return SERVER_STATE;
}

export function useAwakeState() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function setEnabled(next: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? PREF_ON : PREF_OFF);
  } catch {
    // storage blocked: preference lasts for this page only
  }
  emit({ enabled: next });
}

/**
 * Holds the screen wake lock while the rider is on a tabbed route and
 * the preference is on. Renders nothing. Mounted once by the (tabs)
 * layout; the visible toggles live in the Home header and /settings.
 */
export function ScreenAwakeController() {
  const { supported, enabled } = useAwakeState();
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!supported) return;
    const release = async () => {
      const s = sentinelRef.current;
      sentinelRef.current = null;
      if (s && !s.released) {
        try {
          await s.release();
        } catch {
          // already gone
        }
      }
      emit({ active: false });
    };
    if (!enabled) {
      void release();
      return;
    }
    const acquire = async () => {
      const nav = navigator as WakeLockNavigator;
      if (!nav.wakeLock) return;
      try {
        const s = await nav.wakeLock.request("screen");
        sentinelRef.current = s;
        emit({ active: true });
        // Browsers auto-release on tab hide; mark inactive so the next
        // visible event re-acquires.
        s.addEventListener?.("release", () => {
          if (sentinelRef.current === s) sentinelRef.current = null;
          emit({ active: false });
        });
      } catch {
        emit({ active: false });
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === "visible" && !sentinelRef.current) {
        void acquire();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void release();
    };
  }, [supported, enabled]);

  return null;
}
