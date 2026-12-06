"use client";

import { useEffect } from "react";
import { HOUR12_ATTR } from "@/lib/time";

/**
 * Keeps html[data-hour12] in step with the saved clock after the Time
 * format setting changes it. The root layout's inline script sets the
 * attribute before first paint; this re-applies it when the settings page
 * re-renders with the new value after the server action. Same pattern as
 * ContrastSync.
 */
export function TimeFormatSync({ format }: { format: "24" | "12" }) {
  useEffect(() => {
    document.documentElement.toggleAttribute(HOUR12_ATTR, format === "12");
  }, [format]);
  return null;
}
