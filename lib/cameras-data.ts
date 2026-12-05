// The committed camera file, typed. Server-side and the /api/cameras
// route import this; the radar layer fetches the route instead of
// bundling ~100 KB of points.

import data from "../data/cameras/wa.json";
import type { CameraFile } from "./cameras";

export const CAMERAS: CameraFile = data as CameraFile;
