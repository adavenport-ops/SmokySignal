// Run: npx tsx --test lib/seo/alias-redirect.test.ts
//
// The misspelt alias host (smokeysignal.app) 308s page requests to the
// canonical origin and leaves /api/, /_next/ and /sw.js alone. Next
// anchors `has` host values and compiles `source` with path-to-regexp;
// these regexes mirror both so a typo in next.config.mjs shows up here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { SITE_URL } from "./site";

type Redirect = { source: string; destination: string; permanent?: boolean; has?: { type: string; value?: string }[] };
type NextConfigModule = {
  default: { redirects: () => Promise<Redirect[]> };
  ALIAS_HOSTS: string;
  CANONICAL_ORIGIN: string;
};

// A variable specifier keeps tsc from asking for a .d.mts for the config.
const CONFIG_PATH = "../../next.config.mjs";
const config = (): Promise<NextConfigModule> => import(CONFIG_PATH);

async function aliasRule(): Promise<Redirect> {
  const all = (await (await config()).default.redirects()) ?? [];
  const r = all.find((x) => x.has?.some((h) => h.type === "host"));
  assert.ok(r, "an alias-host redirect exists");
  return r;
}

test("alias redirect: canonical origin matches SITE_URL, permanent, host-scoped", async () => {
  const { ALIAS_HOSTS, CANONICAL_ORIGIN } = await config();
  assert.equal(CANONICAL_ORIGIN, SITE_URL);
  const r = await aliasRule();
  assert.equal(r.permanent, true);
  assert.equal(r.destination, `${SITE_URL}/:path`);
  assert.deepEqual(r.has, [{ type: "host", value: ALIAS_HOSTS }]);
});

test("alias redirect: only the misspelt hosts match", async () => {
  const { ALIAS_HOSTS } = await config();
  const host = new RegExp(`^${ALIAS_HOSTS}$`);
  for (const h of ["smokeysignal.app", "www.smokeysignal.app"]) assert.ok(host.test(h), h);
  for (const h of ["www.smokysignal.app", "smokysignal.app", "smokeysignal.app.evil.com", "xsmokeysignal.app"])
    assert.ok(!host.test(h), h);
});

test("alias redirect: pages move, api, chunks and the service worker stay", async () => {
  const r = await aliasRule();
  const m = /^\/:path\((.*)\)$/.exec(r.source);
  assert.ok(m, r.source);
  const path = new RegExp(`^/${m[1]}$`);
  for (const p of ["/", "/radar", "/plane/N305DK", "/sw.json", "/apiary", "/blog/feed.xml"]) assert.ok(path.test(p), p);
  for (const p of ["/api/status.json", "/api/push/resync", "/_next/static/chunks/x.js", "/sw.js"])
    assert.ok(!path.test(p), p);
});
