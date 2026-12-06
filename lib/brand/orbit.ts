// orbit.ts: the hat mark with its blip flying a slow orbit above the
// crown, the way the bird circles a stretch of road. Same hat geometry as
// the logo (hatPaths); the blip and arc of the still mark become a moving
// blip on an elliptical track.
//
// Motion is SMIL (<animateMotion>), so it runs with no client JS. SMIL
// ignores prefers-reduced-motion, so the markup carries both versions:
// .ss-orbit-live (moving) and .ss-orbit-still (the plain mark); globals.css
// shows exactly one of them.

import { blipPaths, hatPaths } from "./glyph";

/** Orbit track on the 64-unit grid: over the crown, clear of it, and wider
 *  than it so it reads as a flight path rather than a halo. */
export const ORBIT = { cx: 32, cy: 10.5, rx: 16, ry: 4 } as const;

/** Seconds per lap. Calm, per BRAND.md motion rules. */
export const ORBIT_SECONDS = 9;

/**
 * One lap, starting at the front of the track (nearest the viewer) and
 * running clockwise on screen: front, left, back, right.
 */
export function orbitPath(o = ORBIT): string {
  const front = o.cy + o.ry;
  const back = o.cy - o.ry;
  return `M ${o.cx} ${front} A ${o.rx} ${o.ry} 0 0 1 ${o.cx} ${back} A ${o.rx} ${o.ry} 0 0 1 ${o.cx} ${front}`;
}

export type OrbitMarkOpts = {
  /** Hat colour. Any CSS colour; currentColor by default. */
  hat?: string;
  /** Blip and track colour. */
  blip?: string;
};

/** Inner SVG markup (no <svg> wrapper) on the 64×64 grid. */
export function orbitMarkPaths(opts: OrbitMarkOpts = {}): string {
  const hat = opts.hat ?? "currentColor";
  const blip = opts.blip ?? hat;
  const o = ORBIT;
  const path = orbitPath(o);
  const dur = `${ORBIT_SECONDS}s`;
  return `
    <g class="ss-orbit-live">
      <!-- Track: back half faint and dashed, front half like the mark's arc -->
      <path d="M ${o.cx - o.rx} ${o.cy} A ${o.rx} ${o.ry} 0 0 1 ${o.cx + o.rx} ${o.cy}"
            fill="none" stroke="${blip}" stroke-width="0.9" stroke-dasharray="1.4 2.2"
            stroke-linecap="round" opacity="0.25"/>
      <path d="M ${o.cx + o.rx} ${o.cy} A ${o.rx} ${o.ry} 0 0 1 ${o.cx - o.rx} ${o.cy}"
            fill="none" stroke="${blip}" stroke-width="1.2"
            stroke-linecap="round" opacity="0.4"/>
      <circle cx="0" cy="0" r="2.6" fill="${blip}">
        <animateMotion dur="${dur}" repeatCount="indefinite" path="${path}"/>
        <animate attributeName="r" dur="${dur}" repeatCount="indefinite"
                 values="2.6;1.9;2.6" keyTimes="0;0.5;1"/>
        <animate attributeName="opacity" dur="${dur}" repeatCount="indefinite"
                 values="1;0.55;1" keyTimes="0;0.5;1"/>
      </circle>
    </g>
    <g class="ss-orbit-still">${blipPaths(blip)}</g>
    ${hatPaths(hat)}
  `;
}
