// The hat mark with its blip flying a slow orbit (lib/brand/orbit.ts).
// Server-rendered SVG, no client JS. Under prefers-reduced-motion it is
// the still mark (globals.css swaps .ss-orbit-live for .ss-orbit-still).

import { orbitMarkPaths } from "@/lib/brand/orbit";

export function OrbitMark({
  size = 96,
  hat = "currentColor",
  blip,
  className,
}: {
  size?: number;
  /** Hat colour; currentColor by default. */
  hat?: string;
  /** Blip and track colour; the hat colour by default. */
  blip?: string;
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      aria-hidden
      focusable="false"
      data-orbit-mark
      style={{ display: "block", overflow: "visible" }}
      dangerouslySetInnerHTML={{ __html: orbitMarkPaths({ hat, blip }) }}
    />
  );
}
