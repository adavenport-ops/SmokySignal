"use client";

// /glance body. Read-only but for the small EXIT link and the ride button.
//
//   - Polls /api/aircraft every 15 s while visible (the server holds the
//     same read for ~10 s) and re-reads when the tab comes back.
//   - Distance + bearing only when geolocation is ALREADY granted. This
//     view never calls getCurrentPosition unless Permissions says
//     "granted", so it can never raise a prompt.
//   - Holds a screen wake lock while visible, released when hidden.
//   - Forces high contrast on <body> and restores it on exit.
//   - A stale or missing read renders FEED QUIET, never DOWN
//     (lib/glance.ts glanceModel).
//   - Ride mode (B25): a START RIDE button turns on voice readback in the
//     same tap (the iOS audio unlock) and re-takes the wake lock. While
//     riding, status changes are spoken (lib/ride-mode-core.ts) and a
//     RIDING badge with a STOP button stays in the top bar.
//   - B26: while riding with a known position, the nearest bird is called
//     out on entry (10 mi), every 2 or 5 min (EVERY button, or off) and on
//     leaving, at most one line a minute (lib/ride-callouts.ts).

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { formatTs } from "@/lib/time";
import {
  fmtMiles,
  glanceModel,
  type GlanceModel,
  type RiderPos,
} from "@/lib/glance";
import type { Snapshot } from "@/lib/types";
import { SpeedWarning } from "@/components/SpeedWarning";
import { RIDE_UNLOCKED_NOTE, ignoreStaleRead, rideCallout } from "@/lib/ride-mode-core";
import { isRiding, startRide, stopRide, subscribeRide } from "@/lib/ride-mode";
import { speakAlert } from "@/lib/voice-mode";
import {
  CAMERA_CALLOUT_KEY,
  HEADING_MIN_MI,
  INITIAL_CAMERA_STATE,
  headingFrom,
  parseCameraCallouts,
  planCameraCallout,
  type CameraCalloutState,
} from "@/lib/camera-callouts";
import type { Camera } from "@/lib/cameras";
import {
  CAMERA_FETCH_TIMEOUT_MS,
  CAMERA_STORE_KEY,
  NO_CAMERA_LIST_LINE,
  callableFromGeoJson,
  cameraListLine,
  parseStored,
  serializeStored,
  shouldReplace,
  type StoredCameras,
} from "@/lib/camera-store";
import { MIN_GAP_MS } from "@/lib/ride-callouts";
import { countsAsSmokey } from "@/lib/mission";
import {
  foldRideSample,
  rideSummaryView,
  startRideSummary,
  type RideState,
  type RideSummaryView,
} from "@/lib/ride-summary";
import {
  CALLOUT_REPEATS,
  CALLOUT_REPEAT_KEY,
  HEADING_MAX_AGE_MS,
  INITIAL_CALLOUT_STATE,
  clockHour,
  nextRideHeading,
  noteSpoken,
  parseRepeat,
  planCallout,
  rideStartState,
  type CalloutRepeat,
  type CalloutState,
  type RideHeading,
} from "@/lib/ride-callouts";
import { haversineNm } from "@/lib/geo";
import s from "./glance.module.css";

const POLL_MS = 15_000;

type WakeSentinel = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (t: string, l: () => void) => void;
};
type WakeNav = Navigator & {
  wakeLock?: { request: (t: "screen") => Promise<WakeSentinel> };
};

type Props = {
  initialSnapshot: Snapshot | null;
  serverNow: number;
  /** Validated ?mock= value to forward to the API, or null. */
  mock: string | null;
  /** Speed warning kill switch (lib/flags.ts). The rider opts in on /settings. */
  speedWarningAvailable?: boolean;
};

const WORD = { up: "UP", down: "DOWN", stale: "NO READ" } as const;

export function GlanceView({
  initialSnapshot,
  serverNow,
  mock,
  speedWarningAvailable = true,
}: Props) {
  const [snap, setSnap] = useState<Snapshot | null>(initialSnapshot);
  const [now, setNow] = useState(serverNow);
  const [rider, setRider] = useState<RiderPos | null>(null);
  const [mounted, setMounted] = useState(false);

  // Clock tick: drives the 24h clock and re-evaluates staleness.
  useEffect(() => {
    setMounted(true);
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Forced high contrast for as long as this screen is open.
  useEffect(() => {
    const prev = document.body.dataset.contrast;
    document.body.dataset.contrast = "high";
    return () => {
      if (prev === undefined) delete document.body.dataset.contrast;
      else document.body.dataset.contrast = prev;
    };
  }, []);

  // Poll the snapshot while visible.
  useEffect(() => {
    const url = `/api/aircraft${mock ? `?mock=${encodeURIComponent(mock)}` : ""}`;
    let timer: ReturnType<typeof setInterval> | null = null;
    let ctrl: AbortController | null = null;
    let alive = true;
    const poll = async () => {
      ctrl?.abort();
      ctrl = new AbortController();
      try {
        const r = await fetch(url, { cache: "no-store", signal: ctrl.signal });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = (await r.json()) as Snapshot;
        if (alive && j && Array.isArray(j.aircraft)) setSnap(j);
      } catch {
        // Keep the last snapshot; its age turns it into NO READ.
      }
    };
    const start = () => {
      if (timer) return;
      void poll();
      timer = setInterval(() => void poll(), POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
      ctrl?.abort();
    };
    const onVis = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [mock]);

  // Rider position, only when permission is already granted.
  useEffect(() => {
    if (!("geolocation" in navigator) || !navigator.permissions?.query) return;
    let watchId: number | null = null;
    let status: PermissionStatus | null = null;
    let dead = false;
    const clear = () => {
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      watchId = null;
    };
    const apply = () => {
      if (dead || !status) return;
      if (status.state !== "granted") {
        clear();
        setRider(null);
        return;
      }
      if (watchId != null || document.hidden) return;
      watchId = navigator.geolocation.watchPosition(
        (p) => setRider({ lat: p.coords.latitude, lon: p.coords.longitude }),
        () => setRider(null),
        { enableHighAccuracy: false, maximumAge: 15_000, timeout: 20_000 },
      );
    };
    const onVis = () => {
      if (document.hidden) clear();
      else apply();
    };
    navigator.permissions
      .query({ name: "geolocation" })
      .then((st) => {
        if (dead) return;
        status = st;
        st.onchange = apply;
        apply();
      })
      .catch(() => {});
    document.addEventListener("visibilitychange", onVis);
    return () => {
      dead = true;
      clear();
      if (status) status.onchange = null;
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Screen wake lock: hold while visible, release when hidden.
  const sentinel = useRef<WakeSentinel | null>(null);
  const acquireRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    const nav = navigator as WakeNav;
    if (!nav.wakeLock) return;
    let dead = false;
    const acquire = async () => {
      if (dead || document.hidden) return;
      if (sentinel.current && !sentinel.current.released) return;
      try {
        sentinel.current = await nav.wakeLock!.request("screen");
      } catch {
        sentinel.current = null; // battery saver, or no user activation yet
      }
    };
    const release = () => {
      const cur = sentinel.current;
      sentinel.current = null;
      if (cur && !cur.released) void cur.release().catch(() => {});
    };
    const onVis = () => (document.hidden ? release() : void acquire());
    acquireRef.current = acquire;
    void acquire();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", onVis);
      release();
    };
  }, []);

  const m = glanceModel(snap, now, rider);

  // Ride mode: speak status changes, then where the nearest bird is (B26).
  const riding = useSyncExternalStore(subscribeRide, isRiding, () => false);
  const lastRead = useRef<{ kind: GlanceModel["kind"]; count: number } | null>(
    null,
  );
  const callouts = useRef<CalloutState>(INITIAL_CALLOUT_STATE);
  // B57: when the screen last came back, and whether this stale run spoke its line.
  const visibleSince = useRef(0);
  const lostSpoken = useRef(false);
  useEffect(() => {
    visibleSince.current = Date.now();
    const onVis = () => {
      if (!document.hidden) visibleSince.current = Date.now();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const [repeat, setRepeat] = useState<CalloutRepeat>(2);
  useEffect(() => {
    try {
      setRepeat(parseRepeat(window.localStorage.getItem(CALLOUT_REPEAT_KEY)));
    } catch {
      // storage blocked: keep the default
    }
  }, []);
  // Re-plan every 5 s too, so a held line goes out once the gap is up.
  const calloutTick = Math.floor(now / 5000);
  const nearTail = m.nearest?.tail ?? null;
  const nearName = m.nearest?.name ?? "";
  const nearMiles = m.nearest?.miles ?? 0;
  const nearCompass = m.nearest?.compass ?? "";
  const nearBearing = m.nearest?.bearingDeg ?? null;
  // Clock callouts (B56): the rider's travel heading, computed on the
  // phone from timed fixes and never sent anywhere.
  const [rideHeading, setRideHeading] = useState<RideHeading | null>(null);
  const headingDeg =
    rideHeading && now - rideHeading.at <= HEADING_MAX_AGE_MS ? rideHeading.deg : null;
  useEffect(() => {
    const next = { kind: m.kind, count: m.count };
    // Just back on screen: the stale read is the old snapshot, not a dead zone (B57).
    if (ignoreStaleRead(next.kind, Date.now() - visibleSince.current)) return;
    const prev = lastRead.current;
    lastRead.current = next;
    if (!riding) {
      // Arriving from the home button: the start line is already playing.
      callouts.current = rideStartState(Date.now());
      lostSpoken.current = false;
      return;
    }
    const t = Date.now();
    const status = rideCallout(prev, next, lostSpoken.current);
    if (next.kind !== "stale") lostSpoken.current = false;
    else if (status) lostSpoken.current = true;
    if (status) {
      speakAlert(status.text, status.earcon);
      callouts.current = noteSpoken(callouts.current, t);
      return;
    }
    const plan = planCallout(
      callouts.current,
      nearTail
        ? {
            tail: nearTail,
            name: nearName,
            miles: nearMiles,
            compass: nearCompass,
            bearingDeg: nearBearing ?? undefined,
          }
        : null,
      t,
      repeat,
      headingDeg,
    );
    callouts.current = plan.state;
    if (plan.say) speakAlert(plan.say, "near");
  }, [
    m.kind,
    m.count,
    nearTail,
    nearName,
    nearMiles,
    nearCompass,
    nearBearing,
    headingDeg,
    riding,
    repeat,
    calloutTick,
  ]);

  // Camera callouts (lib/camera-callouts.ts): off by default, speed and
  // red-light cameras only. The list is kept on the phone (B57,
  // lib/camera-store.ts) so callouts keep working when the rider reopens the
  // page or turns them on in a dead zone; a newer dataset replaces it.
  const [camsOn, setCamsOn] = useState(false);
  const [cams, setCams] = useState<Camera[]>([]);
  const [camList, setCamList] = useState<{ list: StoredCameras; fromPhone: boolean } | "none" | null>(null);
  const camState = useRef<CameraCalloutState>(INITIAL_CAMERA_STATE);
  const lastFix = useRef<{ lat: number; lon: number } | null>(null);
  const lastFixAt = useRef<number>(0);
  const heading = useRef<number | null>(null);
  useEffect(() => {
    try {
      setCamsOn(parseCameraCallouts(window.localStorage.getItem(CAMERA_CALLOUT_KEY)));
    } catch {
      // storage blocked: stays off
    }
  }, []);
  useEffect(() => {
    if (!camsOn) return;
    let dead = false;
    let ctrl: AbortController | null = null;
    let stored: StoredCameras | null = null;
    try {
      stored = parseStored(window.localStorage.getItem(CAMERA_STORE_KEY));
    } catch {
      // storage blocked: network only
    }
    if (stored) {
      // Callouts work from the phone copy at once; the line says which map
      // once the network has answered or timed out.
      setCams(stored.cameras);
      setCamList({ list: stored, fromPhone: false });
    }
    const fallBackToPhone = () => {
      if (dead) return;
      if (stored) {
        setCams(stored.cameras);
        setCamList({ list: stored, fromPhone: true });
      } else {
        setCamList("none");
      }
    };
    const load = () => {
      ctrl?.abort();
      const mine = new AbortController();
      ctrl = mine;
      const timer = window.setTimeout(() => mine.abort(), CAMERA_FETCH_TIMEOUT_MS);
      fetch("/api/cameras", { signal: mine.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (dead || ctrl !== mine) return;
          const fresh = callableFromGeoJson(j);
          if (!fresh) return fallBackToPhone();
          if (shouldReplace(stored, fresh)) {
            stored = fresh;
            try {
              window.localStorage.setItem(CAMERA_STORE_KEY, serializeStored(fresh));
            } catch {
              // storage full or blocked: kept for this page only
            }
          }
          setCams(stored!.cameras);
          setCamList({ list: stored!, fromPhone: false });
        })
        .catch(() => {
          if (ctrl === mine) fallBackToPhone();
        })
        .finally(() => window.clearTimeout(timer));
    };
    load();
    // Signal back after a dead zone: check for a newer map.
    window.addEventListener("online", load);
    return () => {
      dead = true;
      ctrl?.abort();
      window.removeEventListener("online", load);
    };
  }, [camsOn]);
  // Heading from the last two meaningful fixes.
  useEffect(() => {
    if (!rider) return;
    const t = Date.now();
    const prevFix = lastFix.current;
    const h = headingFrom(prevFix, rider);
    if (h != null && prevFix) {
      heading.current = h;
      const miles = haversineNm(prevFix.lat, prevFix.lon, rider.lat, rider.lon) / 0.868976;
      const seconds = (t - lastFixAt.current) / 1000;
      setRideHeading((prev) => nextRideHeading(prev, { bearingDeg: h, miles, seconds }, t, HEADING_MIN_MI));
      lastFix.current = rider;
      lastFixAt.current = t;
    } else if (!prevFix) {
      lastFix.current = rider;
      lastFixAt.current = t;
    }
  }, [rider]);
  useEffect(() => {
    if (!riding || !camsOn || cams.length === 0 || !rider) return;
    const t = Date.now();
    const last = callouts.current.lastSpokeAt;
    const plan = planCameraCallout(
      camState.current,
      cams,
      rider,
      heading.current,
      last == null || t - last >= MIN_GAP_MS,
    );
    camState.current = plan.state;
    if (plan.say) {
      speakAlert(plan.say, "camera");
      callouts.current = noteSpoken(callouts.current, t);
    }
  }, [riding, camsOn, cams, rider, calloutTick]);
  // Ride summary (B50): folded in memory while riding, shown once at STOP.
  const rideState = useRef<RideState | null>(null);
  const wasRiding = useRef(false);
  const [summary, setSummary] = useState<RideSummaryView | null>(null);
  useEffect(() => {
    if (riding && !wasRiding.current) {
      rideState.current = startRideSummary(Date.now());
      setSummary(null);
    } else if (!riding && wasRiding.current && rideState.current) {
      setSummary(rideSummaryView(rideState.current, Date.now()));
      rideState.current = null;
    }
    wasRiding.current = riding;
  }, [riding]);
  useEffect(() => {
    if (!riding || !rideState.current) return;
    const birds = (snap?.aircraft ?? [])
      .filter((a) => a.airborne && countsAsSmokey(a))
      .map((a) => ({ tail: a.tail, name: a.nickname ?? a.tail, lat: a.lat ?? null, lon: a.lon ?? null }));
    rideState.current = foldRideSample(rideState.current, {
      nowMs: Date.now(),
      rider,
      birds,
      cameras: camsOn ? cams : null,
    });
  }, [riding, snap, rider, camsOn, cams]);

  const toggleCams = () => {
    const next = !camsOn;
    setCamsOn(next);
    camState.current = INITIAL_CAMERA_STATE;
    try {
      window.localStorage.setItem(CAMERA_CALLOUT_KEY, next ? "1" : "0");
    } catch {
      // storage blocked: this page only
    }
  };

  const cycleRepeat = () => {
    const i = CALLOUT_REPEATS.indexOf(repeat);
    const nextRepeat = CALLOUT_REPEATS[(i + 1) % CALLOUT_REPEATS.length]!;
    setRepeat(nextRepeat);
    try {
      window.localStorage.setItem(CALLOUT_REPEAT_KEY, String(nextRepeat));
    } catch {
      // storage blocked: this page only
    }
  };
  const clock = mounted ? formatTs(now, "time-sec") : "--:--:--";
  const read = m.readAt != null ? formatTs(m.readAt, "time-sec") : null;

  return (
    <main
      className={s.root}
      data-glance
      data-kind={m.kind}
      data-riding={riding ? "1" : "0"}
      aria-label="Smokey status at a glance"
    >
      <div className={s.bar}>
        <Link
          href="/"
          className={`${s.exit} ss-mono`}
          aria-label="Leave handlebar mode, back to SmokySignal"
          data-testid="escape-link"
        >
          ← SmokySignal
        </Link>
        <span
          className={`${s.clock} ss-mono`}
          data-glance-clock
          suppressHydrationWarning
        >
          {clock}
        </span>
      </div>

      <div className={s.rideRow}>
        {mounted && riding ? (
          <span className={s.ride}>
            <span
              className={`${s.riding} ss-mono`}
              data-testid="ride-mode-badge"
            >
              RIDING
            </span>
            <button
              type="button"
              className={`${s.rideBtn} ss-mono`}
              data-testid="ride-mode-stop"
              onClick={() => stopRide()}
            >
              STOP
            </button>
            <button
              type="button"
              className={`${s.rideBtn} ss-mono`}
              data-testid="ride-callout-repeat"
              aria-label="How often to call out the nearest bird"
              onClick={cycleRepeat}
            >
              {repeat === 0 ? "CALLOUTS OFF" : `EVERY ${repeat}M`}
            </button>
            <button
              type="button"
              className={`${s.rideBtn} ss-mono`}
              data-testid="ride-camera-callouts"
              aria-pressed={camsOn}
              aria-label="Call out speed and red-light cameras"
              onClick={toggleCams}
            >
              {camsOn ? "CAMERAS ON" : "CAMERAS OFF"}
            </button>
          </span>
        ) : (
          <button
            type="button"
            className={`${s.rideBtn} ss-mono`}
            data-testid="ride-mode-start"
            onClick={() => {
              lastRead.current = { kind: m.kind, count: m.count };
              callouts.current = rideStartState(Date.now());
              startRide();
              void acquireRef.current();
            }}
          >
            START RIDE
          </button>
        )}
      </div>

      <div className={s.main}>
        <div className={s.status} role="status" aria-live="polite">
          <h1 className={`${s.word} ss-mono`} data-glance-word>
            {WORD[m.kind]}
          </h1>
          <p className={s.sub}>{subLine(m)}</p>
        </div>
        <Panel m={m} read={read} headingDeg={headingDeg} />
      </div>

      {mounted && !riding && summary && (
        <section className={s.rideSummary} data-testid="ride-summary" aria-label="Ride summary">
          <p className={`${s.rideSummaryHead} ss-mono`}>{summary.headline}</p>
          {summary.birds.length > 0 ? (
            <ul className={s.rideSummaryList}>
              {summary.birds.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className={s.rideSummaryLine}>Nothing we track was up while you rode.</p>
          )}
          {summary.cameras ? <p className={s.rideSummaryLine}>{summary.cameras}</p> : null}
          <p className={s.rideNote}>Worked out on this phone. Not sent anywhere, gone when you close the page.</p>
          <button type="button" className={`${s.rideBtn} ss-mono`} data-testid="ride-summary-done" onClick={() => setSummary(null)}>
            DONE
          </button>
        </section>
      )}

      {mounted && riding && camsOn && camList === "none" && (
        <p className={s.rideNote} data-testid="ride-camera-list" data-from="none">
          {NO_CAMERA_LIST_LINE}
        </p>
      )}
      {mounted && riding && camsOn && camList && camList !== "none" && (
        <p className={s.rideNote} data-testid="ride-camera-list" data-from={camList.fromPhone ? "phone" : "network"}>
          {cameraListLine(camList.list, camList.fromPhone)
            .split(/(\d{4}-\d{2}-\d{2})/)
            .map((part, i) => (i % 2 ? <span key={i} style={{ whiteSpace: "nowrap" }}>{part}</span> : part))}
        </p>
      )}

      {mounted && riding && (
        <p className={s.rideNote} data-testid="ride-mode-note">
          {RIDE_UNLOCKED_NOTE}
        </p>
      )}

      <div className={`${s.foot} ss-mono`}>
        <span>{read ? `READ ${read}` : "NO READ YET"}</span>
        <span>
          {m.ageS != null && m.kind !== "stale"
            ? `${m.ageS}s ago`
            : "smokysignal.app"}
        </span>
      </div>

      {/* N1b speed warning: on-device only, opt-in from /settings. */}
      <SpeedWarning
        aircraft={snap?.aircraft}
        available={speedWarningAvailable}
        variant="full"
      />
    </main>
  );
}

function subLine(m: GlanceModel): string {
  if (m.kind === "up") {
    const n = m.count;
    return `${n} bird${n === 1 ? "" : "s"} up. Mind the throttle.`;
  }
  if (m.kind === "down") return "No bird up. Send it.";
  return "Feed's quiet.";
}

function Panel({ m, read, headingDeg }: { m: GlanceModel; read: string | null; headingDeg: number | null }) {
  if (m.kind === "up" && m.nearest) {
    return (
      <section
        className={s.nearest}
        aria-label="Nearest Smokey"
        data-glance-nearest
      >
        <span className={`${s.label} ss-mono`}>
          Nearest &middot; {m.nearest.name}
        </span>
        <span className={`${s.dist} ss-mono`}>{fmtMiles(m.nearest.miles)}</span>
        {headingDeg != null ? (
          <span className={`${s.bearing} ss-mono`} data-glance-pointer style={{ display: "inline-flex", alignItems: "center", gap: "0.25em" }}>
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              width="1em"
              height="1em"
              style={{ transform: `rotate(${m.nearest.bearingDeg - headingDeg}deg)`, flex: "0 0 auto" }}
            >
              <path d="M12 2 L19 20 L12 16 L5 20 Z" fill="currentColor" />
            </svg>
            {clockHour(m.nearest.bearingDeg, headingDeg)} o&apos;clock
          </span>
        ) : (
          <span className={`${s.bearing} ss-mono`}>
            {m.nearest.compass} {String(m.nearest.bearingDeg).padStart(3, "0")}
            &deg;
          </span>
        )}
      </section>
    );
  }
  if (m.kind === "up") {
    return (
      <section className={s.nearest} aria-label="Nearest Smokey">
        <span className={`${s.label} ss-mono`}>
          Nearest{m.leadName ? ` · ${m.leadName}` : ""}
        </span>
        <p className={s.note}>
          Distance needs location. It is off for this site, or not reporting.
          Allow it in your browser settings before you ride.
        </p>
      </section>
    );
  }
  if (m.kind === "down") {
    return (
      <section className={s.nearest} aria-label="Sky">
        <span className={`${s.label} ss-mono`}>Sky</span>
        <p className={s.note}>
          Nothing up over Washington on the last read. Smokey can be up at any
          hour.
        </p>
      </section>
    );
  }
  return (
    <section className={s.nearest} aria-label="Feed">
      <span className={`${s.label} ss-mono`}>Feed quiet</span>
      <p className={s.note}>
        {read
          ? `Last good read ${read}. Not calling it down. Checking again.`
          : "No good read yet. Not calling it down. Checking again."}
      </p>
    </section>
  );
}
