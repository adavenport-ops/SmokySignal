// Friday weekend outlook push (B55). Auth: Bearer CRON_SECRET. helm calls
// this at 18:00 Pacific on Fridays and repeats while `remaining` > 0.
// Outside Friday 18:00–21:00 PT it does nothing unless ?dry_run=1.
// Only riders who turned the push on in /settings/alerts receive it;
// quiet hours apply; one send per Friday (announcement id weekend-<date>).

import { NextResponse } from "next/server";
import { checkCronAuth } from "@/lib/cron-auth";
import { runAnnouncement } from "@/lib/push/announce";
import {
  WEEKEND_PUSH_URL,
  wantsWeekendPush,
  weekendAnnouncementId,
  weekendPushCopy,
  weekendPushWindow,
} from "@/lib/push/weekend-push";
import { getRegistry } from "@/lib/registry";
import { resolveAllowedTails } from "@/lib/mission";
import { getRollupIndex, getRollups } from "@/lib/rollup";
import { summarizeWeekend, utcDaysForWeekend } from "@/lib/weekend-outlook";
import { ptParts } from "@/lib/rollup-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const auth = checkCronAuth(req);
  if (auth === "not_configured") return NextResponse.json({ error: "not_configured" }, { status: 500 });
  if (auth !== "ok") return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const dryRun = new URL(req.url).searchParams.get("dry_run") === "1";
  const now = Date.now();
  const friday = weekendPushWindow(now);
  if (!friday && !dryRun) {
    return NextResponse.json({ ok: true, skipped: "outside_window" });
  }

  const fleet = await getRegistry();
  const allowed = resolveAllowedTails(fleet, { roles: ["police"] });
  const index = await getRollupIndex();
  const have = new Set(index);
  const docs = await getRollups(utcDaysForWeekend(now).filter((d) => have.has(d)));
  const outlook = summarizeWeekend(docs, index, now, allowed);
  const { title, body } = weekendPushCopy(outlook);

  const r = await runAnnouncement({
    title,
    body,
    url: WEEKEND_PUSH_URL,
    announcement_id: weekendAnnouncementId(friday ?? ptParts(now).date),
    dry_run: dryRun || !friday,
    resume: true,
    ignore_quiet_hours: false,
    audience: wantsWeekendPush,
  });
  return NextResponse.json(r.body, { status: r.status });
}
