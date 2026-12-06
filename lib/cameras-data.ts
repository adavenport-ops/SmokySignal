// The committed camera files, typed and merged. Server-side and the
// /api/cameras route import this; the radar layer fetches the route
// instead of bundling the points. One file per state (scripts/cameras.ts);
// each camera is tagged with its state on the way in.

import wa from "../data/cameras/wa.json";
import or from "../data/cameras/or.json";
import { brandName, type Camera, type CameraFile, type CameraState } from "./cameras";

export const CAMERA_FILES: Record<CameraState, CameraFile> = {
  WA: wa as CameraFile,
  OR: or as CameraFile,
};

function oldest(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

function merge(files: Record<CameraState, CameraFile>): CameraFile {
  const states = Object.keys(files) as CameraState[];
  const cameras: Camera[] = [];
  let fetched: string | null = null;
  let osmBase: string | null = null;
  for (const st of states) {
    const f = files[st];
    fetched = oldest(fetched, f.fetched);
    osmBase = oldest(osmBase, f.osm_base);
    for (const c of f.cameras) {
      const brand = brandName(c.brand);
      cameras.push({ ...c, ...(brand ? { brand } : {}), state: st });
    }
  }
  return {
    region: states.map((st) => files[st].region).join(","),
    // Oldest of the files: the page shows the stalest copy, not the freshest.
    fetched: fetched ?? new Date(0).toISOString(),
    osm_base: osmBase,
    source: files.WA.source,
    cameras,
  };
}

export const CAMERAS: CameraFile = merge(CAMERA_FILES);
