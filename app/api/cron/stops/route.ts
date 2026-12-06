// Traffic stops (B60c): daily rebuild of the stops grid from the Seattle
// and Everett open data. Auth: Bearer CRON_SECRET (Vercel cron sends
// it). `?dry_run=1` reads and folds without writing. lib/stops/run.ts.

import { NextResponse } from "next/server";
import { checkCronAuth } from "@/lib/cron-auth";
import { runStops } from "@/lib/stops/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const auth = checkCronAuth(req);
  if (auth === "not_configured") return NextResponse.json({ error: "not_configured" }, { status: 500 });
  if (auth !== "ok") return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const dryRun = new URL(req.url).searchParams.get("dry_run") === "1";
  const r = await runStops({ dryRun });
  return NextResponse.json(r, { status: r.cells > 0 ? 200 : 502 });
}
