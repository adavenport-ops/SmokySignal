// Announced emphasis patrols (B60, lib/announced-patrols.ts). Server
// component, no client JS. Home renders it only when something is in the
// next seven days; /weekend also says when nothing is announced. `all` is
// the hand-filled list plus the daily agency watch (getAnnouncedPatrols()).

import { SS_TOKENS } from "@/lib/tokens";
import { patrolWhen, patrolWhere, upcomingPatrols, type AnnouncedPatrol } from "@/lib/announced-patrols";
import { focusLabel } from "@/lib/agency-watch/announced";
import { ptParts } from "@/lib/rollup-core";

export function AnnouncedPatrols({
  variant,
  all,
  nowMs = Date.now(),
}: {
  variant: "home" | "page";
  all: readonly AnnouncedPatrol[];
  nowMs?: number;
}) {
  const today = ptParts(nowMs).date;
  const list = upcomingPatrols(today, all);
  if (!list.length && variant === "home") return null;
  return (
    <section
      data-testid="announced-patrols"
      data-count={list.length}
      style={{
        margin: variant === "home" ? "12px 16px 0" : 0,
        padding: "10px 12px",
        border: `1px solid ${list.length ? SS_TOKENS.alert : SS_TOKENS.hairline2}`,
        borderRadius: 10,
        background: SS_TOKENS.bg1,
      }}
    >
      <div className="ss-eyebrow" style={{ color: SS_TOKENS.fg1 }}>
        {list.length ? "Announced emphasis patrols · next 7 days" : "Announced emphasis patrols"}
      </div>
      {list.length ? (
        <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 0", display: "flex", flexDirection: "column", gap: 8 }}>
          {list.map((p) => (
            <li key={p.id} data-testid="announced-patrol" style={{ fontSize: 13, lineHeight: 1.45, color: SS_TOKENS.fg0 }}>
              <span className="ss-mono" style={{ fontWeight: 700 }}>{patrolWhen(p, today)}</span> · {p.agency}: {p.title}
              <br />
              <span style={{ color: SS_TOKENS.fg1 }}>
                {patrolWhere(p)}
                {p.focus?.length ? ` · ${focusLabel(p.focus)}` : ""}
                {p.aircraft ? " · aircraft named in the release" : ""}
              </span>{" "}
              <a href={p.source} rel="noopener" target="_blank" style={{ color: SS_TOKENS.fg2, textDecoration: "underline", fontSize: 12 }}>
                Source
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p style={{ margin: "6px 0 0", fontSize: 13, color: SS_TOKENS.fg1 }}>Nothing announced for the next seven days.</p>
      )}
      <p style={{ margin: "6px 0 0", fontSize: 12, lineHeight: 1.5, color: SS_TOKENS.fg2 }}>
        From public WSP and Traffic Safety Commission releases. Announced patrols are extra; the bird can fly any day.
      </p>
    </section>
  );
}
