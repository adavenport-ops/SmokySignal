// Agency watch (B60): daily read of agency announcement feeds. Auth:
// Bearer CRON_SECRET (Vercel cron sends it). `?dry_run=1` reads and
// extracts without writing. See lib/agency-watch/run.ts.

import { NextResponse } from "next/server";
import { checkCronAuth } from "@/lib/cron-auth";
import { runAgencyWatch } from "@/lib/agency-watch/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const auth = checkCronAuth(req);
  if (auth === "not_configured") return NextResponse.json({ error: "not_configured" }, { status: 500 });
  if (auth !== "ok") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const dryRun = new URL(req.url).searchParams.get("dry_run") === "1";
  const r = await runAgencyWatch({ dryRun });
  const failed = Object.entries(r.sources).filter(([, s]) => !s.ok).map(([id]) => id);
  return NextResponse.json({
    ok: failed.length === 0,
    at: r.at,
    dry_run: r.dryRun,
    failed,
    sources: r.sources,
    stored: r.stored,
    high: r.fresh.filter((p) => p.confidence === "high"),
    review: r.fresh.filter((p) => p.confidence === "review"),
  });
}
