// The voice-assistant page (/help/siri, B45). Pure and client-safe: the
// iPhone page, ride mode and the nav link here, so the paths live in one
// place. lib/siri-help.test.ts pins the anchors to content/help-siri.md.

export const SIRI_HELP_PATH = "/help/siri";

/** Helmet-on brief: status, circling, weather (B58). */
export const SPOKEN_BRIEF_URL = "https://smokysignal.app/api/brief.say";

/** What the Shortcut fetches. Speaks one sentence (lib/beacon.ts formatBeaconSpeech). */
export const SPOKEN_STATUS_URL = "https://smokysignal.app/api/status.say";

export const SIRI_HELP_ANCHORS = {
  build: "build-the-shortcut",
  region: "only-your-region",
  road: "only-your-road",
  coms: "when-your-coms-connect",
  android: "android-and-google-assistant",
} as const;

export const SIRI_HELP_TITLE = "Ask Siri if Smokey is up";

export const SIRI_HELP_DESCRIPTION =
  "Build a two-step Siri Shortcut that asks SmokySignal whether a patrol bird is up and speaks the answer into your helmet, phone locked. Android steps too.";
