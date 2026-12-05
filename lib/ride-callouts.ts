// Spoken position callouts while riding (B26). Pure: the /glance screen
// feeds it the nearest Smokey on each read and speaks what it returns.
//
//   entry    a bird comes inside CALLOUT_RADIUS_MI: "Smokey 4, 3 miles north."
//   repeat   every 2 or 5 minutes (rider's pick, or off) while it stays
//            inside: "Smokey 4, 3 miles north, closing."
//   leave    it goes past CLEAR_RADIUS_MI, lands or drops off the read:
//            "Smokey 4 clear."
//
// Never more than one line a minute, counting any other line the screen
// spoke (status changes). A line that cannot go yet is not queued: the
// next read decides again, so the rider always hears the current picture.

export const CALLOUT_RADIUS_MI = 10;
/** Leaving needs a little more room than entering, so a bird on the edge does not flap. */
export const CLEAR_RADIUS_MI = 12;
export const MIN_GAP_MS = 60_000;
/** Change in distance under this between callouts is "holding". */
export const CLOSING_EPS_MI = 0.3;

export type CalloutRepeat = 0 | 2 | 5;
export const CALLOUT_REPEATS: readonly CalloutRepeat[] = [2, 5, 0];
export const CALLOUT_REPEAT_KEY = "ss_ride_callout_min";

export type CalloutBird = { tail: string; name: string; miles: number; compass: string };

export type CalloutState = {
  /** The bird being called out, with what was last said about it. */
  tracked: { tail: string; name: string; miles: number; saidAt: number } | null;
  /** Last time anything was spoken on this screen, ms. */
  lastSpokeAt: number | null;
};

export const INITIAL_CALLOUT_STATE: CalloutState = { tracked: null, lastSpokeAt: null };

const COMPASS_WORDS: Record<string, string> = {
  N: "north", NNE: "north", NE: "northeast", ENE: "east",
  E: "east", ESE: "east", SE: "southeast", SSE: "south",
  S: "south", SSW: "south", SW: "southwest", WSW: "west",
  W: "west", WNW: "west", NW: "northwest", NNW: "north",
};

/** 16-point label to one of eight spoken directions. */
export function compassWord(compass: string): string {
  return COMPASS_WORDS[compass.toUpperCase()] ?? compass.toLowerCase();
}

/** "under a mile", "1 mile", "3 miles". */
export function milesWords(mi: number): string {
  if (mi < 1) return "under a mile";
  const n = Math.round(mi);
  return n === 1 ? "1 mile" : `${n} miles`;
}

export function parseRepeat(v: string | null): CalloutRepeat {
  return v === "5" ? 5 : v === "0" ? 0 : 2;
}

export type CalloutPlan = { say: string | null; state: CalloutState };

/**
 * One step. `bird` is the nearest Smokey with a rider position, or null
 * (none up, none placed, or the rider's position is unknown).
 */
export function planCallout(
  prev: CalloutState,
  bird: CalloutBird | null,
  now: number,
  repeat: CalloutRepeat,
): CalloutPlan {
  const canSpeak = prev.lastSpokeAt == null || now - prev.lastSpokeAt >= MIN_GAP_MS;
  const spoke = (say: string, tracked: CalloutState["tracked"]): CalloutPlan => ({
    say,
    state: { tracked, lastSpokeAt: now },
  });
  const t = prev.tracked;

  // Leave: the tracked bird is gone, out past the clear ring, or replaced
  // by a different nearest bird.
  if (t && (!bird || bird.tail !== t.tail || bird.miles > CLEAR_RADIUS_MI)) {
    if (!canSpeak) return { say: null, state: prev };
    return spoke(`${t.name} clear.`, null);
  }

  if (!bird || bird.miles > CALLOUT_RADIUS_MI) {
    // Nothing tracked and nothing inside (a tracked bird between the two
    // rings stays tracked and falls through to the repeat check below).
    if (!t) return { say: null, state: prev };
  }

  const where = bird ? `${bird.name}, ${milesWords(bird.miles)} ${compassWord(bird.compass)}` : "";

  // Entry.
  if (!t && bird && bird.miles <= CALLOUT_RADIUS_MI) {
    if (!canSpeak) return { say: null, state: prev };
    return spoke(`${where}.`, { tail: bird.tail, name: bird.name, miles: bird.miles, saidAt: now });
  }

  // Repeat.
  if (t && bird && repeat > 0 && now - t.saidAt >= repeat * 60_000) {
    if (!canSpeak) return { say: null, state: prev };
    const d = bird.miles - t.miles;
    const trend = d < -CLOSING_EPS_MI ? "closing" : d > CLOSING_EPS_MI ? "opening" : "holding";
    return spoke(`${where}, ${trend}.`, { ...t, name: bird.name, miles: bird.miles, saidAt: now });
  }

  return { say: null, state: prev };
}

/** Record a line spoken by something else on the screen (status changes). */
export function noteSpoken(state: CalloutState, now: number): CalloutState {
  return { ...state, lastSpokeAt: now };
}

/** How long the "Ride mode on" line gets before a callout may cut in. */
export const START_LINE_MS = 6_000;

/**
 * State for the moment a ride starts: the start line is playing, so the
 * first callout waits START_LINE_MS rather than cutting it off.
 */
export function rideStartState(now: number): CalloutState {
  return { tracked: null, lastSpokeAt: now - MIN_GAP_MS + START_LINE_MS };
}
