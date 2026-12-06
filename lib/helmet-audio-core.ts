// Helmet audio settings (B61). Pure: parse, clamp and defaults, so the
// client store (lib/helmet-audio.ts) and the settings block share one
// shape. Defaults change nothing from before B61.

export type HelmetAudio = {
  /** Near-silent carrier before the tone, so a mesh intercom wakes before the alert, ms. */
  wakeLeadMs: number;
  /** Tones only: distinct tones for up, near, camera, clear and unknown, no words. */
  tonesOnly: boolean;
  /** Use only voices the device speaks offline. */
  localVoicesOnly: boolean;
  /** Speech rate. */
  rate: number;
};

export const WAKE_LEAD_MAX_MS = 1000;
export const WAKE_LEAD_STEP_MS = 50;
export const RATE_MIN = 0.85;
export const RATE_MAX = 1.15;
export const TEST_COUNTDOWN_S = 5;
export const TEST_LINE = "Audio check. Smokey's up. One bird in the air.";

export const HELMET_AUDIO_DEFAULTS: HelmetAudio = {
  wakeLeadMs: 0,
  tonesOnly: false,
  localVoicesOnly: false,
  rate: 1,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function normalizeHelmetAudio(raw: unknown): HelmetAudio {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const lead = typeof o.wakeLeadMs === "number" && Number.isFinite(o.wakeLeadMs) ? o.wakeLeadMs : 0;
  const rate = typeof o.rate === "number" && Number.isFinite(o.rate) ? o.rate : 1;
  return {
    wakeLeadMs: Math.round(clamp(lead, 0, WAKE_LEAD_MAX_MS) / WAKE_LEAD_STEP_MS) * WAKE_LEAD_STEP_MS,
    tonesOnly: o.tonesOnly === true,
    localVoicesOnly: o.localVoicesOnly === true,
    rate: Math.round(clamp(rate, RATE_MIN, RATE_MAX) * 100) / 100,
  };
}

export function parseHelmetAudio(json: string | null): HelmetAudio {
  if (!json) return { ...HELMET_AUDIO_DEFAULTS };
  try {
    return normalizeHelmetAudio(JSON.parse(json));
  } catch {
    return { ...HELMET_AUDIO_DEFAULTS };
  }
}

type VoiceLike = { localService: boolean; lang: string; default?: boolean };

/** Voice to use: null means the platform default. With local-only, the best offline English voice, else null. */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], localOnly: boolean): V | null {
  if (!localOnly) return null;
  const local = voices.filter((v) => v.localService);
  return (
    local.find((v) => v.default && v.lang.startsWith("en")) ??
    local.find((v) => v.lang === "en-US") ??
    local.find((v) => v.lang.startsWith("en")) ??
    local[0] ??
    null
  );
}
