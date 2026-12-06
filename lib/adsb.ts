// Snapshot builder. Asks every regional ADS-B feed in parallel (adsb.fi,
// adsb.lol, airplanes.live when enabled) and unions their rows by ICAO
// hex. When none of them answered the tick is degraded. Adapters live in
// lib/feeds/*; the decision table is lib/feed-select.ts; the rate budget
// is lib/feed-budget.ts.

import { fleetHex } from "./seed";
import { getRegistry } from "./registry";
import { selectFeed, type FeedSpec } from "./feed-select";
import { minIntervalS, providerLimits } from "./feed-budget";
import {
  backoffFeed,
  claimFeedSlot,
  feedBackedOff,
  recallFeedRows,
  rememberFeedRows,
  writeFeedStatus,
} from "./feed-runtime";
import { fetchAdsbFi, hexListEnabled, type FiListResult } from "./feeds/adsbfi";
import { fiCircleWithCachedList } from "./fi-list-cache";
import { fetchAdsbLol } from "./feeds/adsblol";
import { airplanesLiveEnabled, fetchAirplanesLive } from "./feeds/airplaneslive";
import { FeedHttpError } from "./feeds/http";
import { REGION, regionZeroIsFailure } from "./feeds/region";
import { captureFields } from "./track-point";
import { uasContacts } from "./uas";
import type {
  Aircraft,
  AircraftLive,
  FeedSrc,
  FleetEntry,
  NormalizedAc,
  Snapshot,
} from "./types";

// In-memory state across requests — tracks first-seen timestamps so we can
// derive "minutes aloft" without a track-history table yet.
type SeenState = { firstSeenAt: number; lastSeenAt: number };
const seenByIcao = new Map<string, SeenState>();

/**
 * Time aloft lives in this in-memory map, so a cold instance used to
 * restart every bird at 0 min (B63). Seed it once from the last good
 * snapshot: first seen = that snapshot's time minus its time aloft. The
 * 10 minute gap rule below still ends a flight the feeds lost.
 */
export function seedSeenFromSnapshot(prev: Pick<Snapshot, "fetched_at" | "aircraft"> | null | undefined): number {
  if (!prev || seenByIcao.size > 0 || typeof prev.fetched_at !== "number") return 0;
  let n = 0;
  for (const a of prev.aircraft ?? []) {
    if (!a.airborne || !a.icao24 || typeof a.time_aloft_min !== "number") continue;
    seenByIcao.set(a.icao24.toLowerCase(), {
      firstSeenAt: prev.fetched_at - a.time_aloft_min * 60_000,
      lastSeenAt: prev.fetched_at,
    });
    n++;
  }
  return n;
}

/** Test hook. */
export function resetSeenForTest(): void {
  seenByIcao.clear();
}

// One overall budget across every upstream request this tick (all regional
// feeds in parallel). Per-request timeouts still apply inside it.
const UPSTREAM_BUDGET_MS = 10_000;

// The hot-path snapshot cache (lib/snapshot.ts) already holds each tick
// for 10 s, so a feed whose budget allows a request at least that often
// needs no extra gate. Only slower budgets pay a KV round trip.
const SNAPSHOT_TTL_S = 10;

const ZERO_IS_FAILURE = regionZeroIsFailure(REGION);

// A gated feed's last fleet rows are reused on the ticks it sits out, for
// one interval plus this slack. Past that the rows are dropped, so a feed
// that stops answering stops vouching for its tails.
const CARRY_SLACK_S = 60;

function gated(
  src: FeedSrc,
  intervalS: number,
  fleet: Set<string>,
): Pick<FeedSpec, "claim" | "onError" | "remember" | "recall"> {
  return {
    ...(intervalS > SNAPSHOT_TTL_S
      ? {
          claim: () => claimFeedSlot(src, intervalS),
          remember: (rows: NormalizedAc[]) =>
            rememberFeedRows(
              src,
              rows.filter((r) => fleet.has(r.hex)),
              intervalS + CARRY_SLACK_S,
            ),
          recall: () => recallFeedRows(src, intervalS + CARRY_SLACK_S),
        }
      : { claim: async () => !feedBackedOff(src) }),
    onError: async (e) => {
      if (e instanceof FeedHttpError && e.status === 429) {
        await backoffFeed(src, e.retryAfterS ?? Math.max(intervalS, 60));
      }
    },
  };
}

function regionalFeeds(
  budget: AbortSignal,
  fleet: Set<string>,
  onList: (l: FiListResult | null) => void,
): FeedSpec[] {
  const limits = providerLimits();
  return [
    {
      src: "fi",
      // Circle, plus the registry hex list unless SS_FEED_HEXLIST=0 (B34b).
      // The list comes from the last background refresh (lib/fi-list-cache.ts)
      // so this leg never waits out adsb.fi's 1 req/s spacing.
      fetch: async () => {
        if (!hexListEnabled()) {
          onList(null);
          return fetchAdsbFi(REGION, budget);
        }
        const r = await fiCircleWithCachedList([...fleet], () => fetchAdsbFi(REGION, budget));
        onList(r.list);
        return r.rows;
      },
      zeroIsFailure: ZERO_IS_FAILURE,
      ...gated("fi", minIntervalS(limits.fi), fleet),
    },
    {
      src: "lol",
      fetch: () => fetchAdsbLol(REGION, budget),
      zeroIsFailure: ZERO_IS_FAILURE,
      ...gated("lol", minIntervalS(limits.lol), fleet),
    },
    {
      src: "apl",
      enabled: airplanesLiveEnabled(),
      fetch: () => fetchAirplanesLive(REGION, budget),
      zeroIsFailure: ZERO_IS_FAILURE,
      ...gated("apl", minIntervalS(limits.apl), fleet),
    },
  ];
}

// ─── Normalize + merge ─────────────────────────────────────────────────────

/**
 * Fleet rows by hex, split into live (a circle feed saw it) and away (only
 * the adsb.fi registry hex list returned it, so it is outside the circle).
 * A list row that another circle feed also reported is live.
 */
export function splitLiveAway(
  raw: readonly NormalizedAc[],
  fleetHexes: ReadonlySet<string>,
  listHexes: readonly string[],
): { live: Map<string, NormalizedAc>; away: Map<string, NormalizedAc> } {
  const fromList = new Set(listHexes.map((h) => h.toLowerCase()));
  const live = new Map<string, NormalizedAc>();
  const away = new Map<string, NormalizedAc>();
  for (const ac of raw) {
    const hex = ac.hex.toLowerCase();
    if (!fleetHexes.has(hex)) continue;
    const circleSaw = (ac.sources ?? [ac.src]).some((s) => s && s !== "fi");
    if (fromList.has(hex) && !circleSaw) away.set(hex, ac);
    else live.set(hex, ac);
  }
  return { live, away };
}

export async function buildSnapshot(): Promise<Snapshot> {
  // Resolve the registry once per snapshot regen — getRegistry caches in
  // memory for 5s so this isn't a hot path on KV.
  const fleet = await getRegistry();
  const fleetByIcao = new Map<string, FleetEntry>();
  for (const f of fleet) {
    const hex = fleetHex(f);
    if (hex) fleetByIcao.set(hex, f);
  }
  const fleetHexes = [...fleetByIcao.keys()];

  // Caps the sum so slow regional feeds cannot stall the regen past ~10s.
  const budget = AbortSignal.timeout(UPSTREAM_BUDGET_MS);

  // Degraded = no trustworthy observation this tick. The aircraft list
  // below still gets built (every tail airborne:false) so consumers keep a
  // valid shape, but the flag tells the activity diff, track log, freshness
  // pointer and snapshot cache to treat it as a placeholder.
  let list: FiListResult | null = null;
  const { raw, source, degraded, feeds } = await selectFeed({
    sources: regionalFeeds(budget, new Set(fleetHexes), (l) => {
      list = l;
    }),
  });
  const listStats = list as FiListResult | null;
  // Per-feed status for /api/health. Best-effort: never fail the regen.
  try {
    await writeFeedStatus(feeds);
  } catch (e) {
    console.warn("[adsb] feed status write failed:", e);
  }

  const now = Date.now();
  // Rows only the adsb.fi hex list returned (no circle feed saw them) are
  // outside the Washington circle: shown as `away`, never as airborne.
  const { live: liveByIcao, away: awayByIcao } = splitLiveAway(
    raw,
    new Set(fleetByIcao.keys()),
    (listStats?.rows ?? []).map((r) => r.hex),
  );

  // Update first-seen state
  for (const [hex, _] of liveByIcao) {
    const prev = seenByIcao.get(hex);
    if (!prev || now - prev.lastSeenAt > 10 * 60 * 1000) {
      // new sighting (or > 10 min gap = treat as a new flight)
      seenByIcao.set(hex, { firstSeenAt: now, lastSeenAt: now });
    } else {
      seenByIcao.set(hex, { ...prev, lastSeenAt: now });
    }
  }

  const aircraft: Aircraft[] = fleet.map((entry) => {
    const hex = fleetHex(entry);
    const ac = liveByIcao.get(hex);
    const seen = seenByIcao.get(hex);

    if (!ac) {
      const last_seen_min = seen
        ? Math.floor((now - seen.lastSeenAt) / 60_000)
        : null;
      const away = awayByIcao.get(hex);
      const live: AircraftLive = {
        tail: entry.tail,
        icao24: hex,
        airborne: false,
        last_seen_min,
        ...(away && typeof away.lat === "number" && typeof away.lon === "number"
          ? {
              away: {
                lat: away.lat,
                lon: away.lon,
                ...(typeof away.alt_baro === "number" ? { altitude_ft: away.alt_baro } : {}),
                ...(typeof away.gs === "number" ? { ground_speed_kt: away.gs } : {}),
                on_ground: away.alt_baro === "ground",
              },
            }
          : {}),
      };
      return { ...entry, ...live };
    }

    const grounded = ac.alt_baro === "ground";
    const time_aloft_min = seen
      ? Math.max(0, Math.floor((now - seen.firstSeenAt) / 60_000))
      : 0;

    const live: AircraftLive = {
      tail: entry.tail,
      icao24: hex,
      airborne: !grounded,
      lat: ac.lat,
      lon: ac.lon,
      altitude_ft:
        typeof ac.alt_baro === "number" ? ac.alt_baro : undefined,
      ground_speed_kt: ac.gs,
      heading: ac.track,
      squawk: ac.squawk ?? null,
      ...(ac.src ? { src: ac.src } : {}),
      ...(ac.sources ? { feed_sources: ac.sources } : {}),
      obs: captureFields(ac),
      time_aloft_min: grounded ? undefined : time_aloft_min,
      last_seen_min: 0,
    };
    return { ...entry, ...live };
  });

  const uas = degraded ? [] : uasContacts(raw);

  return {
    fetched_at: now,
    source,
    aircraft,
    live_seen_count: raw.length,
    ...(listStats
      ? {
          hexlist: {
            asked: listStats.asked,
            found: listStats.found,
            tails: listStats.rows.map((r) => fleetByIcao.get(r.hex.toLowerCase())?.tail).filter((t): t is string => !!t),
            ...(listStats.error ? { error: listStats.error } : {}),
          },
        }
      : {}),
    ...(uas.length ? { uas } : {}),
    ...(degraded ? { degraded: true } : {}),
  };
}

export function anyAirborne(snap: Snapshot): boolean {
  return snap.aircraft.some((a) => a.airborne);
}
