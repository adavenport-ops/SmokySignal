// Run: npx tsx --test lib/siri-help.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  SIRI_HELP_ANCHORS,
  SIRI_HELP_DESCRIPTION,
  SIRI_HELP_PATH,
  SIRI_HELP_TITLE,
  SPOKEN_STATUS_URL,
} from "./siri-help";
import { formatBeaconSpeech } from "./beacon";
import { allNavItems } from "./nav";
import { STATIC_ROUTES } from "./seo/site";
import { KEY_PAGES } from "./seo/llms";
import { urlsForChangedFiles } from "./seo/indexnow";
import { embedRegionOptions } from "./embed";

const MD = fs.readFileSync(path.join(process.cwd(), "content", "help-siri.md"), "utf8");

function headingSlugs(md: string): string[] {
  return md
    .split("\n")
    .filter((l) => /^#{1,6} /.test(l))
    .map((l) =>
      l
        .replace(/^#+\s+/, "")
        .replace(/\*\*/g, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, "")
        .replace(/ /g, "-"),
    );
}

test("anchors are headings on the page", () => {
  const slugs = headingSlugs(MD);
  for (const [key, id] of Object.entries(SIRI_HELP_ANCHORS)) {
    assert.ok(slugs.includes(id), `${key}: #${id} not in ${slugs.join(", ")}`);
  }
});

test("the page quotes the exact sentences the endpoint speaks", () => {
  const said = [
    formatBeaconSpeech({ state: "up", count: 1, fetched_at: 0, age_s: 0 }),
    formatBeaconSpeech({ state: "down", count: 0, fetched_at: 0, age_s: 0 }),
    formatBeaconSpeech({ state: "stale", count: 0, fetched_at: null, age_s: null }),
  ].map((s) => s.trim());
  for (const s of said) assert.ok(MD.includes(s), `page missing "${s}"`);
});

test("steps name the two Shortcuts actions and the URL", () => {
  assert.ok(MD.includes(SPOKEN_STATUS_URL));
  assert.match(MD, /Get Contents of URL/);
  assert.match(MD, /Speak Text/);
  assert.match(MD, /Allow Siri When Locked/);
  assert.ok(MD.indexOf("Get Contents of URL") < MD.indexOf("Speak Text"));
});

test("the region example uses a real region id", () => {
  const m = /status\.say\?region=([a-z_]+)/.exec(MD);
  assert.ok(m, "has a region example");
  assert.ok(embedRegionOptions().some((r) => r.id === m![1]));
});

test("copy follows the brand voice", () => {
  const text = [MD, SIRI_HELP_TITLE, SIRI_HELP_DESCRIPTION].join("\n");
  assert.ok(!/[A-Za-z]!(\s|$|")/.test(text), "no exclamation marks");
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text), "no emoji");
  assert.ok(!/police|\bcops?\b|law enforcement|drone|\bevade\b|\bSmoky\b/i.test(text), "no voice-gate words");
});

test("the page is in the nav, the sitemap, llms.txt and IndexNow, and iPhone setup links it", () => {
  assert.ok(allNavItems().some((i) => i.href === SIRI_HELP_PATH));
  assert.ok(STATIC_ROUTES.some((r) => r.path === SIRI_HELP_PATH));
  assert.ok(KEY_PAGES.some((p) => p.path === SIRI_HELP_PATH));
  assert.ok(urlsForChangedFiles(["content/help-siri.md"]).some((u) => u.endsWith(SIRI_HELP_PATH)));
  assert.ok(urlsForChangedFiles(["app/help/siri/page.tsx"]).some((u) => u.endsWith(SIRI_HELP_PATH)));
  const iphone = fs.readFileSync(path.join(process.cwd(), "content", "help-iphone.md"), "utf8");
  assert.ok(iphone.includes(`](${SIRI_HELP_PATH})`));
});
