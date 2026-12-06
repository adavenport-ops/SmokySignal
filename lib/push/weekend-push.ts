// Friday weekend outlook push (B55). Pure: the send window, the
// announcement id and the copy. The route (app/api/cron/weekend-push)
// does the I/O through runAnnouncement with an opt-in audience, so the
// idempotency, resume and quiet-hours rules are the announcement's.
//
// helm calls the route at 18:00 Pacific on Fridays (launchd, catches up
// on wake); the window runs to 21:00 so a Mac that slept through 18:00
// still sends, and never later.

import { ptParts } from "../rollup-core";
import { hourSpan, type WeekendDayOutlook, type WeekendOutlook } from "../weekend-outlook";
import { BODY_MAX, TITLE_MAX } from "./announce";
import type { StoredSubscription } from "./types";

export const WEEKEND_PUSH_FROM_H = 18;
export const WEEKEND_PUSH_UNTIL_H = 21;
export const WEEKEND_PUSH_URL = "/weekend";

/** Friday's Pacific date when `nowMs` is inside the send window, else null. */
export function weekendPushWindow(nowMs: number): string | null {
  const t = ptParts(nowMs);
  if (t.dow !== 5) return null;
  if (t.hour < WEEKEND_PUSH_FROM_H || t.hour >= WEEKEND_PUSH_UNTIL_H) return null;
  return t.date;
}

/** One send per Friday. Fits ANNOUNCE_ID_RE. */
export function weekendAnnouncementId(fridayPt: string): string {
  return `weekend-${fridayPt}`;
}

/** Riders who turned the Friday push on. */
export function wantsWeekendPush(s: StoredSubscription): boolean {
  return s.prefs?.weekend === true;
}

function dayLine(d: WeekendDayOutlook): string {
  const name = d.kind === "sat" ? "Sat" : "Sun";
  if (d.past.length === 0) return `${name}: no data yet`;
  const hour = d.topHours[0];
  const busy = hour && d.flewDays > 0 ? `, busiest ${hourSpan(hour.hour).slice(0, 5)}` : "";
  return `${name}: up ${d.flewDays} of the last ${d.past.length}${busy}`;
}

/** Title and body in brand voice: no exclamation marks, no emoji, 24-hour. */
export function weekendPushCopy(o: WeekendOutlook): { title: string; body: string } {
  const title = "Weekend outlook";
  let body = `${dayLine(o.sat)}. ${dayLine(o.sun)}. History, not a promise.`;
  if (body.length > BODY_MAX) body = `${dayLine(o.sat)}. ${dayLine(o.sun)}.`;
  return { title: title.slice(0, TITLE_MAX), body: body.slice(0, BODY_MAX) };
}
