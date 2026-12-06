"use client";

// /settings: Helmet audio (B61). Wake lead for mesh intercoms that clip
// the first half second, tones only for group rides, offline voices and
// speech rate. A 5-second countdown test plays the tone and one line, so
// a rider can check it in the driveway. All in localStorage; defaults
// change nothing.

import { useEffect, useRef, useState } from "react";
import { SS_TOKENS, TAP_MIN } from "@/lib/tokens";
import { EARCON_SPEECH_GAP_MS, earconDurationMs } from "@/lib/earcon-core";
import { playEarcon, primeEarcons } from "@/lib/earcon";
import { getHelmetAudio, setHelmetAudio } from "@/lib/helmet-audio";
import {
  HELMET_AUDIO_DEFAULTS,
  RATE_MAX,
  RATE_MIN,
  TEST_COUNTDOWN_S,
  TEST_LINE,
  WAKE_LEAD_MAX_MS,
  WAKE_LEAD_STEP_MS,
  type HelmetAudio,
} from "@/lib/helmet-audio-core";
import { say } from "@/lib/voice-mode";

const card: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 14,
  padding: "14px 16px",
  borderRadius: 12,
  border: `.5px solid ${SS_TOKENS.hairline2}`,
  background: SS_TOKENS.bg1,
};
const label: React.CSSProperties = { fontSize: 14, color: SS_TOKENS.fg0, fontWeight: 600 };
const hint: React.CSSProperties = { fontSize: 12.5, color: SS_TOKENS.fg1, lineHeight: 1.45, margin: 0 };

export function HelmetAudioSettings() {
  const [prefs, setPrefs] = useState<HelmetAudio>(HELMET_AUDIO_DEFAULTS);
  const [count, setCount] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setPrefs(getHelmetAudio());
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const update = (next: Partial<HelmetAudio>) => setPrefs(setHelmetAudio(next));

  const runTest = async () => {
    if (count != null) return;
    await primeEarcons(); // the tap is the gesture iOS needs for audio
    let left = TEST_COUNTDOWN_S;
    setCount(left);
    timer.current = setInterval(() => {
      left -= 1;
      if (left > 0) {
        setCount(left);
        return;
      }
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
      setCount(0);
      const p = getHelmetAudio();
      const played = playEarcon("up", p.wakeLeadMs);
      const delay = played ? p.wakeLeadMs + earconDurationMs("up") + EARCON_SPEECH_GAP_MS : 0;
      setTimeout(() => {
        if (!p.tonesOnly && "speechSynthesis" in window) say(TEST_LINE);
        setTimeout(() => setCount(null), 3000);
      }, delay);
    }, 1000);
  };

  return (
    <div style={card} id="helmet-audio" data-testid="helmet-audio">
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <span style={label}>Helmet audio</span>
        <p style={hint}>Tune alerts to your intercom. Mesh units often clip the first half second; a wake lead covers it.</p>
      </div>

      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ ...hint, color: SS_TOKENS.fg0 }}>
          Wake lead <span className="ss-mono" data-testid="helmet-lead-value">{prefs.wakeLeadMs} ms</span>
        </span>
        <input
          type="range"
          min={0}
          max={WAKE_LEAD_MAX_MS}
          step={WAKE_LEAD_STEP_MS}
          value={prefs.wakeLeadMs}
          onChange={(e) => update({ wakeLeadMs: Number(e.target.value) })}
          data-testid="helmet-lead"
          aria-label="Wake lead in milliseconds"
          style={{ accentColor: SS_TOKENS.fg1 }}
        />
      </label>

      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ ...hint, color: SS_TOKENS.fg0 }}>
          Speech rate <span className="ss-mono" data-testid="helmet-rate-value">{prefs.rate.toFixed(2)}×</span>
        </span>
        <input
          type="range"
          min={RATE_MIN}
          max={RATE_MAX}
          step={0.05}
          value={prefs.rate}
          onChange={(e) => update({ rate: Number(e.target.value) })}
          data-testid="helmet-rate"
          aria-label="Speech rate"
          style={{ accentColor: SS_TOKENS.fg1 }}
        />
      </label>

      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", minHeight: TAP_MIN }}>
        <input
          type="checkbox"
          checked={prefs.tonesOnly}
          onChange={(e) => update({ tonesOnly: e.target.checked })}
          data-testid="helmet-tones-only"
          style={{ marginTop: 3 }}
        />
        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontSize: 14, color: SS_TOKENS.fg0 }}>Tones only</span>
          <span style={hint}>No words over the group intercom. Distinct tones for up, close, camera, clear and unknown; hear them under Alerts.</span>
        </span>
      </label>

      <label style={{ display: "flex", gap: 10, alignItems: "flex-start", minHeight: TAP_MIN }}>
        <input
          type="checkbox"
          checked={prefs.localVoicesOnly}
          onChange={(e) => update({ localVoicesOnly: e.target.checked })}
          data-testid="helmet-local-voices"
          style={{ marginTop: 3 }}
        />
        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontSize: 14, color: SS_TOKENS.fg0 }}>On-device voices only</span>
          <span style={hint}>Speaks with no signal. Falls back to the default voice if the phone has none offline.</span>
        </span>
      </label>

      <button
        type="button"
        onClick={() => void runTest()}
        disabled={count != null}
        data-testid="helmet-test"
        data-count={count ?? ""}
        style={{
          minHeight: TAP_MIN,
          borderRadius: 10,
          border: `1px solid ${SS_TOKENS.hairline2}`,
          background: SS_TOKENS.bg2,
          color: SS_TOKENS.fg0,
          fontSize: 14,
          fontWeight: 600,
        }}
      >
        {count == null ? "Test in 5 seconds" : count > 0 ? `Playing in ${count}…` : "Playing"}
      </button>
      <p style={hint}>Tap, pocket the phone, listen in the helmet. Turn on voice readback under Alerts for real alerts to speak.</p>
    </div>
  );
}
