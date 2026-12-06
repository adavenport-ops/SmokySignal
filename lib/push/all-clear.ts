// All-clear push (B59): one opt-in ping when the last bird a rider follows
// is down. Called from lib/activity.ts for each debounced landing event.
//
// Silent unless the landing looks real: the track ends near a listed field
// (inferArrival) or the last fixes were descending. A track that just
// stops mid-air is lost contact, not a landing, and says nothing.
// The payload shares the takeoff's tag (smokey-{TAIL}), so it replaces
// that alert on the lock screen.

import type { Snapshot } from "../types";
import type { TrackPoint } from "../track-point";
import { inferArrival } from "../airports";
import { zoneIdForPoint } from "../hotzones";
import { spokenPlace } from "../bots/spoken";
import { normalizeMission } from "../mission";
import type { StoredSubscription } from "./store";
import { defaultPushDeps, sendToSubscriptions, type PushDeps } from "./send";
import { ensureVapid, missionForMatching, shouldSkip, type DispatchOptions, type DispatchResult } from "./dispatcher";

/** Altitude lost over the last minutes that reads as a descent, ft. */
export const DESCENT_MIN_FT = 300;
/** How far back from the last fix the descent check looks, s. */
export const DESCENT_WINDOW_S = 180;
export const ALL_CLEAR_TTL_S = 600;
const DEDUPE_TTL_S = 20 * 60;

/** True when the end of the track looks like a landing, not lost contact. */
export function landingLooksReal(points: readonly TrackPoint[]): boolean {
  if (points.length === 0) return false;
  if (inferArrival(points)) return true;
  const sorted = [...points].filter((p) => Number.isFinite(p.ts)).sort((a, b) => a.ts - b.ts);
  const last = sorted[sorted.length - 1];
  if (!last || last.alt == null) return false;
  const earlier = sorted.filter((p) => p.alt != null && last.ts - p.ts >= 30 && last.ts - p.ts <= DESCENT_WINDOW_S);
  if (earlier.length === 0) return false;
  const top = Math.max(...earlier.map((p) => p.alt as number));
  return top - last.alt >= DESCENT_MIN_FT;
}

export type LandingArgs = {
  tail: string;
  role: unknown;
  scope?: Snapshot["aircraft"][number]["scope"];
  nickname: string | null;
  lat: number | null;
  lon: number | null;
  ts: number;
};

/** Riders for whom this landing leaves nothing up that they follow. */
export function allClearTargets(
  subs: readonly StoredSubscription[],
  landed: LandingArgs,
  curr: Pick<Snapshot, "aircraft">,
): StoredSubscription[] {
  const mission = missionForMatching({ role: landed.role, scope: landed.scope, lat: landed.lat, lon: landed.lon });
  const zone = landed.lat != null && landed.lon != null ? zoneIdForPoint(landed.lat, landed.lon) : null;
  const stillUp = curr.aircraft.filter((a) => a.airborne && a.tail !== landed.tail);
  return subs.filter((s) => {
    if (s.prefs.allClear !== true) return false;
    if (shouldSkip(s.prefs, mission, landed.tail, landed.lat, landed.lon, zone)) return false;
    for (const a of stillUp) {
      const lat = a.lat ?? null;
      const lon = a.lon ?? null;
      const m = missionForMatching({ role: a.role, scope: a.scope, lat, lon });
      const z = lat != null && lon != null ? zoneIdForPoint(lat, lon) : null;
      if (!shouldSkip(s.prefs, m, a.tail, lat, lon, z)) return false;
    }
    return true;
  });
}

export function allClearPayload(landed: LandingArgs): string {
  const name = (landed.nickname ?? "").trim() || landed.tail.toUpperCase();
  const place = spokenPlace(landed.lat, landed.lon);
  const who = normalizeMission(landed.role) === "police" && !/smokey/i.test(name) ? `Smokey ${name}` : name;
  return JSON.stringify({
    title: "All clear · nothing up",
    body: `${who} is down${place ? ` ${place.phrase}` : ""}. Nothing else you follow is up.`,
    tag: `smokey-${landed.tail.toUpperCase()}`,
    renotify: true,
    data: { url: "/", tail: landed.tail, kind: "all_clear" },
  });
}

export type AllClearDeps = PushDeps & {
  tracksFor: (tail: string, ts: number) => Promise<TrackPoint[]>;
};

async function defaultTracksFor(tail: string, ts: number): Promise<TrackPoint[]> {
  const { getTracksForDay } = await import("../tracks");
  const d = new Date(ts);
  const date = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  return getTracksForDay(tail, date);
}

export async function dispatchAllClear(
  landed: LandingArgs,
  curr: Pick<Snapshot, "aircraft">,
  deps: AllClearDeps = { ...defaultPushDeps, tracksFor: defaultTracksFor },
  opts: DispatchOptions = {},
): Promise<DispatchResult> {
  if (!opts.skipVapidCheck && !ensureVapid()) return { sent: 0, skipped: 0, removed: 0, reason: "vapid_not_configured" };
  let subs: StoredSubscription[];
  try {
    subs = (await deps.listSubscriptions()).filter((s) => s.prefs.allClear === true);
  } catch {
    return { sent: 0, skipped: 0, removed: 0, reason: "kv_error" };
  }
  if (subs.length === 0) return { sent: 0, skipped: 0, removed: 0, reason: "no_subs" };
  const targets = allClearTargets(subs, landed, curr);
  if (targets.length === 0) return { sent: 0, skipped: subs.length, removed: 0, reason: "no_targets" };
  let points: TrackPoint[] = [];
  try {
    points = await deps.tracksFor(landed.tail, landed.ts);
  } catch {
    /* no track: treated as unconfirmed */
  }
  if (!landingLooksReal(points)) return { sent: 0, skipped: subs.length, removed: 0, reason: "not_a_landing" };
  const redis = await deps.getRedis().catch(() => null);
  if (redis) {
    const key = `push:allclear:${landed.tail.toUpperCase()}`;
    const claimed = await redis.set(key, "1", { nx: true, ex: DEDUPE_TTL_S }).catch(() => "1");
    if (claimed === null) return { sent: 0, skipped: 0, removed: 0, reason: "duplicate" };
  }
  const summary = await sendToSubscriptions(targets, allClearPayload(landed), { ...opts, ttl: ALL_CLEAR_TTL_S }, deps);
  return { sent: summary.sent, removed: summary.removed, skipped: subs.length - targets.length + summary.skipped };
}
