// Run: npx tsx --test lib/push/sw-push.test.ts
//
// public/sw.js is plain JS served as-is, so its push handler is pinned at
// source level: renotify only when the payload asks for it and carries a
// string tag (Chrome throws on renotify without a tag), and the tag always
// falls back to a non-empty default.

import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SW = readFileSync(join(__dirname, "..", "..", "public", "sw.js"), "utf8");

test("sw.js push: tag falls back, renotify needs an explicit flag and a string tag", () => {
  assert.match(SW, /tag:\s*payload\.tag \|\| "smokey",/);
  assert.match(SW, /renotify:\s*payload\.renotify === true && typeof payload\.tag === "string",/);
});
