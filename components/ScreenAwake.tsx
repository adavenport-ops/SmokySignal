"use client";

import { SS_TOKENS, TAP_MIN } from "@/lib/tokens";
import { Tooltip } from "./Tooltip";
import { setEnabled, useAwakeState } from "./ScreenAwakeController";

export { ScreenAwakeController } from "./ScreenAwakeController";

/**
 * Screen-awake toggle. `icon` is the 44px moon button for the Home
 * header; `row` is the labelled switch row on /settings. Browsers
 * without the Wake Lock API render nothing for `icon` and an
 * explanatory line for `row`.
 */
export function ScreenAwakeToggle({ variant = "icon" }: { variant?: "icon" | "row" }) {
  const { supported, enabled, active } = useAwakeState();
  // Lit = wake lock is currently held. Lit is neutral fg0, not orange:
  // alert is reserved for "Smokey is up".
  const lit = enabled && active;
  const onToggle = () => setEnabled(!enabled);

  if (variant === "row") {
    return (
      <div
        data-testid="awake-setting"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "16px 18px",
          borderRadius: 12,
          border: `.5px solid ${SS_TOKENS.hairline2}`,
          background: SS_TOKENS.bg1,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: SS_TOKENS.fg0 }}>
            Keep screen awake
          </div>
          <div style={{ fontSize: 13, color: SS_TOKENS.fg1, lineHeight: 1.5, marginTop: 2 }}>
            {supported
              ? "Off by default to save battery. On keeps the screen lit while SmokySignal is open. Handy on a mount."
              : "This browser can't hold the screen on. Your phone's display settings still apply."}
          </div>
        </div>
        {supported && (
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Keep screen awake"
            onClick={onToggle}
            className="ss-mono"
            style={{
              minWidth: 64,
              minHeight: TAP_MIN,
              padding: "0 14px",
              borderRadius: 999,
              border: `.5px solid ${enabled ? SS_TOKENS.cta : SS_TOKENS.hairline2}`,
              background: enabled ? SS_TOKENS.cta : "transparent",
              color: enabled ? SS_TOKENS.ctaInk : SS_TOKENS.fg1,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: ".08em",
              cursor: "pointer",
              touchAction: "manipulation",
              flexShrink: 0,
            }}
          >
            {enabled ? "ON" : "OFF"}
          </button>
        )}
      </div>
    );
  }

  if (!supported) return null;

  return (
    <Tooltip
      side="bottom"
      align="end"
      content={
        lit
          ? "Screen stays awake while SmokySignal is open. Tap to let it sleep."
          : "Screen sleeps normally. Tap to keep it awake."
      }
    >
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={enabled}
        aria-label={
          enabled ? "Keep screen awake (currently on)" : "Keep screen awake (currently off)"
        }
        data-testid="awake-toggle"
        style={{
          width: TAP_MIN,
          height: TAP_MIN,
          padding: 6,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: "transparent",
          border: 0,
          color: lit ? SS_TOKENS.fg0 : SS_TOKENS.fg1,
          cursor: "pointer",
          touchAction: "manipulation",
          WebkitTapHighlightColor: "transparent",
        }}
      >
        <span
          aria-hidden
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            borderRadius: "50%",
            background: "rgba(11,13,16,0.55)",
            border: `.5px solid ${SS_TOKENS.hairline}`,
          }}
        >
          <MoonStateIcon lit={lit} />
        </span>
      </button>
    </Tooltip>
  );
}

// Lucide-style Moon (lit=false: outline, screen will sleep) and
// MoonOff (lit=true: filled crescent with diagonal slash, screen
// won't sleep).
function MoonStateIcon({ lit }: { lit: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill={lit ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      {lit && <path d="m2 2 20 20" />}
    </svg>
  );
}
