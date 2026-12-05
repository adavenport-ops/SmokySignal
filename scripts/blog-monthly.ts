// Monthly data report generator (B44). A DRAFT: writes
// content/blog-drafts/<month>-monthly-report.md, which the blog does not
// read. A person edits it, then moves it to content/blog/ to publish.
//
//   npm run blog:monthly -- --month 2026-11 [--dry-run] [--force] [--base URL]
//
// Reads only PUBLIC prod endpoints: GET /api/history, four calls (every
// tail and Smokey class, this month and last). The fold and the markdown
// live in lib/blog-monthly.ts (tested).

import fs from "node:fs";
import path from "node:path";
import type { HistoryBody } from "../lib/history-core";
import { todayPt } from "../lib/pt-range";
import { foldMonth, isMonth, monthRange, monthlySlug, renderMonthlyMarkdown } from "../lib/blog-monthly";
import { voiceViolations } from "../lib/blog-weekly";

const DEFAULT_BASE = "https://smokysignal.app";
const ROOT = process.cwd();

function usage(msg?: string): never {
  if (msg) console.error(`blog-monthly: ${msg}`);
  console.error("usage: npm run blog:monthly -- --month YYYY-MM [--dry-run] [--force] [--base URL]");
  process.exit(2);
}

async function getHistory(base: string, from: string, to: string, mission: string | null): Promise<HistoryBody> {
  const q = new URLSearchParams({ from, to });
  if (mission) q.set("mission", mission);
  const url = `${base}/api/history?${q}`;
  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { accept: "application/json", "user-agent": "smokysignal-blog-monthly" },
        redirect: "follow",
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) return (await res.json()) as HistoryBody;
      lastErr = `${res.status} ${(await res.text()).slice(0, 200)}`;
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      lastErr = String(e);
    }
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
  throw new Error(`GET ${url} failed: ${lastErr}`);
}

async function main() {
  const argv = process.argv.slice(2);
  let month = "";
  let dryRun = false;
  let force = false;
  let base = DEFAULT_BASE;
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    if (k === "--month") month = argv[++i] ?? "";
    else if (k.startsWith("--month=")) month = k.slice("--month=".length);
    else if (k === "--dry-run") dryRun = true;
    else if (k === "--force") force = true;
    else if (k === "--base") base = (argv[++i] ?? "").replace(/\/+$/, "");
    else usage(`unknown option ${k}`);
  }
  if (!isMonth(month)) usage("--month must be YYYY-MM");
  if (!/^https?:\/\/[^/]+$/.test(base)) usage("--base must be an origin like https://smokysignal.app");
  const r = monthRange(month);
  if (r.to >= todayPt(Date.now())) usage(`${month} is not over yet (Pacific)`);

  const all = await getHistory(base, r.from, r.to, null);
  const smokey = await getHistory(base, r.from, r.to, "police");
  const prevAll = await getHistory(base, r.prevFrom, r.prevTo, null);
  const prevSmokey = await getHistory(base, r.prevFrom, r.prevTo, "police");
  if (!smokey.filter?.mission_applied) throw new Error("mission filter not applied on the Smokey read");

  const stats = foldMonth({ month, all, smokey, prevAll, prevSmokey });
  const md = renderMonthlyMarkdown(stats, { generatedOn: todayPt(Date.now()), sourceHost: new URL(base).hostname });

  const bad = md
    .split("\n")
    .map((line, i) => ({ line: i + 1, hits: line === "---" ? [] : voiceViolations(line) }))
    .filter((x) => x.hits.length > 0);
  if (bad.length > 0) {
    for (const b of bad) console.error(`blog-monthly: voice gate would fail line ${b.line}: ${b.hits.join(", ")}`);
    process.exit(1);
  }

  const file = path.join(ROOT, "content", "blog-drafts", `${monthlySlug(month)}.md`);
  if (dryRun) {
    process.stdout.write(md);
    console.error(`blog-monthly: dry run, would write ${path.relative(ROOT, file)}`);
    return;
  }
  if (fs.existsSync(file) && !force) {
    console.error(`blog-monthly: ${path.relative(ROOT, file)} exists; pass --force to overwrite`);
    process.exit(3);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, md);
  console.error(`blog-monthly: wrote ${path.relative(ROOT, file)} (draft; move to content/blog/ to publish)`);
}

main().catch((e) => {
  console.error(`blog-monthly: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
