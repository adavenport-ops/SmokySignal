#!/usr/bin/env node
// Local preflight: the gate every PR passes before merge while GitHub
// Actions stays off (decision 2026-12-04: no CI on this repo; the agent
// that writes the code tests it). Mirrors .github/workflows/build.yml and
// voice-gate.yml, plus a secret scan of the diff.
//
//   npm run preflight            # full: secrets, voice, typecheck, lint, tests, build
//   npm run preflight -- --fast  # skips lint and build while iterating
//
// Exit 0 only when every step passes. Diff base is origin/main.

import { execSync, spawnSync } from "node:child_process";

const fast = process.argv.includes("--fast");

// Names of secrets a 2026-05 autonomous loop once leaked. A value after
// one of these in an added line fails the gate; the bare name (docs,
// .env.example with an empty value, process.env reads) does not.
const SECRET_NAMES = [
  "ADMIN_PASSCODE",
  "CRON_SECRET",
  "KV_REST_API_TOKEN",
  "KV_REST_API_READ_ONLY_TOKEN",
  "KV_URL",
  "VAPID_PRIVATE_KEY",
  "OPENSKY_CLIENT_SECRET",
  "TELEGRAM_BOT_TOKEN",
  "ADSBLOL_API_KEY",
];
const SECRET_RE = new RegExp(`\\b(${SECRET_NAMES.join("|")})\\s*[=:]\\s*["']?([A-Za-z0-9_\\-+/.]{12,})`);
// Generic high-risk shapes, wherever they appear.
const SHAPES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bsk-[A-Za-z0-9_-]{24,}/,
  /https:\/\/[a-z0-9-]+\.upstash\.io\b.*token/i,
];

function sh(cmd) {
  return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function step(name, fn) {
  const t = Date.now();
  process.stdout.write(`▸ ${name} … `);
  try {
    const note = fn();
    console.log(`ok ${((Date.now() - t) / 1000).toFixed(1)}s${note ? ` (${note})` : ""}`);
  } catch (e) {
    console.log("FAIL");
    console.error(String(e?.message ?? e).trim());
    process.exit(1);
  }
}

function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} exited ${r.status}`);
}

let base = "origin/main";
try {
  sh("git rev-parse --verify origin/main");
} catch {
  base = "HEAD";
}

step("secret scan (diff vs origin/main, staged and unstaged)", () => {
  const diff = sh(`git diff ${base} --unified=0 --no-color`);
  const untracked = sh("git ls-files --others --exclude-standard")
    .split("\n")
    .filter(Boolean)
    .filter((f) => !f.startsWith(".env"));
  const hits = [];
  let file = "";
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) file = line.slice(6);
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    if (SECRET_RE.test(line) || SHAPES.some((r) => r.test(line))) hits.push(`${file}: ${line.slice(0, 120)}`);
  }
  for (const f of untracked) {
    let text = "";
    try {
      text = sh(`cat ${JSON.stringify(f)}`);
    } catch {
      continue;
    }
    if (SECRET_RE.test(text) || SHAPES.some((r) => r.test(text))) hits.push(`${f}: (untracked file)`);
  }
  const envTracked = sh("git ls-files").split("\n").filter((f) => /^\.env(\.|$)/.test(f) && f !== ".env.example");
  if (envTracked.length) hits.push(`tracked env files: ${envTracked.join(", ")}`);
  if (hits.length) throw new Error(`possible secrets:\n  ${hits.join("\n  ")}`);
  return `${diff.split("\n").filter((l) => l.startsWith("+")).length} added lines`;
});

step("voice gate (changed files)", () => {
  const changed = sh(`git diff --name-only ${base}`) + sh("git ls-files --others --exclude-standard");
  const r = spawnSync("node", [".github/scripts/voice-gate.mjs"], { input: changed, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${r.stdout}\n${r.stderr}`);
  const findings = (() => {
    try {
      return JSON.parse(r.stdout);
    } catch {
      return null;
    }
  })();
  const n = Array.isArray(findings?.p1) ? findings.p1.length : 0;
  if (n) for (const f of findings.p1) console.log(`\n    P1 ${JSON.stringify(f)}`);
  return n ? `${n} P1 nudges` : "";
});

step("typecheck", () => run("npx", ["tsc", "--noEmit"]));
if (!fast) step("lint", () => run("npm", ["run", "--silent", "lint"]));
step("unit tests", () => run("npm", ["test", "--silent"]));
if (!fast) {
  step("build (Vercel-equivalent env)", () =>
    run("npm", ["run", "--silent", "build"], { VERCEL: "1", NEXT_PUBLIC_MAPTILER_KEY: process.env.NEXT_PUBLIC_MAPTILER_KEY || "preflight-placeholder" }),
  );
}
console.log("preflight: all green");
