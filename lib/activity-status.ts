// Activity status (B39). As the registry grows, most tails are idle on
// any given day. Lists carry the aircraft that are actually flying this
// season; the rest step back behind a "show idle" toggle until they fly.
// Pure and client-safe.
//
// Rule:
//   up      airborne in the current snapshot. Always shown.
//   active  last flight on file ended within ACTIVE_DAYS.
//   idle    last flight on file is older than ACTIVE_DAYS.
//   unseen  no flight on file at all.
//
// Any flight makes a tail active at once, so alerts and the speed warning
// (which only ever act on airborne tails) never need this filter: an
// airborne tail is "up" by definition. The backlog's "first discovery,
// 30 days" clause needs a registry added-at date the registry does not
// keep; until it does, a new tail with no flight on file reads unseen.

export const ACTIVE_DAYS = 60;
const DAY_MS = 86_400_000;

export type ActivityStatus = "up" | "active" | "idle" | "unseen";

export function activityStatus(
  t: { up: boolean; last_flew_ts: number | null },
  nowMs: number,
): ActivityStatus {
  if (t.up) return "up";
  if (t.last_flew_ts == null || !Number.isFinite(t.last_flew_ts)) return "unseen";
  return nowMs - t.last_flew_ts <= ACTIVE_DAYS * DAY_MS ? "active" : "idle";
}

/** Shown in lists by default. */
export function isListed(s: ActivityStatus): boolean {
  return s === "up" || s === "active";
}

/** "2026-10-03" in Pacific time, for "last flew" on an idle tail. */
export function lastFlewDate(ts: number): string {
  return new Date(ts).toLocaleDateString("sv-SE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Los_Angeles",
  });
}
