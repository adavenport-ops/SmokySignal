// Agency watch (B60): the daily run. Reads every WATCH_SOURCES feed,
// runs the rules in extract.ts, merges into KV. Called by
// /api/cron/agency-watch (Vercel cron, once a day). A source that fails
// keeps its stored entries and records the error in agencywatch:status.
// Cost: one function call and about ten small fetches a day, no model.

import { getRedis, cacheGet, cacheSet } from "../cache";
import { AGENCY_WATCH_ITEMS_KEY, AGENCY_WATCH_STATUS_KEY } from "../storage-keys";
import { extractPatrol, looksLikeAnnouncement, pacificYmd, type AnnouncedPatrol } from "./extract";
import { htmlToText, parseRss, parseWpPosts, type RawPost } from "./parse";
import { WATCH_SOURCES, type WatchSource } from "./sources";
import { mergePatrols, type SourceStatus, type StoredPatrol, type WatchStatus } from "./store";

const UA = "SmokySignal/1.0 (+https://www.smokysignal.app/help/announced)";
const FETCH_TIMEOUT_MS = 10_000;
const MAX_BODY = 3_000_000;
/** Article pages fetched per run when a feed gives only a summary. */
const MAX_ENRICH = 6;
const FALLBACK_TTL_S = 60 * 60 * 24 * 30;

async function getText(url: string, accept: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "user-agent": UA, accept },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  return text.length > MAX_BODY ? text.slice(0, MAX_BODY) : text;
}

async function readSource(src: WatchSource): Promise<RawPost[]> {
  if (src.kind === "wp-json") {
    const body = await getText(src.url, "application/json");
    return parseWpPosts(JSON.parse(body), src.id, src.agency);
  }
  return parseRss(await getText(src.url, "application/rss+xml, application/xml, text/xml"), src.id, src.agency);
}

// CivicPlus news flash bodies sit in a Froala "fr-view" block.
function articleText(html: string): string {
  const m = /<div[^>]+class="[^"]*\bfr-view\b[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i.exec(html);
  return htmlToText(m?.[1] ?? html);
}

async function readStored(): Promise<StoredPatrol[]> {
  const r = await getRedis();
  const v = r ? await r.get<StoredPatrol[]>(AGENCY_WATCH_ITEMS_KEY) : await cacheGet<StoredPatrol[]>(AGENCY_WATCH_ITEMS_KEY);
  return Array.isArray(v) ? v : [];
}

async function writeKey(key: string, value: unknown): Promise<void> {
  const r = await getRedis();
  if (r) await r.set(key, value as never);
  else await cacheSet(key, value, FALLBACK_TTL_S);
}

export type WatchRunResult = {
  at: string;
  dryRun: boolean;
  sources: Record<string, SourceStatus>;
  fresh: AnnouncedPatrol[];
  stored: number;
};

export async function runAgencyWatch(opts: { dryRun?: boolean; now?: number } = {}): Promise<WatchRunResult> {
  const nowMs = opts.now ?? Date.now();
  const at = new Date(nowMs).toISOString();
  const sources: Record<string, SourceStatus> = {};
  const fresh: AnnouncedPatrol[] = [];
  let enriched = 0;

  await Promise.all(
    WATCH_SOURCES.map(async (src) => {
      try {
        const posts = await readSource(src);
        let kept = 0;
        for (const post of posts) {
          let p = extractPatrol(post);
          // A feed summary without dates: read the article once.
          if (
            p?.confidence === "review" &&
            src.kind === "rss" &&
            post.text.length < 600 &&
            enriched < MAX_ENRICH &&
            looksLikeAnnouncement(`${post.title}. ${post.text}`)
          ) {
            enriched++;
            try {
              const full = articleText(await getText(post.url, "text/html"));
              p = extractPatrol({ ...post, text: full.slice(0, 8000) }) ?? p;
            } catch {
              /* keep the summary's reading */
            }
          }
          if (p) {
            fresh.push(p);
            kept++;
          }
        }
        sources[src.id] = { ok: true, at, rows: posts.length, kept };
      } catch (e) {
        sources[src.id] = { ok: false, at, rows: 0, kept: 0, error: String((e as Error)?.message ?? e).slice(0, 200) };
      }
    }),
  );

  const merged = mergePatrols(await readStored(), fresh, at, pacificYmd(nowMs));
  if (!opts.dryRun) {
    await writeKey(AGENCY_WATCH_ITEMS_KEY, merged);
    const status: WatchStatus = { at, sources };
    await writeKey(AGENCY_WATCH_STATUS_KEY, status);
  }
  return { at, dryRun: Boolean(opts.dryRun), sources, fresh, stored: merged.length };
}
