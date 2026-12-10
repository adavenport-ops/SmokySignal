"use client";

// Bird-up takeover (B04). When the home status flips to SMOKEY UP while
// the page is visible, an orange edge and a 96 px readout cover the
// screen for TAKEOVER_MS, with a needle toward the bird when the rider's
// location is already granted. Then it fades back to the normal hero.
// Tap anywhere, the OK button or Escape closes it early. Orange only on
// up; reduced motion drops the fade and the needle swing (globals.css).
// Rules: lib/bird-up-takeover.ts.

import { useEffect, useRef, useState } from "react";
import { SS_TOKENS, TAP_PREFERRED, TYPE } from "@/lib/tokens";
import type { StatusKind, StatusState } from "@/lib/status";
import type { GrantedPos } from "@/lib/hooks/useGrantedRiderPos";
import { displayNickname } from "@/lib/nickname-display";
import { TAKEOVER_MS, shouldTakeover, takeoverReadout } from "@/lib/bird-up-takeover";

/** tail -> ms last shown. Module level so a tab switch inside the app keeps the cooldown. */
const SHOWN = new Map<string, number>();
const FADE_MS = 400;

type Props = {
  status: StatusState;
  rider: GrantedPos | null;
  /** ?mock= preview (never on prod): treat an up first paint as a transition so QA can see it. */
  demo?: boolean;
};

export function BirdUpTakeover({ status, rider, demo = false }: Props) {
  const prev = useRef<StatusKind | null>(null);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const leadTail = status.lead?.aircraft.tail ?? null;

  useEffect(() => {
    const p = prev.current;
    prev.current = status.kind;
    if (status.kind !== "alert") {
      setOpen(false);
      return;
    }
    const now = Date.now();
    const fire = shouldTakeover({
      prev: demo && p == null ? "clear" : p,
      next: status.kind,
      leadTail,
      visible: document.visibilityState === "visible",
      now,
      shown: SHOWN,
    });
    if (fire && leadTail) {
      SHOWN.set(leadTail, now);
      setLeaving(false);
      setOpen(true);
    }
  }, [status.kind, leadTail, demo]);

  useEffect(() => {
    if (!open) return;
    const settle = setTimeout(() => setLeaving(true), TAKEOVER_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLeaving(true);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(settle);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => {
      setOpen(false);
      setLeaving(false);
    }, FADE_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  if (!open || status.kind !== "alert" || !status.lead) return null;

  const { aircraft, entry } = status.lead;
  const readout = takeoverReadout(rider, aircraft);
  const name = displayNickname(entry.nickname) ?? aircraft.tail;

  return (
    <div
      role="alert"
      data-testid="bird-up-takeover"
      data-tail={aircraft.tail}
      data-readout={readout.value}
      data-leaving={leaving ? "1" : "0"}
      className={leaving ? "ss-takeover ss-takeover-out" : "ss-takeover"}
      onClick={() => setLeaving(true)}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1100,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        padding:
          "max(24px, env(safe-area-inset-top)) 24px max(24px, env(safe-area-inset-bottom))",
        background: "rgba(11,13,16,0.97)",
        boxShadow: `inset 0 0 0 6px ${SS_TOKENS.alert}, inset 0 0 72px ${SS_TOKENS.alert}66`,
        textAlign: "center",
        cursor: "pointer",
      }}
    >
      <div
        className="ss-eyebrow"
        style={{ color: SS_TOKENS.alert, fontSize: 13, letterSpacing: ".14em" }}
      >
        {status.pill}
        {status.pillSub ? ` · ${status.pillSub.toUpperCase()}` : ""}
      </div>

      <div
        className="ss-mono"
        data-testid="takeover-readout"
        style={{
          color: SS_TOKENS.alert,
          fontSize: 96,
          fontWeight: 800,
          lineHeight: 1,
          letterSpacing: "-.04em",
          display: "flex",
          alignItems: "baseline",
          gap: 8,
        }}
      >
        {readout.value}
        {readout.unit && (
          <span style={{ fontSize: TYPE.title, fontWeight: 700, letterSpacing: ".04em" }}>
            {readout.unit}
          </span>
        )}
      </div>

      {readout.bearing != null && readout.compass && (
        <Needle bearing={readout.bearing} compass={readout.compass} />
      )}

      <p style={{ margin: 0, fontSize: TYPE.heading, color: SS_TOKENS.fg0, lineHeight: 1.35 }}>
        {name}
        {name !== aircraft.tail && (
          <span className="ss-mono" style={{ color: SS_TOKENS.fg1, fontSize: TYPE.body }}>
            {" "}
            · {aircraft.tail}
          </span>
        )}
      </p>
      <p
        data-testid="takeover-line"
        style={{ margin: 0, fontSize: TYPE.body, color: SS_TOKENS.fg1, lineHeight: 1.45, maxWidth: 320 }}
      >
        {readout.line}
      </p>
      <p style={{ margin: 0, fontSize: TYPE.body, color: SS_TOKENS.fg1, lineHeight: 1.45, maxWidth: 320 }}>
        {status.body}
      </p>

      <button
        type="button"
        data-testid="takeover-dismiss"
        onClick={(e) => {
          e.stopPropagation();
          setLeaving(true);
        }}
        style={{
          marginTop: 8,
          minWidth: 120,
          minHeight: TAP_PREFERRED,
          padding: "0 20px",
          borderRadius: 999,
          border: `1px solid ${SS_TOKENS.hairline2}`,
          background: "transparent",
          color: SS_TOKENS.fg0,
          fontSize: TYPE.body,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        OK
      </button>
    </div>
  );
}

function Needle({ bearing, compass }: { bearing: number; compass: string }) {
  // North up, the way the radar draws it; the needle points from the rider to the bird.
  return (
    <div
      data-testid="takeover-needle"
      data-bearing={Math.round(bearing)}
      aria-hidden
      style={{ display: "flex", alignItems: "center", gap: 12 }}
    >
      <svg width={96} height={96} viewBox="0 0 96 96">
        <circle cx={48} cy={48} r={44} fill="none" stroke={SS_TOKENS.hairline2} strokeWidth={1.5} />
        <text x={48} y={16} textAnchor="middle" fontSize={12} fill={SS_TOKENS.fg1} fontFamily="inherit">
          N
        </text>
        <g className="ss-takeover-needle" style={{ transform: `rotate(${bearing}deg)`, transformOrigin: "48px 48px" }}>
          <polygon points="48,20 56,52 48,46 40,52" fill={SS_TOKENS.alert} />
        </g>
        <circle cx={48} cy={48} r={3} fill={SS_TOKENS.fg1} />
      </svg>
      <span className="ss-mono" style={{ color: SS_TOKENS.alert, fontSize: TYPE.title, fontWeight: 700 }}>
        {compass}
      </span>
    </div>
  );
}
