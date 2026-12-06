import { NextResponse } from "next/server";
import { FLEET } from "@/lib/seed";
import {
  getLastSource,
  peekHealthSnapshot,
  getLastAirborneTs,
} from "@/lib/snapshot";
import { cacheGet, cacheSet, hasKv } from "@/lib/cache";
import { readFeedStatus, type FeedStatusRecord } from "@/lib/feed-runtime";
import { FEED_ORDER } from "@/lib/feed-sources";
import { getPasses } from "@/lib/wsdot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 8s ceiling for each upstream probe.
const PING_TIMEOUT_MS = 8000;

async function pingUrl(url: string): Promise<"ok" | "err"> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), PING_TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    return r.ok ? "ok" : "err";
  } catch {
    return "err";
  } finally {
    clearTimeout(t);
  }
}

async function pingKv(): Promise<"ok" | "err" | "memory"> {
  if (!hasKv()) return "memory";
  const probe = `ss:health:${Date.now()}`;
  try {
    await Promise.race([
      (async () => {
        await cacheSet(probe, 1, 5);
        const v = await cacheGet<number>(probe);
        if (v !== 1) throw new Error("kv read mismatch");
      })(),
      new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error("kv timeout")), PING_TIMEOUT_MS),
      ),
    ]);
    return "ok";
  } catch {
    return "err";
  }
}

// Per-feed status from the last snapshot regen. Read from KV rather than
// probed here: adsb.lol is metered (500 requests/day without a key), so a
// health probe per hit would spend the quota the snapshot needs. Only
// whitelisted fields go out; error_code is a fixed short code, never the
// upstream error text.
const FEED_STATUS_FRESH_MS = 10 * 60 * 1000;

type PublicFeedStatus = {
  status: string;
  error_code?: string;
  latency_ms?: number;
  count?: number;
  checked_at?: string;
  /** 429 Retry-After: the feed is not asked again before this time. */
  retry_at?: string;
};

function publicFeeds(rec: FeedStatusRecord | null): {
  feeds: Record<string, PublicFeedStatus>;
  anyRegionalOk: boolean;
} {
  const feeds: Record<string, PublicFeedStatus> = {};
  let anyRegionalOk = false;
  const fresh = rec != null && Date.now() - rec.at < FEED_STATUS_FRESH_MS;
  for (const src of FEED_ORDER) {
    const f = rec?.feeds.find((x) => x.src === src) as
      | (FeedStatusRecord["feeds"][number] & { at?: number })
      | undefined;
    if (!f) {
      feeds[src] = { status: "unknown" };
      continue;
    }
    const out: PublicFeedStatus = { status: f.status };
    if (f.error_code) out.error_code = f.error_code;
    if (typeof f.latency_ms === "number") out.latency_ms = f.latency_ms;
    if (typeof f.count === "number") out.count = f.count;
    if (typeof f.retry_at === "number") out.retry_at = new Date(f.retry_at).toISOString();
    if (typeof f.at === "number") out.checked_at = new Date(f.at).toISOString();
    feeds[src] = out;
    if (fresh && f.status === "ok") anyRegionalOk = true;
  }
  return { feeds, anyRegionalOk };
}

export async function GET() {
  const adsbfiUrl =
    "https://opendata.adsb.fi/api/v3/lat/47.6/lon/-122.3/dist/1";

  const [
    kv,
    adsbfi,
    snap,
    last_airborne_ts,
    wsdotRead,
  ] = await Promise.all([
    pingKv(),
    pingUrl(adsbfiUrl),
    peekHealthSnapshot(),
    getLastAirborneTs(),
    getPasses(),
  ]);
  let feedRecord: FeedStatusRecord | null = null;
  try {
    feedRecord = await readFeedStatus();
  } catch (e) {
    console.warn("[health] feed status read failed:", e);
  }
  const { feeds, anyRegionalOk } = publicFeeds(feedRecord);

  // Counts derived from the cached snapshot. live_seen_count = unique
  // aircraft (union across feeds) in the region before fleet filtering;
  // airborne_count = how many of OUR fleet are airborne. Together they
  // discriminate failure modes (parser broken vs. fleet just not flying).
  const airborne_count = snap
    ? snap.aircraft.filter((a) => a.airborne).length
    : null;
  const live_seen_count = snap?.live_seen_count ?? null;
  // Lets us discriminate "cron isn't running" (stale snapshot, age >> 60s)
  // from "no airborne fleet" (fresh snapshot, airborne_count = 0).
  const snapshot_age_s = snap
    ? Math.max(0, Math.round((Date.now() - snap.fetched_at) / 1000))
    : null;

  // The app is useful while any regional feed works: adsb.fi answering the
  // probe above, or another regional feed (adsb.lol) answering on the last
  // regen. KV is optional (in-memory fallback exists).
  const ok = adsbfi === "ok" || anyRegionalOk;
  // How long since the fleet was last refreshed. The helm pinger
  // (scripts/helm-pinger/, every 30s) and the Vercel cron both regenerate the
  // snapshot, so its age is the liveness signal; the retired GitHub
  // heartbeat workflow no longer writes one. When no snapshot is cached,
  // fall back to the last per-feed sample time.
  const last_refresh_age_s =
    snapshot_age_s ??
    (feedRecord
      ? Math.max(0, Math.round((Date.now() - feedRecord.at) / 1000))
      : null);

  return NextResponse.json({
    ok,
    kv,
    adsbfi,
    airborne_count,
    live_seen_count,
    // B34b: registry tails found outside the circle by the adsb.fi hex list.
    ...(snap?.hexlist ? { hexlist: snap.hexlist } : {}),
    snapshot_age_s,
    last_airborne_ts: last_airborne_ts
      ? new Date(last_airborne_ts).toISOString()
      : null,
    last_refresh_age_s,
    feeds,
    // WSDOT Traveler API (B65): ok, unauthorized, unset or error; cached 10 min.
    wsdot: { status: wsdotRead.status, passes: wsdotRead.passes.length },
    feeds_checked_at: feedRecord ? new Date(feedRecord.at).toISOString() : null,
    tails: FLEET.length,
    source_last: getLastSource(),
    ts: new Date().toISOString(),
  });
}
