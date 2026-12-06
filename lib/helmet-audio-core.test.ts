// Run: npx tsx --test lib/helmet-audio-core.test.ts
//
// Helmet audio (B61): defaults change nothing, values clamp to their
// ranges, junk storage falls back, local-only picks an offline voice.

import { test } from "node:test";
import assert from "node:assert/strict";
import { HELMET_AUDIO_DEFAULTS, normalizeHelmetAudio, parseHelmetAudio, pickVoice } from "./helmet-audio-core";

test("defaults: no lead, words on, any voice, normal rate", () => {
  assert.deepEqual(HELMET_AUDIO_DEFAULTS, { wakeLeadMs: 0, tonesOnly: false, localVoicesOnly: false, rate: 1 });
  assert.deepEqual(parseHelmetAudio(null), HELMET_AUDIO_DEFAULTS);
  assert.deepEqual(parseHelmetAudio("{not json"), HELMET_AUDIO_DEFAULTS);
});

test("clamps lead to 0..1000 in 50 ms steps and rate to 0.85..1.15", () => {
  assert.equal(normalizeHelmetAudio({ wakeLeadMs: 5000 }).wakeLeadMs, 1000);
  assert.equal(normalizeHelmetAudio({ wakeLeadMs: -3 }).wakeLeadMs, 0);
  assert.equal(normalizeHelmetAudio({ wakeLeadMs: 333 }).wakeLeadMs, 350);
  assert.equal(normalizeHelmetAudio({ rate: 2 }).rate, 1.15);
  assert.equal(normalizeHelmetAudio({ rate: 0.1 }).rate, 0.85);
  assert.equal(normalizeHelmetAudio({ tonesOnly: "yes" }).tonesOnly, false);
});

test("pickVoice: null unless local-only; prefers default English offline voice", () => {
  const voices = [
    { name: "cloud", localService: false, lang: "en-US", default: true },
    { name: "fr", localService: true, lang: "fr-FR" },
    { name: "us", localService: true, lang: "en-US" },
  ];
  assert.equal(pickVoice(voices, false), null);
  assert.equal(pickVoice(voices, true)?.name, "us");
  assert.equal(pickVoice([voices[0]!], true), null);
});
