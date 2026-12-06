// Push subscription storage in KV. Each subscription is keyed by a stable
// hash of its endpoint URL — that's a Push-service URL (e.g. fcm.googleapis,
// web.push.apple) which already isn't personally identifying, so we don't
// store browser fingerprints, IPs, or any rider PII. Just the endpoint +
// p256dh + auth keys we need to send a push, plus the rider's preferences.
//
// Storage shape:
//   push:sub:${id}       JSON { sub, prefs, savedAt } — 90-day TTL
//   push:subs            Redis SET of subscription IDs (no TTL, manually pruned
//                        when removeSubscription() runs or the dispatcher hits
//                        a 410/404 and culls a dead endpoint)

import { createHash } from "node:crypto";
import { getRedis } from "../cache";
import {
  DEFAULT_PREFS,
  effectiveMissions,
  tierForMissions,
  type AlertPrefs,
  type StoredSubscription,
  type UserZoneSpec,
} from "./types";
import {
  MAX_USER_ZONES,
  MAX_ZONES,
  isValidZoneId,
  normalizeUserZone,
  parsePushSubscription,
  validateTz,
  type StoredPushSubscription,
} from "./validate";

// Re-export so server-side callers can keep their existing import sites.
export {
  DEFAULT_PREFS,
  type AlertPrefs,
  type AlertTier,
  type StoredSubscription,
  type UserZoneSpec,
} from "./types";

const SUB_PREFIX = "push:sub:";
const SUBS_INDEX = "push:subs";
const SUB_TTL_SECONDS = 90 * 24 * 60 * 60;
/** Ceiling on push:subs. New signups above it get a 503. */
export const MAX_SUBSCRIPTIONS = 5000;

export class SubscriberCapError extends Error {
  constructor() {
    super("subscriber cap reached");
    this.name = "SubscriberCapError";
  }
}

export function subscriptionId(sub: { endpoint?: string | null }): string {
  if (!sub.endpoint) throw new Error("subscription endpoint missing");
  return createHash("sha256").update(sub.endpoint).digest("hex").slice(0, 24);
}

function sanitizeUserZones(v: unknown): UserZoneSpec[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: UserZoneSpec[] = [];
  for (const z of v) {
    // Validates ranges and rounds lat/lon to 2 decimals (~1 km).
    const n = normalizeUserZone(z);
    if (n) out.push(n);
  }
  // Bounded so a malformed client can't fan out an unbounded payload.
  return out.slice(0, MAX_USER_ZONES);
}

function sanitizeZoneIds(v: unknown): string[] | "any" {
  if (!Array.isArray(v)) return "any";
  return Array.from(new Set(v.filter(isValidZoneId))).slice(0, MAX_ZONES);
}

/**
 * Lenient merge used on every write. Routes run validatePrefsInput() first
 * and reject bad input with a 400; this second pass also cleans legacy
 * rows stored before validation existed instead of failing the update.
 */
function mergePrefs(partial?: Partial<AlertPrefs>): AlertPrefs {
  if (!partial) return { ...DEFAULT_PREFS };
  const missions = effectiveMissions(partial);
  const merged: AlertPrefs = {
    tier: tierForMissions(missions),
    missions,
    zones: sanitizeZoneIds(partial.zones),
    quiet_start_h: clampHour(partial.quiet_start_h, DEFAULT_PREFS.quiet_start_h),
    quiet_end_h: clampHour(partial.quiet_end_h, DEFAULT_PREFS.quiet_end_h),
    tz: validateTz(partial.tz) ?? DEFAULT_PREFS.tz,
  };
  const userZones = sanitizeUserZones(partial.userZones);
  if (userZones !== undefined) merged.userZones = userZones;
  const tails = sanitizeTails(partial.tails);
  if (tails !== undefined) merged.tails = tails;
  if (partial.weekend === true) merged.weekend = true;
  if (partial.allClear === true) merged.allClear = true;
  return merged;
}

function sanitizeTails(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: string[] = [];
  for (const t of v) {
    if (typeof t !== "string") continue;
    const upper = t.trim().toUpperCase();
    // Tail format is loosely "N" + 1-5 alphanumerics. Permissive — we
    // intersect with the registry at dispatch time so noise is harmless.
    if (/^N[0-9A-Z]{1,5}$/.test(upper)) out.push(upper);
  }
  // Cap at 32 tails per subscriber — generous given our ~16-tail registry.
  return Array.from(new Set(out)).slice(0, 32);
}

function clampHour(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.trunc(n);
  if (i < 0 || i > 23) return fallback;
  return i;
}

/**
 * `sub` must already be validated by parsePushSubscription(). It is rebuilt
 * here anyway so only `{ endpoint, keys: { p256dh, auth } }` is ever
 * written, whatever extra fields the caller's object carries.
 */
export async function saveSubscription(
  sub: StoredPushSubscription,
  prefsPartial?: Partial<AlertPrefs>,
): Promise<string> {
  const redis = await getRedis();
  if (!redis) throw new Error("KV not configured");
  const id = subscriptionId(sub);
  // Bound the fan-out set. Re-subscribing an existing endpoint is always
  // allowed; only brand-new endpoints are refused once the set is full.
  // Check-then-add isn't atomic, so the cap can overshoot by a few under
  // concurrent signups; it is a ceiling against floods, not an exact quota.
  const isMember = await redis.sismember(SUBS_INDEX, id);
  if (!isMember) {
    const count = await redis.scard(SUBS_INDEX);
    if (count >= MAX_SUBSCRIPTIONS) throw new SubscriberCapError();
  }
  const prefs = mergePrefs(prefsPartial);
  const stored: StoredSubscription = {
    id,
    sub: {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    },
    prefs,
    savedAt: Date.now(),
  };
  await redis.set(`${SUB_PREFIX}${id}`, JSON.stringify(stored), {
    ex: SUB_TTL_SECONDS,
  });
  await redis.sadd(SUBS_INDEX, id);
  return id;
}

export async function getSubscription(
  id: string,
): Promise<StoredSubscription | null> {
  const redis = await getRedis();
  if (!redis) return null;
  try {
    const raw = await redis.get(`${SUB_PREFIX}${id}`);
    if (!raw) return null;
    if (typeof raw === "string") return JSON.parse(raw) as StoredSubscription;
    if (typeof raw === "object") return raw as StoredSubscription;
    return null;
  } catch {
    return null;
  }
}

/**
 * Updates only the prefs field on an existing subscription. The endpoint +
 * keys are immutable across pref updates — riders edit their alert config
 * without re-subscribing.
 */
export async function updatePrefs(
  id: string,
  prefsPartial: Partial<AlertPrefs>,
): Promise<StoredSubscription | null> {
  const existing = await getSubscription(id);
  if (!existing) return null;
  const prefs = mergePrefs({ ...existing.prefs, ...prefsPartial });
  const next: StoredSubscription = {
    id: existing.id,
    // Rows written before validation may carry extra fields; keep only
    // the endpoint + keys. A row that fails validation is left as-is; the
    // dispatcher refuses to send to it and it ages out with the TTL.
    sub: parsePushSubscription(existing.sub) ?? existing.sub,
    prefs,
    savedAt: Date.now(),
  };
  const redis = await getRedis();
  if (!redis) throw new Error("KV not configured");
  await redis.set(`${SUB_PREFIX}${id}`, JSON.stringify(next), {
    ex: SUB_TTL_SECONDS,
  });
  return next;
}

/**
 * Silent re-sync from a browser that already holds a subscription (lost
 * server-side, e.g. after the 2026-11-19 store overwrite). Never touches an
 * existing row's prefs: present → refresh the TTL only; missing → save with
 * default prefs. Returns whether a row was created.
 */
export async function resyncSubscription(
  sub: StoredPushSubscription,
): Promise<{ id: string; created: boolean }> {
  const redis = await getRedis();
  if (!redis) throw new Error("KV not configured");
  const id = subscriptionId(sub);
  const key = `${SUB_PREFIX}${id}`;
  const refreshed = await redis.expire(key, SUB_TTL_SECONDS);
  if (refreshed) {
    await redis.sadd(SUBS_INDEX, id);
    return { id, created: false };
  }
  return { id: await saveSubscription(sub), created: true };
}

export async function removeSubscription(id: string): Promise<void> {
  const redis = await getRedis();
  if (!redis) return;
  await redis.del(`${SUB_PREFIX}${id}`);
  await redis.srem(SUBS_INDEX, id);
}

/**
 * Used by the dispatcher only. Returns every active subscription. Single-
 * digit subscriber count expected for the foreseeable future; if this ever
 * climbs past ~500 we'd batch + paginate instead of scanning the full set.
 */
export async function listSubscriptions(): Promise<StoredSubscription[]> {
  const redis = await getRedis();
  if (!redis) return [];
  const ids = (await redis.smembers(SUBS_INDEX)) as string[];
  if (ids.length === 0) return [];
  const out: StoredSubscription[] = [];
  for (const id of ids) {
    const s = await getSubscription(id);
    if (s) {
      out.push(s);
    } else {
      // The TTL expired or the row was manually deleted — clean the index.
      await redis.srem(SUBS_INDEX, id);
    }
  }
  return out;
}
