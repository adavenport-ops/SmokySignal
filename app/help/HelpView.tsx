"use client";

// Client bits of /help. The markdown itself renders on the server
// (./HelpMarkdown.tsx).

import { useEffect, useState } from "react";
import { SS_TOKENS } from "@/lib/tokens";

export function HelpScrollTopButton() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 800);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!show) return null;
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Scroll to top"
      className="ss-mono"
      style={{
        position: "fixed",
        right: 18,
        bottom: 24,
        zIndex: 20,
        padding: "10px 14px",
        borderRadius: 999,
        background: "rgba(11,13,16,0.85)",
        border: `.5px solid ${SS_TOKENS.hairline2}`,
        color: SS_TOKENS.fg1,
        fontSize: 12,
        letterSpacing: ".06em",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        cursor: "pointer",
        touchAction: "manipulation",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      ↑ Top
    </button>
  );
}
