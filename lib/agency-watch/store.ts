// Agency watch (B60): merge and prune stored announcements. Pure.

import type { AnnouncedPatrol } from "./extract";

export type StoredPatrol = AnnouncedPatrol & {
  /** ISO timestamp our run first read it. */
  firstSeen: string;
};

export type SourceStatus = {
  ok: boolean;
  /** ISO timestamp of the run. */
  at: string;
  /** Posts read from the feed. */
  rows: number;
  /** Posts kept as announcements (high and review). */
  kept: number;
  error?: string;
};

export type WatchStatus = { at: string; sources: Record<string, SourceStatus> };

/** Entries kept at most; the oldest by publish date go first. */
export const MAX_STORED = 300;
/** Days after its end an entry is still kept (the agency pages show a year). */
export const KEEP_AFTER_END_DAYS = 400;
/** An entry with no end date is kept this many days after it was posted. */
export const KEEP_UNDATED_DAYS = 120;

function dayDiff(fromYmd: string, toYmd: string): number {
  return Math.round((Date.parse(`${toYmd}T00:00:00Z`) - Date.parse(`${fromYmd}T00:00:00Z`)) / 86_400_000);
}

/** Fresh reads replace stored ones by id and keep their firstSeen. */
export function mergePatrols(
  stored: ReadonlyArray<StoredPatrol>,
  fresh: ReadonlyArray<AnnouncedPatrol>,
  nowIso: string,
  todayYmd: string,
): StoredPatrol[] {
  const byId = new Map<string, StoredPatrol>();
  for (const s of stored) byId.set(s.id, s);
  for (const f of fresh) {
    const prev = byId.get(f.id);
    byId.set(f.id, { ...f, firstSeen: prev?.firstSeen ?? nowIso });
  }
  return [...byId.values()]
    .filter((p) => {
      if (p.end) return dayDiff(p.end, todayYmd) <= KEEP_AFTER_END_DAYS;
      return dayDiff(p.published.slice(0, 10), todayYmd) <= KEEP_UNDATED_DAYS;
    })
    .sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0))
    .slice(0, MAX_STORED);
}
