import { test } from "node:test";
import assert from "node:assert/strict";
import { STORY, STORY_FAQ, STORY_LEDE } from "./story";
import { ORBIT, orbitMarkPaths, orbitPath } from "./brand/orbit";
import { blipPaths, hatPaths, markPaths } from "./brand/glyph";

const visible = (): string[] => [
  STORY_LEDE,
  ...STORY.flatMap((c) => [c.eyebrow, c.title, ...c.paras, ...c.sources.map((s) => s.label), c.more?.label ?? ""]),
];

test("story copy keeps the brand voice", () => {
  for (const line of visible()) {
    assert.ok(!/!/.test(line), `exclamation: ${line}`);
    assert.ok(!/\b(police|cops?|law enforcement)\b/i.test(line), `banned word: ${line}`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(line), `emoji: ${line}`);
    assert.ok(!/Smoky\b(?!Signal)/.test(line), `"Smoky" without the e: ${line}`);
  }
});

test("story chapters: four, in order, every source a full https link", () => {
  assert.deepEqual(STORY.map((c) => c.id), ["hat", "radio", "bird", "signal"]);
  assert.deepEqual(STORY.map((c) => c.numeral), ["I", "II", "III", "IV"]);
  for (const c of STORY) for (const s of c.sources) assert.match(s.href, /^https:\/\//);
});

test("story FAQ answers are visible paragraphs, sentence for sentence", () => {
  const paras = STORY.flatMap((c) => c.paras).join(" ");
  for (const e of STORY_FAQ) {
    for (const sentence of e.answer.split(/(?<=\.)\s+/)) assert.ok(paras.includes(sentence), sentence);
  }
});

test("markPaths is exactly the blip plus the hat", () => {
  assert.equal(markPaths(), blipPaths() + hatPaths());
  assert.equal(markPaths("#123456"), blipPaths("#123456") + hatPaths("#123456"));
});

test("orbit lap starts and ends at the front of the track, clear of the crown", () => {
  const p = orbitPath();
  const front = `${ORBIT.cx} ${ORBIT.cy + ORBIT.ry}`;
  assert.ok(p.startsWith(`M ${front} `), p);
  assert.ok(p.endsWith(front), p);
  // Blip radius 2.6 at the front must stay above the crown's lowest top point (y 17).
  assert.ok(ORBIT.cy + ORBIT.ry + 2.6 < 18, "blip would touch the crown");
  const svg = orbitMarkPaths({ hat: "#111", blip: "#eee" });
  assert.ok(svg.includes('class="ss-orbit-live"') && svg.includes('class="ss-orbit-still"'));
  assert.ok(svg.includes("<animateMotion"));
});
