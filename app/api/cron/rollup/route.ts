// Vercel cron — writes the permanent daily rollup (lib/rollup.ts).
// Builds yesterday (UTC) and backfills every stored track day that is
// missing from rollup:index, back to the first day on record. Then
// refreshes meta:data_since (lib/data-since.ts). Idempotent: a re-run
// overwrites the same keys with the same content.
// Schedule: 09:15 UTC daily (01:15 PST / 02:15 PDT), well after the
// UTC day it summarizes has closed. Auth: Bearer CRON_SECRET.
// Last, a best-effort IndexNow ping for every sitemap URL, new /flight
// pages and blog posts (lib/seo/indexnow-server.ts; production only,
// deduped in KV, so each URL goes out once).

import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { getRedis, hasKv } from "@/lib/cache";
import { runRollup } from "@/lib/rollup";
import { ensureKvIndexes, type IndexBuild } from "@/lib/kv-indexes";
import { refreshDataSince } from "@/lib/data-since";
import { backfillActivityArchive } from "@/lib/activity";
import { pingIndexNow, type PingResult } from "@/lib/seo/indexnow-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Leave headroom under maxDuration for the in-flight days to finish.
const BUDGET_MS = 45_000;
// The follow-up steps each scan the keyspace; skip them (tomorrow's run
// picks them up) once the run is past this point.
const FOLLOWUP_CUTOFF_MS = 40_000;

function digest(s: string): Buffer {
  return createHash("sha256").update(s, "utf8").digest();
}

/**
 * Constant-time Bearer check. Both sides are hashed to fixed-length
 * digests so neither the compare nor a length mismatch leaks timing.
 * Fails closed when CRON_SECRET is unset or empty.
 */
function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization");
  if (typeof header !== "string") return false;
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "not_configured" }, { status: 500 });
  }
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasKv()) {
    return NextResponse.json({ error: "kv_not_configured" }, { status: 500 });
  }

  const started = Date.now();
  // One-time key index build (B12, lib/kv-indexes.ts); a no-op once the
  // marker exists. First, so the rollup's own key listing uses the index.
  let indexes: IndexBuild | null = null;
  try {
    const redis = await getRedis();
    if (redis) indexes = await ensureKvIndexes(redis);
  } catch (e) {
    console.warn("[cron/rollup] ensureKvIndexes failed:", e);
  }
  try {
    const { built, upgraded, remaining } = await runRollup({
      nowMs: started,
      deadlineMs: started + BUDGET_MS,
    });
    // Recompute the first day on record. Best-effort.
    let dataSince: string | null = null;
    try {
      if (Date.now() - started < FOLLOWUP_CUTOFF_MS) dataSince = (await refreshDataSince()).data_since;
    } catch (e) {
      console.warn("[cron/rollup] refreshDataSince failed:", e);
    }
    // Copy anything still in the capped activity:feed into the permanent
    // per-day archive. Idempotent and best-effort.
    let activity: { copied: number; days: number } | null = null;
    try {
      if (Date.now() - started < FOLLOWUP_CUTOFF_MS) activity = await backfillActivityArchive();
    } catch (e) {
      console.warn("[cron/rollup] backfillActivityArchive failed:", e);
    }
    // Tell IndexNow about new pages. Never fails the run, and waits for
    // tomorrow when the rollup used most of the budget. The sitemap read
    // (up to 5 s) only runs with time to spare.
    let indexnow: PingResult | null = null;
    try {
      const elapsed = Date.now() - started;
      if (elapsed < 48_000) indexnow = await pingIndexNow(Date.now(), { sitemap: elapsed < 40_000 });
    } catch (e) {
      console.warn("[cron/rollup] indexnow ping failed:", e);
    }
    return NextResponse.json({
      ok: true,
      indexes,
      data_since: dataSince,
      activity_archived: activity,
      indexnow,
      built,
      upgraded,
      remaining,
      elapsed_ms: Date.now() - started,
    });
  } catch (e) {
    console.error("[cron/rollup] failed:", e);
    return NextResponse.json({ error: "rollup_failed" }, { status: 500 });
  }
}
