// Line-art plates for /story, drawn like a field manual: 1.5 px strokes,
// rounded caps, mono labels with leader lines (BRAND.md iconography). No
// alert orange or clear green anywhere: those colours mean live state.
// The one colour is the brand amber, on the hat mark inside the phone,
// which is the mark itself.
//
// Each plate is a 320×180 viewBox, server-rendered, with an aria-label
// that says what it shows. Geometry reuses the brand sources: the hat
// from lib/brand/glyph.ts (same path data, stroked), the plane from
// lib/brand/aircraft-glyphs.ts.

import { COLORS, hatPaths, markPaths } from "@/lib/brand/glyph";
import { planeGlyphPaths } from "@/lib/brand/aircraft-glyphs";
import { SS_TOKENS } from "@/lib/tokens";
import type { StoryChapter } from "@/lib/story";

const W = 320;
const H = 180;

const LINE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  vectorEffect: "non-scaling-stroke",
} as const;

const THIN = { ...LINE, strokeWidth: 1, opacity: 0.55 } as const;

function Label({
  x,
  y,
  children,
  anchor = "start",
  size = 11,
  fill = SS_TOKENS.fg1,
  weight,
}: {
  x: number;
  y: number;
  children: React.ReactNode;
  anchor?: "start" | "middle" | "end";
  size?: number;
  fill?: string;
  weight?: number;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      className="ss-mono"
      fontSize={size}
      fontWeight={weight}
      fill={fill}
      letterSpacing=".06em"
      stroke="none"
    >
      {children}
    </text>
  );
}

/** Leader line: from the thing, out to the label, with a dot at the thing. */
function Leader({ pts }: { pts: Array<[number, number]> }) {
  const [x0, y0] = pts[0]!;
  return (
    <g>
      <circle cx={x0} cy={y0} r={1.8} fill="currentColor" stroke="none" />
      <polyline points={pts.map((p) => p.join(",")).join(" ")} {...THIN} />
    </g>
  );
}

/** Top-down plane centred on (x, y), nose along `heading` (0 = up, clockwise degrees). */
function Plane({ x, y, heading, scale = 1.6, fill = SS_TOKENS.fg1 }: { x: number; y: number; heading: number; scale?: number; fill?: string }) {
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${heading}) scale(${scale}) translate(-12 -12.75)`}
      dangerouslySetInnerHTML={{ __html: planeGlyphPaths(fill) }}
    />
  );
}

/** A coiled cord from a to b: a helix seen side-on. */
export function coilPath(a: [number, number], b: [number, number], turns: number, r: number): string {
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  // Unit normal to the cord's run.
  const nx = -dy / len;
  const ny = dx / len;
  const steps = Math.max(24, Math.round(turns * 24));
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const th = t * turns * Math.PI * 2;
    // The loop drifts backwards along the run on each turn's top half.
    const along = t * len - Math.sin(th) * r * 0.9;
    const across = Math.cos(th) * r - r;
    const x = ax + (dx / len) * along + nx * across;
    const y = ay + (dy / len) * along + ny * across;
    pts.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `M ${pts.join(" L ")}`;
}

/** Arc of a circle around (cx, cy) from angle a0 to a1 (degrees, 0 = right, clockwise). */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (a: number): string => {
    const rad = (a * Math.PI) / 180;
    return `${(cx + r * Math.cos(rad)).toFixed(1)} ${(cy + r * Math.sin(rad)).toFixed(1)}`;
  };
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  return `M ${p(a0)} A ${r} ${r} 0 ${large} 1 ${p(a1)}`;
}

// ── I · THE HAT ───────────────────────────────────────────────────────────
// The mark's hat, stroked instead of filled, at 3x. Plate x = 64 + 3gx,
// plate y = -2 + 3gy for a glyph point (gx, gy).
function HatPlate() {
  const bg = SS_TOKENS.bg1;
  // hatPaths() fills; restyle it as line art with CSS on this group only.
  const hat = hatPaths(bg).replace(/fill="[^"]*"/g, `fill="${bg}"`);
  return (
    <>
      <style>{`
        .ss-plate-hat path, .ss-plate-hat rect, .ss-plate-hat circle {
          stroke: currentColor; stroke-width: 1.5; stroke-linecap: round;
          stroke-linejoin: round; vector-effect: non-scaling-stroke; opacity: 1;
        }
      `}</style>
      <g
        className="ss-plate-hat"
        transform="translate(64 -2) scale(3)"
        dangerouslySetInnerHTML={{ __html: hat }}
      />
      <Leader pts={[[184, 52], [212, 30], [224, 30]]} />
      <Label x={228} y={34}>PINCHED CROWN</Label>
      <Leader pts={[[199, 117], [226, 104], [258, 104]]} />
      <Label x={262} y={108}>BAND</Label>
      <Leader pts={[[76, 142], [60, 160], [52, 160]]} />
      <Label x={48} y={164} anchor="end">FLAT</Label>
      <Label x={48} y={177} anchor="end">BRIM</Label>
    </>
  );
}

// ── II · CHANNEL 19 ───────────────────────────────────────────────────────
function RadioPlate() {
  return (
    <>
      {/* Hand mic: body, push-to-talk key, grille slots */}
      <rect x={76} y={44} width={48} height={78} rx={20} {...LINE} />
      <rect x={69} y={66} width={7} height={34} rx={3} {...LINE} />
      {[60, 67, 74, 81, 88].map((y, i) => {
        const inset = i === 0 || i === 4 ? 16 : 11;
        return <line key={y} x1={76 + inset} y1={y} x2={124 - inset} y2={y} {...LINE} />;
      })}
      <line x1={92} y1={104} x2={108} y2={104} {...THIN} />
      {/* Strain relief and coiled cord */}
      <path d="M 96 122 L 96 128 L 104 128 L 104 122" {...LINE} />
      <path d={coilPath([100, 130], [34, 174], 7, 5)} {...THIN} />
      {/* Waves */}
      {[20, 34, 48].map((r, i) => (
        <path key={r} d={arcPath(132, 74, r, -48, 48)} {...LINE} opacity={1 - i * 0.25} />
      ))}
      <Label x={200} y={78} size={24} fill={SS_TOKENS.fg0} weight={600}>CH 19</Label>
      <Label x={202} y={98}>27.185 MHz</Label>
      <line x1={202} y1={112} x2={300} y2={112} {...THIN} />
      <Label x={202} y={132}>&ldquo;BEAR IN</Label>
      <Label x={202} y={147}>THE AIR&rdquo;</Label>
    </>
  );
}

// ── III · THE BIRD ────────────────────────────────────────────────────────
function BirdPlate() {
  const roadTop = 120;
  const roadBot = 146;
  const markA = 64;
  const markB = 256;
  // Orbit and the plane on it, flying clockwise.
  const o = { cx: 160, cy: 60, rx: 98, ry: 38 };
  const th = (-50 * Math.PI) / 180;
  const px = o.cx + o.rx * Math.cos(th);
  const py = o.cy + o.ry * Math.sin(th);
  const heading = (Math.atan2(o.ry * Math.cos(th), -o.rx * Math.sin(th)) * 180) / Math.PI + 90;
  const car = { x: 150, y: 140 };
  return (
    <>
      {/* Road: edges, centre dashes */}
      <line x1={0} y1={roadTop} x2={W} y2={roadTop} {...LINE} />
      <line x1={0} y1={roadBot} x2={W} y2={roadBot} {...LINE} />
      <line x1={0} y1={133} x2={W} y2={133} {...THIN} strokeDasharray="10 10" />
      {/* Painted marks across the shoulder */}
      {[markA, markB].map((x) => (
        <rect key={x} x={x - 2} y={roadBot - 4} width={4} height={14} fill="currentColor" stroke="none" />
      ))}
      <Label x={markA} y={112} anchor="middle">MARK</Label>
      <Label x={markB} y={112} anchor="middle">MARK</Label>
      {/* The car between the marks */}
      <rect x={car.x - 9} y={car.y - 4} width={18} height={9} rx={2.5} {...LINE} />
      {/* Orbit, plane, line of sight */}
      <ellipse cx={o.cx} cy={o.cy} rx={o.rx} ry={o.ry} {...THIN} strokeDasharray="2 5" />
      <line x1={px} y1={py} x2={car.x} y2={car.y} {...THIN} strokeDasharray="1 4" />
      <Plane x={px} y={py} heading={heading} />
      <Label x={px + 20} y={py - 8}>SMOKEY 3</Label>
      {/* Dimension line between the marks */}
      <line x1={markA} y1={164} x2={markB} y2={164} {...THIN} />
      <line x1={markA} y1={159} x2={markA} y2={169} {...THIN} />
      <line x1={markB} y1={159} x2={markB} y2={169} {...THIN} />
      <rect x={104} y={157} width={112} height={14} fill={SS_TOKENS.bg1} stroke="none" />
      <Label x={160} y={168} anchor="middle">0.5 mi · 30.0 s</Label>
      <Label x={160} y={180 - 1} anchor="middle" fill={SS_TOKENS.fg0}>= 60 mph</Label>
    </>
  );
}

// ── IV · THE SIGNAL ───────────────────────────────────────────────────────
function SignalPlate() {
  const plane = { x: 52, y: 62 };
  const ground = 150;
  const mast = { x: 160, top: 64, guy: 100 };
  const phone = { x: 236, y: 50, w: 50, h: 92 };
  return (
    <>
      <defs>
        <marker id="ss-story-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 1 1 L 7 4 L 1 7" fill="none" stroke="currentColor" strokeWidth={1.2} strokeLinecap="round" />
        </marker>
      </defs>
      {/* Plane broadcasting */}
      {[20, 32, 44].map((r, i) => (
        <circle key={r} cx={plane.x} cy={plane.y} r={r} {...THIN} strokeDasharray="1 4" opacity={0.6 - i * 0.15} />
      ))}
      <Plane x={plane.x} y={plane.y} heading={90} />
      {/* Ground, guyed mast, antenna with drooping radials */}
      <line x1={8} y1={ground} x2={W - 8} y2={ground} {...THIN} />
      <line x1={mast.x} y1={ground} x2={mast.x} y2={mast.top} {...LINE} />
      <line x1={mast.x} y1={mast.top + 14} x2={mast.x - 10} y2={mast.top + 24} {...LINE} />
      <line x1={mast.x} y1={mast.top + 14} x2={mast.x + 10} y2={mast.top + 24} {...LINE} />
      <circle cx={mast.x} cy={mast.top - 2} r={2} fill="currentColor" stroke="none" />
      <line x1={mast.x} y1={mast.guy} x2={mast.x - 26} y2={ground} {...THIN} />
      <line x1={mast.x} y1={mast.guy} x2={mast.x + 26} y2={ground} {...THIN} />
      <rect x={mast.x - 7} y={ground - 12} width={14} height={12} rx={2} {...LINE} fill={SS_TOKENS.bg1} />
      {/* Flow: plane to receiver to phone */}
      <path d={`M ${plane.x + 48} ${plane.y + 2} L ${mast.x - 10} ${mast.top + 2}`} {...THIN} strokeDasharray="3 4" markerEnd="url(#ss-story-arrow)" />
      <path d={`M ${mast.x + 10} ${mast.top + 4} L ${phone.x - 6} ${phone.y + 30}`} {...THIN} strokeDasharray="3 4" markerEnd="url(#ss-story-arrow)" />
      {/* Phone with the mark */}
      <rect x={phone.x} y={phone.y} width={phone.w} height={phone.h} rx={9} {...LINE} />
      <line x1={phone.x + 19} y1={phone.y + 7} x2={phone.x + 31} y2={phone.y + 7} {...THIN} />
      <svg
        x={phone.x + 9}
        y={phone.y + 20}
        width={32}
        height={32}
        viewBox="0 0 64 64"
        dangerouslySetInnerHTML={{ __html: markPaths(COLORS.A) }}
      />
      <line x1={phone.x + 12} y1={phone.y + 64} x2={phone.x + 38} y2={phone.y + 64} {...LINE} />
      <line x1={phone.x + 16} y1={phone.y + 72} x2={phone.x + 34} y2={phone.y + 72} {...THIN} />
      {/* Labels */}
      <Label x={plane.x} y={ground + 18} anchor="middle">1090 MHz</Label>
      <Label x={160} y={ground + 18} anchor="middle">RECEIVER</Label>
      <Label x={phone.x + phone.w / 2} y={ground + 18} anchor="middle">PHONE</Label>
    </>
  );
}

const PLATES: Record<StoryChapter["id"], { draw: () => React.ReactNode; alt: string }> = {
  hat: {
    draw: HatPlate,
    alt: "Line drawing of a campaign hat seen head-on, labelled pinched crown, band and flat brim.",
  },
  radio: {
    draw: RadioPlate,
    alt: "Line drawing of a CB hand mic with a coiled cord and radio waves, labelled CH 19, 27.185 MHz, bear in the air.",
  },
  bird: {
    draw: BirdPlate,
    alt: "Top-down drawing of a plane circling over a highway, a car between two painted marks on the shoulder, half a mile in 30 seconds equals 60 mph.",
  },
  signal: {
    draw: SignalPlate,
    alt: "Drawing of a plane broadcasting on 1090 MHz, a guyed receiver mast, and a phone showing the SmokySignal hat mark.",
  },
};

export function StoryPlate({ chapter }: { chapter: StoryChapter }) {
  const plate = PLATES[chapter.id];
  return (
    <figure
      data-testid={`story-plate-${chapter.id}`}
      style={{
        margin: 0,
        maxWidth: 440,
        width: "100%",
        background: SS_TOKENS.bg1,
        border: `.5px solid ${SS_TOKENS.hairline2}`,
        borderRadius: 14,
        padding: "14px 14px 10px",
        color: SS_TOKENS.fg1,
        boxSizing: "border-box",
      }}
    >
      <svg
        viewBox={`0 0 ${W} ${H + 4}`}
        width="100%"
        role="img"
        aria-label={plate.alt}
        style={{ display: "block", overflow: "visible" }}
      >
        {plate.draw()}
      </svg>
      <figcaption
        className="ss-mono"
        style={{
          marginTop: 10,
          paddingTop: 8,
          borderTop: `.5px solid ${SS_TOKENS.hairline}`,
          fontSize: 12,
          letterSpacing: ".14em",
          textTransform: "uppercase",
          color: SS_TOKENS.fg1,
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <span>Plate {chapter.numeral}</span>
        <span>{chapter.eyebrow}</span>
      </figcaption>
    </figure>
  );
}
