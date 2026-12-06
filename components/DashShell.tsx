"use client";

import { useMemo, type ReactNode } from "react";
import Link from "next/link";
import { useAircraft } from "@/lib/hooks/useAircraft";
import { useRiderPos } from "@/lib/hooks/useRiderPos";
import { SS_TOKENS } from "@/lib/tokens";
import { countsAsSmokey } from "@/lib/mission";
import { computeStatus, feedDownStatus, makeFleetMap, type StatusKind } from "@/lib/status";
import { FLIGHTS_NEAR_NM, contextLineText } from "@/lib/flights-context";
import { haversineNm } from "@/lib/geo";
import { fmtAloft } from "@/lib/time";
import { roleBadgeStyle, roleBadgeText } from "@/lib/role-display";
import { StatusPill } from "./StatusPill";
import { Card } from "./Card";
import { AlertsOptInCard } from "./AlertsOptInCard";
import { ProximityFlash } from "./ProximityFlash";
import { ShareStatusButton } from "./ShareStatusButton";
import { SpeedWarning } from "./SpeedWarning";
import type { Aircraft, Snapshot } from "@/lib/types";
import { displayNickname } from "@/lib/nickname-display";
const NEAR_NM = FLIGHTS_NEAR_NM;
// Top-N airborne planes to surface in the watcher list. Three is enough
// to convey crowdedness without dominating the screen.
const NEAREST_LIST_LIMIT = 3;

type Props = {
  initial: Snapshot;
  mockOn?: boolean;
  /** Page heading + Now/Recent switch, rendered above the live cards.
   *  The status pill sits on the heading row. */
  header: ReactNode;
  /** The Now/Recent segmented control, rendered under the heading row. */
  switcher?: ReactNode;
  /** Server kill switch for the rider speed warning (lib/flags.ts). */
  speedWarningAvailable?: boolean;
};

/**
 * The "Now" tab of /flights: what is up, and the nearest watchers to
 * the rider. The recent-events feed is the "Recent" tab
 * (components/ActivityFeed.tsx), so it is not repeated here.
 */
export function DashShell({
  initial,
  mockOn = false,
  header,
  switcher,
  speedWarningAvailable = true,
}: Props) {
  const snap = useAircraft(initial, mockOn);
  const { pos, unavailable: locationBlocked } = useRiderPos();

  const airborne = useMemo(
    () => snap.aircraft.filter((a) => a.airborne),
    [snap.aircraft],
  );
  // Same rule as the home hero (lib/status.ts): any Smokey-class tail up
  // turns it orange, and a degraded snapshot is neither up nor clear. The
  // pill used to follow one tail (N305DK) and read ALL CLEAR while any
  // other Smokey flew, or while both feeds were down.
  const status = useMemo(() => {
    if (snap.degraded) return feedDownStatus(snap.source !== "none" ? snap.fetched_at : null);
    return computeStatus(snap, makeFleetMap(snap.aircraft));
  }, [snap]);
  const up = status.kind === "alert";

  // Top-N airborne planes by Haversine distance — sorted ascending so
  // nearestList[0] is the single closest. Drives both the watcher list
  // and the proximity-flash trigger.
  const nearestList = useMemo<
    Array<{ plane: Aircraft; distanceNm: number }>
  >(() => {
    if (!pos) return [];
    const ranked: Array<{ plane: Aircraft; distanceNm: number }> = [];
    for (const a of airborne) {
      if (a.lat == null || a.lon == null) continue;
      ranked.push({
        plane: a,
        distanceNm: haversineNm(pos.lat, pos.lon, a.lat, a.lon),
      });
    }
    ranked.sort((x, y) => x.distanceNm - y.distanceNm);
    return ranked.slice(0, NEAREST_LIST_LIMIT);
  }, [pos, airborne]);
  // Closest Smokey-class tail, which can sit behind a closer medevac or
  // survey plane in the list above. Drives the heads-up line and flash.
  const nearestSmokey = useMemo(() => {
    if (!pos) return null;
    let best: { plane: Aircraft; distanceNm: number } | null = null;
    for (const a of airborne) {
      if (a.lat == null || a.lon == null || !countsAsSmokey(a)) continue;
      const d = haversineNm(pos.lat, pos.lon, a.lat, a.lon);
      if (!best || d < best.distanceNm) best = { plane: a, distanceNm: d };
    }
    return best;
  }, [pos, airborne]);
  const smokeyUnplaced = airborne.some((a) => countsAsSmokey(a) && (a.lat == null || a.lon == null));

  return (
    <main className="ss-page" style={{ gap: 14 }}>
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          minHeight: 44,
          marginTop: 4,
        }}
      >
        {header}
        <StatusPill
          kind={status.kind}
          label={status.pill}
          sub={`${airborne.length}/${snap.aircraft.length}`}
        />
      </header>

      {switcher}

      <UpNowCard airborne={airborne} />

      <NearestCard
        nearestList={nearestList}
        riderHasFix={Boolean(pos)}
        locationBlocked={locationBlocked}
        smokyUp={up}
      />

      <ContextLine
        statusKind={status.kind}
        airborneCount={airborne.length}
        riderHasFix={Boolean(pos)}
        nearestSmokey={nearestSmokey}
        smokeyUnplaced={smokeyUnplaced}
      />

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <ShareStatusButton snapshot={snap} />
      </div>

      <AlertsOptInCard />

      <ProximityFlash
        active={nearestSmokey != null && nearestSmokey.distanceNm <= NEAR_NM}
      />

      {/* N1b: on-device only, opt-in from /settings. */}
      <SpeedWarning aircraft={airborne} available={speedWarningAvailable} />
    </main>
  );
}

function NearestCard({
  nearestList,
  riderHasFix,
  locationBlocked,
  smokyUp,
}: {
  nearestList: Array<{ plane: Aircraft; distanceNm: number }>;
  riderHasFix: boolean;
  locationBlocked: boolean;
  smokyUp: boolean;
}) {
  return (
    <Card padded={false}>
      <div style={{ padding: "12px 14px 8px" }}>
        <span className="ss-eyebrow">Nearest watchers</span>
      </div>
      {nearestList.length > 0 ? (
        nearestList.map((entry, i) => (
          <NearestRow key={entry.plane.tail} entry={entry} primary={i === 0} />
        ))
      ) : (
        <NearestEmpty riderHasFix={riderHasFix} locationBlocked={locationBlocked} smokyUp={smokyUp} />
      )}
    </Card>
  );
}

function NearestRow({
  entry,
  primary,
}: {
  entry: { plane: Aircraft; distanceNm: number };
  primary: boolean;
}) {
  const inRange = entry.distanceNm <= NEAR_NM;
  return (
    <Link
      href={`/plane/${entry.plane.tail}`}
      prefetch={false}
      style={{
        display: "flex",
        gap: 12,
        alignItems: "baseline",
        justifyContent: "space-between",
        padding: "10px 14px",
        borderTop: `.5px solid ${SS_TOKENS.hairline}`,
        textDecoration: "none",
        color: "inherit",
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
          <span
            className="ss-mono"
            style={{
              fontSize: primary ? 15 : 13,
              fontWeight: 700,
              color: SS_TOKENS.fg0,
            }}
          >
            {entry.plane.tail}
          </span>
          {entry.plane.nickname && (
            <span
              style={{
                fontSize: 12,
                color: SS_TOKENS.fg1,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {displayNickname(entry.plane.nickname)}
            </span>
          )}
        </div>
        <div style={{ fontSize: 12, color: SS_TOKENS.fg1, marginTop: 1 }}>
          {entry.plane.operator} · {entry.plane.model}
        </div>
      </div>
      <span
        className="ss-mono"
        style={{
          fontSize: primary ? 18 : 14,
          fontWeight: 700,
          color: inRange ? SS_TOKENS.alert : SS_TOKENS.fg1,
        }}
      >
        {entry.distanceNm.toFixed(1)} nm
      </span>
    </Link>
  );
}

function NearestEmpty({
  riderHasFix,
  locationBlocked,
  smokyUp,
}: {
  riderHasFix: boolean;
  locationBlocked: boolean;
  smokyUp: boolean;
}) {
  const baseStyle: React.CSSProperties = {
    padding: "12px 14px 16px",
    borderTop: `.5px solid ${SS_TOKENS.hairline}`,
  };
  if (!smokyUp) {
    return (
      <div
        style={{ ...baseStyle, display: "flex", alignItems: "center", gap: 10 }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: SS_TOKENS.clear,
            boxShadow: `0 0 8px ${SS_TOKENS.clear}`,
          }}
        />
        <span style={{ fontSize: 14, color: SS_TOKENS.fg1 }}>
          All clear · Smokey&rsquo;s down
        </span>
      </div>
    );
  }
  // A bird is up: distance needs the rider's position. Nothing to measure
  // when the sky is clear, so the location ask only shows when it matters,
  // and never points at a browser prompt that was already refused.
  if (!riderHasFix) {
    return (
      <div data-testid="nearest-location" style={{ ...baseStyle, fontSize: 13, color: SS_TOKENS.fg2 }}>
        {locationBlocked
          ? "Location is blocked, so no distances. Allow it for this site in your browser settings."
          : "Waiting on your location. Allow it when your browser asks and distances show here."}
      </div>
    );
  }
  return (
    <div style={{ ...baseStyle, fontSize: 13, color: SS_TOKENS.fg2 }}>
      A plane is up but we don&rsquo;t have its position yet.
    </div>
  );
}

function ContextLine({
  statusKind,
  airborneCount,
  riderHasFix,
  nearestSmokey,
  smokeyUnplaced,
}: {
  statusKind: StatusKind;
  airborneCount: number;
  riderHasFix: boolean;
  nearestSmokey: { plane: Aircraft; distanceNm: number } | null;
  smokeyUnplaced: boolean;
}) {
  const t = contextLineText({
    statusKind,
    airborneCount,
    riderHasFix,
    nearestSmokey,
    smokeyUnplaced,
    nameOf: (p) => displayNickname(p.nickname ?? null) || p.tail,
  });
  if (!t) return null;
  const { text, tone } = t;
  const color = tone === "warn" ? SS_TOKENS.warn : tone === "clear" ? SS_TOKENS.clear : SS_TOKENS.fg1;
  return (
    <div
      style={{
        padding: "10px 14px",
        borderRadius: 12,
        background: SS_TOKENS.bg1,
        border: `.5px solid ${SS_TOKENS.hairline}`,
        fontSize: 13,
        color,
        textAlign: "center",
      }}
    >
      {text}
    </div>
  );
}

function UpNowCard({ airborne }: { airborne: Aircraft[] }) {
  return (
    <Card padded={false}>
      <div
        style={{
          padding: "12px 14px 8px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
        }}
      >
        <span className="ss-eyebrow">Tails up</span>
        <span className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg1 }}>
          {airborne.length}
        </span>
      </div>
      {airborne.length === 0 ? (
        <div
          style={{
            padding: "12px 14px 16px",
            borderTop: `.5px solid ${SS_TOKENS.hairline}`,
            fontSize: 13,
            color: SS_TOKENS.fg1,
          }}
        >
          Nothing up right now. The sky is quiet.
        </div>
      ) : (
        airborne.map((a) => (
          <Link
            key={a.tail}
            href={`/plane/${a.tail}`}
            prefetch={false}
            data-testid="up-now-row"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              minHeight: 52,
              padding: "8px 14px",
              borderTop: `.5px solid ${SS_TOKENS.hairline}`,
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span
                  className="ss-mono"
                  style={{ fontSize: 15, fontWeight: 700, color: SS_TOKENS.fg0 }}
                >
                  {a.tail}
                </span>
                {a.nickname && (
                  <span
                    style={{
                      fontSize: 12,
                      color: SS_TOKENS.fg1,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {displayNickname(a.nickname)}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: SS_TOKENS.fg1, marginTop: 2 }}>
                {a.operator} · {fmtAloft(a.time_aloft_min)}
              </div>
            </div>
            <span className="ss-mono" style={{ ...roleBadgeStyle(a.role), flexShrink: 0 }}>
              {roleBadgeText(a.role)}
            </span>
          </Link>
        ))
      )}
    </Card>
  );
}
