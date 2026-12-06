import { notFound } from "next/navigation";
import { getDataSince } from "@/lib/data-since";
import { fleetHex } from "@/lib/seed";
import { getRegistry } from "@/lib/registry";
import { getSnapshotForRender } from "@/lib/snapshot";
import { applyMockState, parseMockState } from "@/lib/mock-state";
import { getMostRecentFlightForTail, flightIdFromTs } from "@/lib/flights";
import { SS_TOKENS } from "@/lib/tokens";
import { displayNickname, displayNicknameText, isOlderAirframe } from "@/lib/nickname-display";
import { StatusPill } from "@/components/StatusPill";
import { Card } from "@/components/Card";
import { fmtAgo, fmtAgoTs, fmtAloft, formatTs } from "@/lib/time";
import { getTimeFormatPref, isHour12 } from "@/lib/user-prefs";
import type { Aircraft } from "@/lib/types";
import type { RecentFlightForTail } from "@/lib/flights";
import type { TrackPoint } from "@/lib/tracks";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PlaneRelated } from "@/components/NavRelated";
import { ShareLinkButton } from "@/components/ShareLinkButton";
import { FlightIntel } from "@/components/FlightIntel";
import { Logbook, loadLogbook } from "@/components/Logbook";
import { Dossier, getDossierView } from "@/components/Dossier";
import { PerPlaneHeatLayer, PlaneHistory, PlaneTrackMap } from "@/components/PlaneMaps";
import { Tooltip } from "@/components/Tooltip";
import {
  confidenceBadgeStyle,
  confidenceLabel,
  isAlertMission,
  missionLabel,
  policeUnitLabel,
  roleBadgeStyle,
  roleBadgeText,
  roleTooltip,
  sourceLabels,
} from "@/lib/role-display";
import type { FleetEntry } from "@/lib/types";
import type { Metadata } from "next";
import { agencyName } from "@/lib/agencies";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbJsonLd, planePageJsonLd } from "@/lib/seo/jsonld";
import { pageMeta } from "@/lib/seo/site";

export const dynamic = "force-dynamic";

type Props = {
  params: { tail: string };
  searchParams: { mock?: string };
};

// Title budget leaves room for the " · SmokySignal" template suffix.
const TITLE_BUDGET = 65 - " · SmokySignal".length;
const DESC_BUDGET = 160;

/** First candidate that fits the budget, else the last one. */
function fit(budget: number, candidates: string[]): string {
  return candidates.find((c) => c.length <= budget) ?? candidates[candidates.length - 1]!;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const tail = params.tail.toUpperCase();
  const entry = (await getRegistry()).find((f) => f.tail === tail);
  if (!entry) return { title: "Unknown tail", robots: { index: false, follow: false } };
  const agency = agencyName(entry.operator);
  const nick = entry.nickname ? ` "${displayNickname(entry.nickname)}"` : "";
  const model = entry.model.replace(/\s*\(.*\)\s*$/, "");
  return pageMeta({
    // Short form for the title (operator code, model without the
    // parenthetical); the description carries the full names. Each takes
    // the longest variant that fits.
    title: fit(TITLE_BUDGET, [
      `${entry.tail}${nick}: ${entry.operator} ${model}`,
      `${entry.tail}: ${entry.operator} ${model}`,
      `${entry.tail}: ${entry.operator} ${model.split(" ").slice(0, 2).join(" ")}`,
    ]),
    description: fit(DESC_BUDGET, [
      `Is ${entry.tail} flying now? Live status, recent flights and a 30-day map for ${entry.tail}${nick}, a ${entry.model} flown by ${agency} from ${entry.base}.`,
      `Is ${entry.tail} flying now? Live status, recent flights and a 30-day map for ${entry.tail}, a ${model} flown by ${agency} from ${entry.base}.`,
      `Live status and recent flights for ${entry.tail}, a ${model} flown by ${agency} from ${entry.base}.`,
      `Live status and recent flights for ${entry.tail}, a ${model} flown by ${agency}.`,
    ]),
    path: `/plane/${entry.tail}`,
    // Lowercase tails and ?mock= states are the same page.
    noindex: params.tail !== entry.tail || Object.keys(searchParams ?? {}).length > 0,
  });
}

export default async function PlanePage({ params, searchParams }: Props) {
  const tail = params.tail.toUpperCase();

  const [fleet, real, since] = await Promise.all([getRegistry(), getSnapshotForRender(), getDataSince()]);
  const entry = fleet.find((f) => f.tail === tail);
  if (!entry) notFound();
  // Independent reads: run them together, not one after the other.
  const [recentFlight, lb] = await Promise.all([
    getMostRecentFlightForTail(tail, entry.nickname),
    loadLogbook(entry.tail, entry.nickname).catch((e) => {
      console.warn(`[dossier] ${tail} logbook load failed:`, e);
      return null;
    }),
  ]);
  const snap = applyMockState(real, parseMockState(searchParams.mock));

  const live = snap.aircraft.find((a) => a.tail === tail);
  const up = Boolean(live?.airborne);
  const updatedSec = Math.max(0, Math.floor((Date.now() - snap.fetched_at) / 1000));
  // Both feeds down: the snapshot is the last good read (or a placeholder),
  // so the pill must not call this tail airborne or grounded.
  const feedQuiet = snap.degraded === true;
  const hour12 = isHour12(getTimeFormatPref());
  const dossier = getDossierView(entry, lb);

  return (
    <main
      className="ss-detail-page"
      data-testid="plane-page"
      style={{
        minHeight: "100dvh",
        // 180 px bottom clears tab bar + iOS install prompt overlay.
        padding: "12px 18px 180px",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      {/* Breadcrumb and page actions share one row; on a narrow phone the
          actions wrap under it and stay right-aligned (marginLeft auto). */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 12,
          rowGap: 0,
        }}
      >
        <Breadcrumbs items={[{ label: "Aircraft", href: "/aircraft" }, { label: entry.tail }]} />
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto" }}>
          <a
            href="#flight-history"
            className="ss-mono"
            data-testid="flight-history-link"
            style={{
              display: "inline-flex",
              alignItems: "center",
              minHeight: 44,
              padding: "0 4px",
              fontSize: 12,
              color: SS_TOKENS.fg1,
              textDecoration: "underline",
              whiteSpace: "nowrap",
            }}
          >
            Flight history ↓
          </a>
          {recentFlight && (
            <ShareLinkButton
              path={`/flight/${entry.tail}/${flightIdFromTs(recentFlight.session.start_ts)}`}
              label="Share flight"
              size="sm"
            />
          )}
        </div>
      </div>

      <JsonLd
        data={[
          planePageJsonLd(entry, fleetHex(entry), dossier),
          breadcrumbJsonLd([
            { name: "SmokySignal", path: "/" },
            { name: "All aircraft", path: "/aircraft" },
            { name: entry.tail, path: `/plane/${entry.tail}` },
          ]),
        ]}
      />
      <header>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <h1
            className="ss-mono"
            style={{
              fontSize: 24,
              fontWeight: 700,
              color: SS_TOKENS.fg0,
              letterSpacing: "-.02em",
              margin: 0,
              lineHeight: "inherit",
            }}
          >
            {entry.tail}
          </h1>
          {entry.nickname && (
            <span style={{ fontSize: 14, color: SS_TOKENS.fg1, fontStyle: "italic" }}>
              &ldquo;{displayNickname(entry.nickname)}&rdquo;
            </span>
          )}
        </div>
        <div
          className="ss-mono"
          style={{ fontSize: 12, color: SS_TOKENS.fg2, marginTop: 6, letterSpacing: ".04em" }}
        >
          {entry.operator} · {entry.model} · {entry.base}
        </div>
        {isOlderAirframe(entry.nickname) && (
          <p
            data-testid="plane-older-airframe"
            style={{ fontSize: 13, color: SS_TOKENS.fg1, lineHeight: 1.5, margin: "8px 0 0" }}
          >
            The older of two airframes that fly as Guardian One. Same
            callsign, a different tail.
          </p>
        )}
        <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <StatusPill
            kind={feedQuiet ? "feed_down" : up && isAlertMission(entry.role) ? "alert" : "clear"}
            label={
              feedQuiet
                ? "FEED QUIET"
                : up
                ? isAlertMission(entry.role)
                  ? "AIRBORNE · WATCHING"
                  : "AIRBORNE"
                : live?.away && !live.away.on_ground
                  ? "AWAY · OUT OF STATE"
                  : "GROUNDED"
            }
            sub={
              feedQuiet
                ? snap.source !== "none"
                  ? `Last good read ${fmtAgoTs(snap.fetched_at)}`
                  : "No good read from either feed yet"
                : up
                ? fmtAloft(live?.time_aloft_min)
                : live?.away && !live.away.on_ground
                  ? `Flying outside our Washington coverage${typeof live.away.altitude_ft === "number" ? ` at ${live.away.altitude_ft.toLocaleString("en-US")} ft` : ""}`
                  : recentFlight
                  ? `Last flew ${fmtAgoTs(recentFlight.session.end_ts)}`
                  : live?.last_seen_min != null
                    ? `Last contact ${fmtAgo(live.last_seen_min)}`
                    : "No recent contact"
            }
            big
            tooltip={
              feedQuiet
                ? "Both feeds are quiet, so this tail's state right now is unknown."
                : up
                ? "Live state from latest ADS-B observation."
                : "Some helicopters fly with intermittent transponder coverage; 'last contact' (most recent ADS-B trace) isn't always 'last flew' (most recent completed flight session)."
            }
          />
          <Tooltip content={roleTooltip(entry.role)}>
            <span tabIndex={0} className="ss-mono" style={roleBadgeStyle(entry.role)}>
              {roleBadgeText(entry.role)}
            </span>
          </Tooltip>
          <Tooltip
            content={
              entry.roleConfidence === "confirmed"
                ? "Confirmed. The FAA owner record and an agency source agree."
                : "Tentative. One source only, or the callsign-to-tail link is inferred. May be refined."
            }
          >
            <span
              tabIndex={0}
              className="ss-mono"
              data-confidence={entry.roleConfidence}
              style={confidenceBadgeStyle(entry.roleConfidence)}
            >
              {confidenceLabel(entry.roleConfidence)}
            </span>
          </Tooltip>
        </div>
      </header>

      <div className="ss-detail-grid">
      {/* Left column at >= 1024px: the maps. Right: the record. On a
          phone both columns flatten and `order` keeps the reading order. */}
      <div className="ss-detail-col ss-detail-tall" data-testid="plane-col-map">
      <section style={{ order: 3 }}>
        <h2 className="ss-eyebrow" style={{ margin: "0 0 8px", fontWeight: "inherit" }}>
          {recentFlight && !up ? "Last flight" : "Recent track"}
        </h2>
        <RecentTrackBlock
          tail={entry.tail}
          flight={recentFlight}
          live={live ?? null}
          isAirborne={up}
          hour12={hour12}
        />
      </section>

      <section style={{ order: 4 }}>
        <Card padded={false}>
          <div style={{ padding: "12px 14px 8px" }}>
            <h2 className="ss-eyebrow" style={{ margin: 0, fontWeight: "inherit" }}>Where this plane patrols</h2>
            <div
              style={{
                fontSize: 12,
                color: SS_TOKENS.fg2,
                marginTop: 2,
              }}
            >
              30-day heatmap of recorded positions
            </div>
          </div>
          <PerPlaneHeatLayer tail={entry.tail} />
        </Card>
      </section>

      {/* Flight history: kept as its own block (see components/PlaneHistory.tsx). */}
      <section
        id="flight-history"
        aria-label="Flight history"
        data-testid="flight-history-section"
        style={{ order: 6 }}
      >
        <Card padded={false}>
          <div style={{ padding: "12px 14px 10px" }}>
            <h2 className="ss-eyebrow" style={{ margin: 0, fontWeight: "inherit" }}>Flight history</h2>
            <div style={{ fontSize: 12, color: SS_TOKENS.fg1, marginTop: 2 }}>
              Every flight on record for a period. Pacific dates.
            </div>
          </div>
          <PlaneHistory tail={entry.tail} since={since} />
        </Card>
      </section>
      </div>

      <div className="ss-detail-col" data-testid="plane-col-record">
      <div style={{ order: 1 }}>
        <ClassificationCard entry={entry} />
      </div>

      <section style={{ order: 2 }}>
        {up && live ? (
          <LiveDataBlock live={live} updatedSec={updatedSec} />
        ) : (
          <GroundedNote live={live} feedQuiet={feedQuiet} />
        )}
      </section>

      <div style={{ order: 2 }}>
        <Dossier view={dossier} />
      </div>

      <div style={{ order: 5 }}>
        <Logbook tail={entry.tail} nickname={entry.nickname} hour12={hour12} />
      </div>

      <div style={{ order: 7 }}>
        <FleetMeta tail={entry.tail} hex={fleetHex(entry).toUpperCase()} role={entry.roleDescription} />
      </div>

      <div style={{ order: 8 }}>
        <PlaneRelated
          tail={entry.tail}
          latestFlight={
            recentFlight
              ? { id: flightIdFromTs(recentFlight.session.start_ts), startTs: recentFlight.session.start_ts }
              : null
          }
        />
      </div>
      </div>
      </div>
    </main>
  );
}

function LiveDataBlock({
  live,
  updatedSec,
}: {
  live: Aircraft;
  updatedSec: number;
}) {
  return (
    <Card>
      <div className="ss-eyebrow" style={{ marginBottom: 10 }}>
        Currently
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 10,
        }}
      >
        <KV
          label="ALT"
          value={live.altitude_ft != null ? `${live.altitude_ft.toLocaleString()}′` : "—"}
          tooltip="Pressure altitude in feet, from the aircraft's transponder."
        />
        <KV
          label="GS"
          value={live.ground_speed_kt != null ? `${live.ground_speed_kt} kt` : "—"}
          tooltip="Ground speed in knots. 1 kt ≈ 1.15 mph."
        />
        <KV
          label="HDG"
          value={live.heading != null ? `${Math.round(live.heading)}°` : "—"}
          tooltip="Heading in degrees magnetic. 0° = north, 90° = east."
        />
        <SquawkKV squawk={live.squawk ?? null} />
      </div>
      <div
        className="ss-mono"
        style={{
          fontSize: 12,
          color: SS_TOKENS.fg2,
          marginTop: 12,
          letterSpacing: ".04em",
        }}
      >
        Updated {updatedSec}s ago
      </div>
    </Card>
  );
}

function GroundedNote({ live, feedQuiet = false }: { live: Aircraft | undefined; feedQuiet?: boolean }) {
  const lastSeen = live?.last_seen_min;
  return (
    <Card>
      <div className="ss-eyebrow" style={{ marginBottom: 6 }}>
        Currently
      </div>
      <div style={{ fontSize: 14, color: SS_TOKENS.fg1 }}>
        {feedQuiet ? (
          "No live read. Both feeds are quiet, so where it is right now is unknown."
        ) : lastSeen != null ? (
          <>
            On the ground. Last position broadcast{" "}
            <span className="ss-mono" style={{ color: SS_TOKENS.fg0 }}>
              {fmtAgo(lastSeen)}
            </span>{" "}
            back.
          </>
        ) : (
          "On the ground. Awaiting next position broadcast."
        )}
      </div>
    </Card>
  );
}

function KV({
  label,
  value,
  tooltip,
}: {
  label: string;
  value: React.ReactNode;
  tooltip?: React.ReactNode;
}) {
  const card = (
    <div
      tabIndex={tooltip ? 0 : undefined}
      style={{
        background: SS_TOKENS.bg2,
        padding: "10px 12px",
        borderRadius: 8,
        cursor: tooltip ? "help" : "default",
      }}
    >
      <div
        className="ss-mono"
        style={{
          fontSize: 12,
          color: SS_TOKENS.fg2,
          letterSpacing: ".1em",
        }}
      >
        {label}
      </div>
      <div
        className="ss-mono"
        style={{
          fontSize: 18,
          fontWeight: 600,
          color: SS_TOKENS.fg0,
          marginTop: 3,
        }}
      >
        {value}
      </div>
    </div>
  );
  if (!tooltip) return card;
  return <Tooltip content={tooltip}>{card}</Tooltip>;
}

function SquawkKV({ squawk }: { squawk: string | null }) {
  let color: string = SS_TOKENS.fg0;
  const value = squawk ?? "—";
  let alertNote: string | null = null;
  if (!squawk) {
    // fg2 not fg3 — fg3 fails WCAG AA on bg-0 for body text. Same
    // fix pattern as the FleetMeta footer (PR #13).
    color = SS_TOKENS.fg2;
  } else if (squawk === "7700" || squawk === "7500") {
    color = SS_TOKENS.danger;
    alertNote = squawk === "7700" ? "EMERGENCY" : "HIJACK";
  } else if (squawk === "7600") {
    color = SS_TOKENS.warn;
    alertNote = "COMMS";
  }
  return (
    <Tooltip content="4-digit transponder code. 1200 = VFR. 7500 = hijack, 7600 = radio failure, 7700 = general emergency.">
    <div
      tabIndex={0}
      style={{
        background: SS_TOKENS.bg2,
        padding: "10px 12px",
        borderRadius: 8,
        cursor: "help",
      }}
    >
      <div
        className="ss-mono"
        style={{
          fontSize: 12,
          color: SS_TOKENS.fg2,
          letterSpacing: ".1em",
        }}
      >
        SQUAWK
      </div>
      <div
        className="ss-mono"
        style={{
          fontSize: 18,
          fontWeight: 600,
          color,
          marginTop: 3,
        }}
      >
        {value}
      </div>
      {alertNote && (
        <div
          className="ss-mono"
          style={{
            fontSize: 12,
            color,
            marginTop: 2,
            letterSpacing: ".1em",
          }}
        >
          {alertNote}
        </div>
      )}
    </div>
    </Tooltip>
  );
}

function RecentTrackBlock({
  tail,
  flight,
  live,
  isAirborne,
  hour12,
}: {
  tail: string;
  flight: RecentFlightForTail | null;
  live: Aircraft | null;
  isAirborne: boolean;
  hour12: boolean;
}) {
  // Mount the map whenever there's anything to render — historical
  // session OR a currently-airborne tail with a live position. The
  // live-polling inside PlaneTrackMap fills in the polyline as new
  // /api/trails samples arrive (every 10 s); without this the map
  // stays a blank "No flight history yet" card for the first few
  // minutes after takeoff before the session has accumulated 2+
  // samples.
  const hasHistory = !!flight && flight.points.length >= 2;
  const hasLivePosition =
    isAirborne && typeof live?.lat === "number" && typeof live?.lon === "number";
  if (!hasHistory && !hasLivePosition) {
    return (
      <Card>
        <div
          style={{
            fontSize: 13,
            color: SS_TOKENS.fg2,
            textAlign: "center",
            padding: "16px 8px",
            lineHeight: 1.45,
          }}
        >
          No flight history yet. Once {tail} goes up, the track shows up
          here.
        </div>
      </Card>
    );
  }

  // When the historical session is empty but the tail is live, seed the
  // map with the single current position so it renders centered while
  // the trail polls fill in.
  const seedPoints: TrackPoint[] = hasHistory
    ? flight!.points
    : hasLivePosition
      ? [
          {
            lat: live!.lat as number,
            lon: live!.lon as number,
            alt: live!.altitude_ft ?? null,
            spd: live!.ground_speed_kt ?? null,
            trk: live!.heading ?? null,
            ts: Math.floor(Date.now() / 1000),
          },
        ]
      : [];
  const inProgress = isAirborne || (flight?.inProgress ?? false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <PlaneTrackMap tail={tail} points={seedPoints} inProgress={inProgress} />
      {hasHistory && flight && <RecentTrackStats flight={flight} hour12={hour12} />}
      {hasHistory && flight && (
        <FlightIntel points={flight.points} inProgress={flight.inProgress} />
      )}
    </div>
  );
}

function RecentTrackStats({
  flight,
  hour12,
}: {
  flight: RecentFlightForTail;
  hour12: boolean;
}) {
  const { session, inProgress } = flight;
  return (
    <>
      <Card>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 10,
          }}
        >
          <KV label="FIRST" value={formatTs(session.start_ts, "datetime", { hour12 })} />
          <KV
            label={inProgress ? "NOW" : "LAST"}
            value={formatTs(session.end_ts, "datetime", { hour12 })}
          />
          <KV label="DURATION" value={fmtSessionDuration(session.duration_s)} />
          <KV label="SAMPLES" value={String(session.sample_count)} />
          <KV
            label="MAX ALT"
            value={
              session.max_alt_ft > 0
                ? `${session.max_alt_ft.toLocaleString()}′`
                : "—"
            }
          />
          <KV
            label="STATUS"
            value={inProgress ? "IN PROGRESS" : fmtAgoTs(session.end_ts)}
          />
        </div>
        <div
          style={{
            fontSize: 12,
            color: SS_TOKENS.fg2,
            marginTop: 12,
            lineHeight: 1.45,
          }}
        >
          Tap map to interact · pinch to zoom.
        </div>
      </Card>
    </>
  );
}

// "3h 12m" / "47m" — keeps the human-readable session-duration format
// for the FIRST/LAST/DURATION KV row.
function fmtSessionDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

// Mission, unit, confidence and sources for this tail. Sources come from
// the registry research (FAA registry first, then agency or press pages).
function ClassificationCard({ entry }: { entry: FleetEntry }) {
  const labels = sourceLabels(entry.sources);
  const unit = policeUnitLabel(entry.policeUnit);
  const rows: Array<[string, string]> = [["MISSION", missionLabel(entry.role)]];
  if (unit) rows.push(["UNIT", unit]);
  if (entry.secondaryMission) rows.push(["ALSO FLIES", missionLabel(entry.secondaryMission)]);
  rows.push(["BASED", entry.scope === "mutual_aid" ? "Out of state, mutual aid" : "Washington"]);
  rows.push(["CONFIDENCE", confidenceLabel(entry.roleConfidence)]);
  return (
    <section aria-label="Classification" data-testid="classification">
      <Card>
        <div className="ss-eyebrow" style={{ marginBottom: 10 }}>
          Classification
        </div>
        <dl
          style={{
            display: "grid",
            gridTemplateColumns: "auto 1fr",
            gap: "6px 14px",
            margin: 0,
          }}
        >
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
        {entry.roleNote && (
          <p style={{ fontSize: 12, color: SS_TOKENS.fg1, margin: "10px 0 0", lineHeight: 1.45 }}>
            {displayNicknameText(entry.roleNote)}
          </p>
        )}
        <div className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg2, letterSpacing: ".08em", marginTop: 12 }}>
          SOURCES
        </div>
        {entry.sources.length === 0 ? (
          <p style={{ fontSize: 12, color: SS_TOKENS.fg2, margin: "4px 0 0" }}>
            None on file yet.
          </p>
        ) : (
          // One wrapping row: each link keeps its 44 px touch target
          // (.ss-source-link) without a 44 px band of empty card per link.
          <ul style={{ listStyle: "none", padding: 0, margin: "2px 0 0", display: "flex", flexWrap: "wrap", columnGap: 18, rowGap: 0 }}>
            {entry.sources.map((url, i) => (
              <li key={url}>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ss-mono ss-source-link"
                  style={{
                    fontSize: 12,
                    color: SS_TOKENS.fg1,
                    textDecoration: "underline",
                    display: "inline-flex",
                    minHeight: 28,
                    alignItems: "center",
                  }}
                >
                  {labels[i]}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

function FleetMeta({
  tail,
  hex,
  role,
}: {
  tail: string;
  hex: string;
  role: string;
}) {
  return (
    <div
      className="ss-mono"
      style={{
        fontSize: 12,
        // fg2 instead of fg3 — fg3 (#3f4651) fails WCAG AA 4.5:1 against
        // bg-0 for body text. fg2 reads at ~5.2:1.
        color: SS_TOKENS.fg2,
        letterSpacing: ".06em",
        textAlign: "center",
        marginTop: 8,
        display: "flex",
        flexDirection: "column",
        gap: 4,
        alignItems: "center",
      }}
    >
      <div>
        <Tooltip content="ICAO24 Mode-S code — the unique aircraft identifier broadcast over ADS-B. Used to filter the live feed.">
          <span tabIndex={0} style={{ cursor: "help" }}>
            {hex}
          </span>
        </Tooltip>
        {" · "}
        {role.toUpperCase()}
      </div>
      <a
        href={`https://registry.faa.gov/aircraftinquiry/Search/NNumberResult?nNumberTxt=${tail}`}
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: SS_TOKENS.fg2, textDecoration: "none" }}
      >
        FAA registry →
      </a>
    </div>
  );
}
