"use client";

// Home entry to Ride mode (B25). One tap: voice on, tones primed (the tap
// is the iOS audio unlock), then the /glance handlebar screen, which holds
// the screen awake and speaks status changes.

import { useRouter } from "next/navigation";
import { SS_TOKENS, TAP_MIN } from "@/lib/tokens";
import { startRide } from "@/lib/ride-mode";

export function RideModeButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      data-testid="ride-mode-home"
      onClick={() => {
        startRide();
        router.push("/glance");
      }}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        width: "100%",
        minHeight: TAP_MIN + 4,
        padding: "10px 14px",
        borderRadius: 10,
        background: SS_TOKENS.bg1,
        border: `.5px solid ${SS_TOKENS.hairline}`,
        color: SS_TOKENS.fg0,
        fontSize: 14,
        fontWeight: 600,
        textAlign: "left",
        cursor: "pointer",
        touchAction: "manipulation",
      }}
    >
      <span>
        Ride mode
        <span style={{ display: "block", fontSize: 12, fontWeight: 400, color: SS_TOKENS.fg1, marginTop: 2 }}>
          Screen on, big type, status read into your helmet. Phone stays unlocked.
        </span>
      </span>
      <span className="ss-mono" aria-hidden style={{ fontSize: 12, color: SS_TOKENS.fg1 }}>
        START
      </span>
    </button>
  );
}
