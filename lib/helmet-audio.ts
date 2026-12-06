// Client store for helmet audio settings (B61), localStorage only.

"use client";

import { HELMET_AUDIO_DEFAULTS, normalizeHelmetAudio, parseHelmetAudio, type HelmetAudio } from "./helmet-audio-core";

const KEY = "ss_helmet_audio";

export function getHelmetAudio(): HelmetAudio {
  if (typeof window === "undefined") return { ...HELMET_AUDIO_DEFAULTS };
  try {
    return parseHelmetAudio(window.localStorage.getItem(KEY));
  } catch {
    return { ...HELMET_AUDIO_DEFAULTS };
  }
}

export function setHelmetAudio(next: Partial<HelmetAudio>): HelmetAudio {
  const merged = normalizeHelmetAudio({ ...getHelmetAudio(), ...next });
  try {
    window.localStorage.setItem(KEY, JSON.stringify(merged));
  } catch {
    // private mode: settings last for the page
  }
  return merged;
}
