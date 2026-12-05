// Drones on ADS-B (lib/uas.ts). Renders only when the snapshot carries a
// category B6 row. Says what it is and what it is not: a drone flying
// with a transponder, not a sheriff's quadcopter (those don't broadcast).

import { SS_TOKENS } from "@/lib/tokens";
import { DRONES_HELP_PATH, uasHeadline, uasLine } from "@/lib/uas";
import type { UasContact } from "@/lib/types";

export function UasStrip({ contacts }: { contacts: UasContact[] | undefined }) {
  const list = contacts ?? [];
  const head = uasHeadline(list);
  if (!head) return null;
  return (
    <section
      data-testid="uas-strip"
      data-count={list.length}
      style={{
        margin: "12px 16px 0",
        padding: "10px 12px",
        border: `1px solid ${SS_TOKENS.hairline2}`,
        borderRadius: 10,
        background: SS_TOKENS.bg1,
      }}
    >
      <div className="ss-eyebrow" style={{ color: SS_TOKENS.fg1 }}>{head}</div>
      <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 0", display: "flex", flexDirection: "column", gap: 2 }}>
        {list.map((c) => (
          <li key={c.hex} className="ss-mono" data-testid="uas-row" style={{ fontSize: 12.5, color: SS_TOKENS.fg0 }}>
            {uasLine(c)}
          </li>
        ))}
      </ul>
      <p style={{ margin: "6px 0 0", fontSize: 12, lineHeight: 1.5, color: SS_TOKENS.fg2 }}>
        Unmanned aircraft broadcasting ADS-B, operator unknown. Small agency drones don&apos;t broadcast, so they never show here.{" "}
        <a href={DRONES_HELP_PATH} style={{ color: SS_TOKENS.fg2, textDecoration: "underline" }}>
          What we can see
        </a>
        .
      </p>
    </section>
  );
}
