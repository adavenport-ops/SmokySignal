// The Beacon, spoken (B45). One sentence for Siri, Google Assistant or a
// Home Assistant TTS call to read aloud. Same states, cache and ?region=
// as /api/status.txt. See docs/beacon.md and /help/siri.

import { beaconResponse } from "@/lib/beacon-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return beaconResponse(req, "say");
}
