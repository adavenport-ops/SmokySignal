"use client";

import { useEffect } from "react";
import type { ContrastMode } from "@/lib/user-prefs";

/**
 * Keeps body[data-contrast] in step with the saved pref after the
 * Contrast setting changes it. The root layout no longer reads the cookie
 * on the server (that made every route dynamic); an inline script sets the
 * attribute before first paint, and this re-applies it when the settings
 * page re-renders with a new value after the server action.
 */
export function ContrastSync({ mode }: { mode: ContrastMode }) {
  useEffect(() => {
    document.body.dataset.contrast = mode;
  }, [mode]);
  return null;
}
