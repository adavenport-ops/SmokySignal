// B41: an agency's drone program, with sources and the Atlas of
// Surveillance attribution. Used on /agency/[slug] and the /program
// agency cards.

import { SS_TOKENS } from "@/lib/tokens";
import { DRONES, droneLine, droneProgram } from "@/lib/drone-programs";
import { DRONES_HELP_PATH } from "@/lib/uas";

export function DroneProgramCard({ code, className, titleClass }: { code: string; className?: string; titleClass?: string }) {
  const p = droneProgram(code);
  const rows: Array<[string, string]> = [
    ["PROGRAM", p.program === "yes" ? (p.since ? `Yes, ${p.since}` : "Yes") : "No record found"],
    ["FIRST RESPONDER", p.dfr === "yes" ? "Yes, drones sent to 911 calls, at least as a pilot" : "No record found"],
  ];
  return (
    <section className={className} data-testid="agency-drones">
      <h2 className={`ss-eyebrow ${titleClass ?? ""}`}>Drone program</h2>
      <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 14px", margin: "0 0 8px" }}>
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
      <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: SS_TOKENS.fg1 }}>{p.text}</p>
      {p.sources.length > 0 ? (
        <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 0", display: "flex", flexDirection: "column", gap: 2 }}>
          {p.sources.map((s) => (
            <li key={s.url}>
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="ss-mono ss-source-link"
                style={{ fontSize: 12, color: SS_TOKENS.fg2, textDecoration: "underline" }}
              >
                {s.label}, {s.date}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <p style={{ margin: "8px 0 0", fontSize: 11.5, lineHeight: 1.5, color: SS_TOKENS.fg2 }}>
        {p.program === "yes" ? (
          <>
            A record of programs, not live positions: these drones rarely broadcast where they are.{" "}
            <a href={DRONES_HELP_PATH} data-testid="agency-drones-help" style={{ color: SS_TOKENS.fg2, textDecoration: "underline" }}>
              Why
            </a>
            .
          </>
        ) : null}
        {p.atlas ? (
          <>
            {" "}Record {p.atlas} from the{" "}
            <a href={DRONES.attribution.url} target="_blank" rel="noopener noreferrer" style={{ color: SS_TOKENS.fg2, textDecoration: "underline" }}>
              Atlas of Surveillance
            </a>{" "}
            (EFF, {DRONES.attribution.license}).
          </>
        ) : null}{" "}
        Checked {DRONES.checked}.
      </p>
    </section>
  );
}

/** One mono line for the /program agency card, or nothing. */
export function DroneProgramLine({ code }: { code: string }) {
  const line = droneLine(droneProgram(code));
  if (!line) return null;
  return (
    <div className="ss-mono" data-testid="program-drone-line" style={{ fontSize: 12, color: SS_TOKENS.fg2, marginTop: 4 }}>
      {line}
    </div>
  );
}
