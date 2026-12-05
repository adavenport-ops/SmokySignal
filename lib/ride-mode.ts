// Ride mode (B25): client side. startRide() must run inside the tap that
// asked for it: it speaks one line and primes the tone context, which is
// what unlocks audio on iOS Safari for the rest of the page's life.

"use client";

import { primeEarcons } from "./earcon";
import { RIDE_KEY, RIDE_PREV_VOICE_KEY, RIDE_START_SPEECH, voiceAfterRide } from "./ride-mode-core";
import { isVoiceModeEnabled, isVoiceModeSupported, setVoiceModeEnabled } from "./voice-mode";

const EVENT = "ss:ride-mode";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // storage blocked: ride mode lasts for this page only
  }
}

export function isRiding(): boolean {
  if (typeof window === "undefined") return false;
  return read(RIDE_KEY) === "1";
}

/** Call from a click handler. Voice on, tones primed, one spoken line. */
export function startRide(): void {
  if (typeof window === "undefined") return;
  if (!isRiding()) write(RIDE_PREV_VOICE_KEY, isVoiceModeEnabled() ? "1" : "0");
  write(RIDE_KEY, "1");
  setVoiceModeEnabled(true);
  void primeEarcons();
  if (isVoiceModeSupported()) {
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(RIDE_START_SPEECH));
    } catch {
      // best-effort
    }
  }
  window.dispatchEvent(new Event(EVENT));
}

/** End the ride and put voice readback back the way the rider had it. */
export function stopRide(): void {
  if (typeof window === "undefined") return;
  setVoiceModeEnabled(voiceAfterRide(read(RIDE_PREV_VOICE_KEY)));
  write(RIDE_KEY, null);
  write(RIDE_PREV_VOICE_KEY, null);
  try {
    window.speechSynthesis?.cancel();
  } catch {
    // best-effort
  }
  window.dispatchEvent(new Event(EVENT));
}

/** useSyncExternalStore subscribe: same tab and other tabs. */
export function subscribeRide(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === RIDE_KEY) cb();
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}
