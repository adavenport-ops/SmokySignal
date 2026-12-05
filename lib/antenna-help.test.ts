// Run: npx tsx --test lib/antenna-help.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ANTENNA_HELP_DESCRIPTION, ANTENNA_HELP_PATH, ANTENNA_HELP_TITLE, FEED_NETWORKS } from "./antenna-help";
import { allNavItems } from "./nav";
import { STATIC_ROUTES } from "./seo/site";
import { KEY_PAGES } from "./seo/llms";
import { urlsForChangedFiles } from "./seo/indexnow";
import type { FeedSrc } from "./types";

const MD = fs.readFileSync(path.join(process.cwd(), "content", "help-antenna.md"), "utf8");

test("the page names every network SmokySignal reads, and only those as required", () => {
  for (const n of FEED_NETWORKS) assert.ok(MD.includes(`**${n}**`), `${n} named in the steps`);
  // Keep FEED_NETWORKS in step with the live feeds (airplanes.live is off until approved).
  const live: FeedSrc[] = ["fi", "lol"];
  assert.equal(FEED_NETWORKS.length, live.length);
});

test("copy follows the brand voice and never asks for an exact home position", () => {
  const text = [MD, ANTENNA_HELP_TITLE, ANTENNA_HELP_DESCRIPTION].join("\n");
  assert.ok(!/[A-Za-z]!(\s|$|")/.test(text), "no exclamation marks");
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text), "no emoji");
  assert.ok(!/police|\bcops?\b|law enforcement|drone|\bevade\b|\bSmoky\b/i.test(text), "no voice-gate words");
  assert.match(MD, /Round your position/);
});

test("the page is in the nav, the sitemap, llms.txt and IndexNow", () => {
  assert.ok(allNavItems().some((i) => i.href === ANTENNA_HELP_PATH));
  assert.ok(STATIC_ROUTES.some((r) => r.path === ANTENNA_HELP_PATH));
  assert.ok(KEY_PAGES.some((p) => p.path === ANTENNA_HELP_PATH));
  assert.ok(urlsForChangedFiles(["content/help-antenna.md"]).some((u) => u.endsWith(ANTENNA_HELP_PATH)));
});

test("every coverage note links here", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "components", "CoverageNote.tsx"), "utf8");
  assert.match(src, /ANTENNA_HELP_PATH/);
});
