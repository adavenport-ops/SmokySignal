// Aircraft dossier on /plane/[tail] (B40): whose it is, where it flies
// from, what it is, how often it flies, and two to five sourced facts.
// The file comes from scripts/dossier.ts (lib/dossier-index.ts); the
// activity lines come from the same cached logbook the Logbook card reads.

import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/Card";
import { dossierView, type DossierView } from "@/lib/dossier";
import { DOSSIERS } from "@/lib/dossier-index";
import { sourceLabel } from "@/lib/role-display";
import { SS_TOKENS } from "@/lib/tokens";
import type { Logbook } from "@/lib/logbook";
import type { FleetEntry } from "@/lib/types";

export function getDossierView(entry: FleetEntry, lb: Logbook | null): DossierView {
  return dossierView(entry, DOSSIERS[entry.tail] ?? null, lb);
}

function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[(mo ?? 1) - 1]} ${y}`;
}

export function Dossier({ view }: { view: DossierView }) {
  const agency: ReactNode = view.agencyHref ? (
    <Link href={view.agencyHref} data-testid="dossier-agency-link" style={{ color: SS_TOKENS.fg0, textDecoration: "underline" }}>
      {view.agency}
    </Link>
  ) : (
    view.agency
  );
  const rows: Array<[string, ReactNode]> = [["AGENCY", agency]];
  if (view.unit && view.unit !== view.agency) rows.push(["UNIT", view.unit]);
  rows.push(["TYPE", view.year ? `${view.year} ${view.type}` : view.type]);
  if (view.baseFromTracks) {
    const b = view.baseFromTracks;
    rows.push(["FLIES FROM", `${b.id} ${b.name}, ${b.count} of ${b.of} takeoffs`]);
  } else if (view.baseOnFile) {
    rows.push(["BASE ON FILE", view.baseOnFile]);
  }
  if (view.registered) rows.push(["FAA REGISTERED", view.registered]);
  if (view.expires) rows.push(["REG. RUNS TO", view.expires]);
  if (view.usualHours) rows.push(["USUAL HOURS", `${view.usualHours} PT`]);
  if (view.usualRoads.length > 0) rows.push(["USUAL ROADS", view.usualRoads.join("; ")]);

  return (
    <section aria-label="Dossier" data-testid="plane-dossier">
      <Card>
        <div className="ss-eyebrow">Dossier</div>
        <p style={{ fontSize: 12.5, color: SS_TOKENS.fg2, margin: "2px 0 10px", lineHeight: 1.45 }}>
          The aircraft and the agency, from public records and our own tracks. Never the crew.
        </p>
        <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 14px", margin: 0 }}>
          {rows.map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg2, letterSpacing: ".08em" }}>
                {k}
              </dt>
              <dd className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg0, margin: 0 }}>
                {v}
              </dd>
            </div>
          ))}
        </dl>

        {view.months.length > 0 && (
          <div data-testid="dossier-months" style={{ marginTop: 12 }}>
            <div className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg2, letterSpacing: ".08em" }}>
              FLIGHTS BY MONTH
            </div>
            <ul style={{ listStyle: "none", padding: 0, margin: "4px 0 0", display: "flex", gap: 14, flexWrap: "wrap" }}>
              {view.months.map((m) => (
                <li key={m.month} className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg0 }}>
                  <span style={{ color: SS_TOKENS.fg2 }}>{monthLabel(m.month)}</span> {m.flights} · {m.hours} h
                </li>
              ))}
            </ul>
          </div>
        )}

        {view.facts.length > 0 && (
          <div data-testid="dossier-facts" style={{ marginTop: 12 }}>
            <div className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg2, letterSpacing: ".08em" }}>
              ON THE RECORD
            </div>
            <ol style={{ padding: "0 0 0 18px", margin: "6px 0 0", display: "flex", flexDirection: "column", gap: 6 }}>
              {view.facts.map((f) => (
                <li key={f.text} style={{ fontSize: 13, color: SS_TOKENS.fg1, lineHeight: 1.45 }}>
                  {f.text}{" "}
                  <a
                    href={f.source}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ss-mono ss-source-link"
                    style={{ fontSize: 12, color: SS_TOKENS.fg2, textDecoration: "underline" }}
                  >
                    {sourceLabel(f.source)}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        )}
      </Card>
    </section>
  );
}
