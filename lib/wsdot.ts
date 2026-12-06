// WSDOT Traveler API IO (B65 slice 2, B67 later). Needs WSDOT_ACCESS_CODE
// (free, registered at wsdot.wa.gov/traffic/api). Without it everything
// here reports "unset" and the UI hides itself. Results are cached 10 min
// with unstable_cache; the fetch uses cache "no-cache" so static and ISR
// pages can call it (lib/cache.ts explains the no-store trap).

import { unstable_cache } from "next/cache";
import { riderPasses, type Pass, type RawPass } from "./wsdot-passes-core";
import { openAlerts, type Alert, type RawAlert } from "./wsdot-alerts-core";

const BASE = "https://wsdot.wa.gov/Traffic/api";
const TIMEOUT_MS = 3_000;

export type WsdotStatus = "ok" | "unauthorized" | "unset" | "error";
export type PassRead = { status: WsdotStatus; passes: Pass[]; fetched_ms: number };

function accessCode(): string | null {
  const c = process.env.WSDOT_ACCESS_CODE?.trim();
  return c ? c : null;
}

const readPasses = unstable_cache(
  async (): Promise<PassRead> => {
    const code = accessCode();
    const now = Date.now();
    if (!code) return { status: "unset", passes: [], fetched_ms: now };
    try {
      const r = await fetch(
        `${BASE}/MountainPassConditions/MountainPassConditionsREST.svc/GetMountainPassConditionsAsJson?AccessCode=${encodeURIComponent(code)}`,
        { cache: "no-cache", signal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      if (r.status === 401 || r.status === 403) return { status: "unauthorized", passes: [], fetched_ms: now };
      if (!r.ok) return { status: "error", passes: [], fetched_ms: now };
      const rows = (await r.json()) as RawPass[];
      if (!Array.isArray(rows)) return { status: "error", passes: [], fetched_ms: now };
      return { status: "ok", passes: riderPasses(rows), fetched_ms: now };
    } catch {
      return { status: "error", passes: [], fetched_ms: now };
    }
  },
  ["wsdot-passes-v1"],
  { revalidate: 600 },
);

export async function getPasses(): Promise<PassRead> {
  try {
    return await readPasses();
  } catch {
    return { status: "error", passes: [], fetched_ms: Date.now() };
  }
}

export type AlertRead = { status: WsdotStatus; alerts: RawAlert[] };

const readAlerts = unstable_cache(
  async (): Promise<AlertRead> => {
    const code = accessCode();
    if (!code) return { status: "unset", alerts: [] };
    try {
      const r = await fetch(
        `${BASE}/HighwayAlerts/HighwayAlertsREST.svc/GetAlertsAsJson?AccessCode=${encodeURIComponent(code)}`,
        { cache: "no-cache", signal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      if (r.status === 401 || r.status === 403) return { status: "unauthorized", alerts: [] };
      if (!r.ok) return { status: "error", alerts: [] };
      const rows = (await r.json()) as RawAlert[];
      return Array.isArray(rows) ? { status: "ok", alerts: rows } : { status: "error", alerts: [] };
    } catch {
      return { status: "error", alerts: [] };
    }
  },
  ["wsdot-alerts-v1"],
  { revalidate: 300 },
);

/** Open WSDOT highway alerts with a location (B67). Empty on any failure. */
export async function getOpenAlerts(nowMs = Date.now()): Promise<Alert[]> {
  try {
    const read = await readAlerts();
    return openAlerts(read.alerts, nowMs);
  } catch {
    return [];
  }
}
