// Agency watch (B60): announced emphasis patrols as JSON. Hand-filled
// entries (data/announced-patrols.json) and the daily feed read, upcoming
// and live, plus those that ended in the last 30 days, each with its source.

import { NextResponse } from "next/server";
import { getAnnouncedPatrols, getWatchStatus, feedPublishOn } from "@/lib/agency-watch/read";
import { pacificYmd } from "@/lib/agency-watch/extract";
import { NOT_WATCHED, WATCH_SOURCES } from "@/lib/agency-watch/sources";
import { addDays } from "@/lib/pt-range";

export const revalidate = 600;

export async function GET() {
  const today = pacificYmd(Date.now());
  const since = addDays(today, -30);
  const [items, status] = await Promise.all([getAnnouncedPatrols(), getWatchStatus()]);
  const shown = items.filter((p) => p.end >= since).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return NextResponse.json(
    {
      today,
      items: shown,
      feed_published: feedPublishOn(),
      last_run: status?.at ?? null,
      sources: WATCH_SOURCES.map((s) => ({
        id: s.id,
        agency: s.agency,
        label: s.label,
        ok: status?.sources[s.id]?.ok ?? null,
      })),
      not_watched: NOT_WATCHED,
      method:
        "Feed entries are read once a day from agency feeds; dates, roads and counties are pulled by fixed rules, not a model, and an entry shows only with a date range and a place. File entries are added by hand from public releases. Source link on every entry.",
    },
    { headers: { "cache-control": "public, s-maxage=600, stale-while-revalidate=3600" } },
  );
}
