// Ride mode (B25): pure parts. One tap on home or /glance turns on the
// handlebar layout, the screen wake lock and voice readback; while riding,
// /glance speaks when the status changes. No I/O here, so node:test pins
// every line that goes into a helmet.

import type { EarconKind } from "./earcon-core";
import type { GlanceKind } from "./glance";

/** localStorage: "1" while riding. */
export const RIDE_KEY = "ss_ride_mode";
/** localStorage: the rider's voice setting before ride mode ("1" / "0"), restored on exit. */
export const RIDE_PREV_VOICE_KEY = "ss_ride_prev_voice";

/** Spoken on the tap that starts a ride. Doubles as the iOS audio unlock. */
export const RIDE_START_SPEECH = "Ride mode on. Keep the phone unlocked and this screen open.";

/** Shown under the Riding badge. Plain about the one hard limit. */
export const RIDE_UNLOCKED_NOTE =
  "Keep the phone unlocked and this screen open. A locked phone or another app stays silent.";

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

function birds(n: number): string {
  const w = WORDS[n] ?? String(n);
  return `${w} ${n === 1 ? "bird" : "birds"}`;
}

export type RideCallout = { text: string; earcon: EarconKind };

/**
 * What to say when /glance moves from one read to the next while riding.
 * Null when nothing changed worth a word, and on the first read (the
 * rider just looked at the screen). A stale feed never says "clear".
 */
export function rideCallout(
  prev: { kind: GlanceKind; count: number } | null,
  next: { kind: GlanceKind; count: number },
): RideCallout | null {
  if (!prev) return null;
  if (next.kind === "up") {
    if (prev.kind !== "up") return { text: `Smokey's up. ${birds(next.count)} in the air.`, earcon: "up" };
    if (next.count > prev.count) return { text: `${birds(next.count)} up now.`, earcon: "up" };
    return null;
  }
  if (next.kind === "down" && prev.kind === "up") return { text: "All clear. Nothing up.", earcon: "clear" };
  if (next.kind === "stale" && prev.kind === "up") {
    return { text: "Feed's quiet. Not calling it clear.", earcon: "near" };
  }
  return null;
}

/** The voice setting to restore when the ride ends. */
export function voiceAfterRide(prevStored: string | null): boolean {
  return prevStored === "1";
}
