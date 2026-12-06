// Fixed cameras near a road page's corridor (B49). The corridor lines in
// lib/corridor.ts are sketches with a few dozen vertices, so "within a
// third of a mile of the line" catches cameras on the streets beside a
// freeway as much as on it. Most Washington speed and red-light cameras
// sit on city streets (school zones, intersections); WSDOT work-zone speed
// vans move and are not in OSM. The page says so rather than implying a
// freeway camera.

import type { Corridor } from "./corridor";
import { distanceToPolylineNm } from "./corridor";
import type { Camera, CameraKind } from "./cameras";
import { stretchFor } from "./road";

/** Buffer around the corridor line, nm (about a third of a mile). */
export const ROAD_CAMERA_NM = 0.3;

export type RoadCameraStretch = {
  place: string;
  /** Position of the place along the corridor, for ordering. */
  order: number;
  counts: Record<CameraKind, number>;
};

export type RoadCameras = {
  counts: Record<CameraKind, number>;
  total: number;
  /** Stretches with a speed or red-light camera, in corridor order. */
  enforcement: RoadCameraStretch[];
};

function zero(): Record<CameraKind, number> {
  return { alpr: 0, speed: 0, red_light: 0 };
}

export function camerasNearRoad(cams: readonly Camera[], c: Corridor, bufferNm = ROAD_CAMERA_NM): RoadCameras {
  const counts = zero();
  const byPlace = new Map<string, RoadCameraStretch>();
  const order = new Map(c.places.map((p, i) => [p.name, i]));
  for (const cam of cams) {
    if (distanceToPolylineNm(cam.lat, cam.lon, c.path) > bufferNm) continue;
    counts[cam.kind] += 1;
    if (cam.kind === "alpr") continue;
    const place = stretchFor(cam.lat, cam.lon, c) ?? c.name;
    let row = byPlace.get(place);
    if (!row) {
      row = { place, order: order.get(place) ?? 999, counts: zero() };
      byPlace.set(place, row);
    }
    row.counts[cam.kind] += 1;
  }
  const enforcement = [...byPlace.values()].sort((a, b) => a.order - b.order || a.place.localeCompare(b.place));
  return { counts, total: counts.alpr + counts.speed + counts.red_light, enforcement };
}

/** "2 speed, 1 red-light" for one stretch. */
export function stretchCameraLine(counts: Record<CameraKind, number>): string {
  const parts: string[] = [];
  if (counts.speed) parts.push(`${counts.speed} speed`);
  if (counts.red_light) parts.push(`${counts.red_light} red-light`);
  return parts.join(", ");
}
