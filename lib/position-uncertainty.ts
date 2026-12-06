// Position uncertainty (B66). A clean ADS-B fix is good to a few metres,
// but some fixes are not: MLAT positions are triangulated by ground
// receivers, some transponders report a wide containment radius, and a
// position that is 20 s old has moved on by the time a rider sees it.
// Drawing those as a crisp chevron overstates what we know.
//
// For those fixes only, the radar draws a dashed ring of the plausible
// area, the card says "est.", and proximity tiers widen their re-arm
// slack so a jumpy fix does not end a pass and fire again. Clean ADS-B
// targets are unchanged.
//
// Pure: the map layer and proximity tiers just take the numbers.

import type { TrackCapture } from "./track-point";
import { ringCoords } from "./distance-rings";

export const METRES_PER_NM = 1852;
/** Containment radius at or above this counts as a loose fix. */
export const LOOSE_RC_M = 500;
/** A position this old or older counts as stale. */
export const STALE_POS_S = 20;
/** MLAT with no containment radius: assume a nautical mile. */
export const MLAT_DEFAULT_NM = 1;
/** Smallest ring worth drawing; anything tighter hides under the chevron. */
export const MIN_RING_NM = 0.25;
/** Cap, so one bad fix cannot paint half the map. */
export const MAX_RING_NM = 5;

export type UncertaintyReason = "mlat" | "radius" | "stale";

export type PositionUncertainty = {
  /** Radius of the plausible area, nautical miles. */
  nm: number;
  reasons: UncertaintyReason[];
};

/**
 * How far off this fix could be, or null for a clean ADS-B fix.
 * `gsKt` turns a stale fix's age into distance flown since.
 */
export function positionUncertainty(
  obs: TrackCapture | undefined | null,
  gsKt?: number | null,
): PositionUncertainty | null {
  if (!obs) return null;
  const reasons: UncertaintyReason[] = [];
  let nm = 0;
  const rc = typeof obs.rc === "number" && Number.isFinite(obs.rc) && obs.rc > 0 ? obs.rc : null;
  if (obs.ml === 1) {
    reasons.push("mlat");
    nm = Math.max(nm, rc != null ? rc / METRES_PER_NM : MLAT_DEFAULT_NM);
  }
  if (rc != null && rc >= LOOSE_RC_M) {
    reasons.push("radius");
    nm = Math.max(nm, rc / METRES_PER_NM);
  }
  const sp = typeof obs.sp === "number" && Number.isFinite(obs.sp) ? obs.sp : null;
  if (sp != null && sp >= STALE_POS_S) {
    reasons.push("stale");
    const gs = typeof gsKt === "number" && Number.isFinite(gsKt) && gsKt > 0 ? gsKt : 0;
    nm = Math.max(nm, (gs * sp) / 3600);
  }
  if (reasons.length === 0) return null;
  return { nm: Math.min(MAX_RING_NM, Math.max(MIN_RING_NM, nm)), reasons };
}

/** Short tag for the card. */
export const ESTIMATED_TAG = "est.";

/** Plain words for why, for a title attribute or help text. */
export function uncertaintyWhy(u: PositionUncertainty): string {
  const parts = u.reasons.map((r) =>
    r === "mlat" ? "position worked out by ground receivers" : r === "radius" ? "wide position error" : "position is old",
  );
  return `Estimated: ${parts.join(", ")}. Could be within ${u.nm.toFixed(1)} nm.`;
}

const MILES_PER_NM = 1.150779;

/** One dashed ring per uncertain aircraft, for the radar layer. */
export function uncertaintyFeatures(
  list: ReadonlyArray<{
    tail: string;
    lat?: number;
    lon?: number;
    airborne?: boolean;
    ground_speed_kt?: number;
    obs?: TrackCapture;
  }>,
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const a of list) {
    if (a.lat == null || a.lon == null) continue;
    const u = positionUncertainty(a.obs, a.ground_speed_kt);
    if (!u) continue;
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: ringCoords(a.lat, a.lon, u.nm * MILES_PER_NM, 48) },
      properties: { tail: a.tail, nm: Number(u.nm.toFixed(2)) },
    });
  }
  return { type: "FeatureCollection", features };
}
