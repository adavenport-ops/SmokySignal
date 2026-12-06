// Weather line for the home page (B03). Pure: parses raw METAR text and
// picks the one station worth a line. No fetch, no clock reads, so
// lib/weather-core.test.ts can pin it. The IO half is lib/weather.ts.
//
// History framing only: the line says what the sky is doing at the
// airfields now, so a low, gusty morning explains a quiet sky. It never
// says whether the bird will fly.

/** Fields the line uses, read from one raw METAR or SPECI. */
export type Metar = {
  station: string;
  /** Observation time, unix ms. */
  obsMs: number;
  /**
   * Lowest broken, overcast or obscured layer, ft above ground; null when
   * none. 0 when the station reports the layer without a height (VV///).
   */
  ceilingFt: number | null;
  /** Cover code of that layer: BKN, OVC or VV. */
  ceilingCover: "BKN" | "OVC" | "VV" | null;
  /** Lowest FEW or SCT layer when there is no ceiling, e.g. "2,500 SCT". */
  lowestLayer: string | null;
  /** Visibility, statute miles; null when not reported. */
  visSm: number | null;
  /** Visibility as printed ("1/2", "10"). */
  visText: string | null;
  /** Present weather worth naming (FG, BR, -RA, +SN, TS ...), in report order. */
  wx: string[];
  /** Wind speed, kt; 0 is calm. Null when not reported. */
  windKt: number | null;
  /** Gust, kt; null when none. */
  gustKt: number | null;
};

/** Puget Sound fields, in tie-break order: Olympia (WSP base), Boeing Field, Tacoma Narrows, Paine. */
export const WEATHER_STATIONS = ["KOLM", "KBFI", "KTIW", "KPAE"] as const;

/** Reports older than this are not shown. */
export const WEATHER_MAX_AGE_MS = 2 * 60 * 60 * 1000;

const WX_RE = /^[-+]?(VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|SQ|FC|SS|DS)+$|^[-+]?(TS|SH)$/;

/**
 * Parse one raw METAR/SPECI line. `refMs` anchors the DDHHMMZ group to a
 * month (the report carries only day and time). Returns null when the
 * line has no station or time group.
 */
export function parseMetar(raw: string, refMs: number): Metar | null {
  const tokens = raw.trim().split(/\s+/);
  let i = 0;
  if (tokens[i] === "METAR" || tokens[i] === "SPECI") i++;
  const station = tokens[i++];
  if (!station || !/^[A-Z][A-Z0-9]{3}$/.test(station)) return null;
  const time = /^(\d{2})(\d{2})(\d{2})Z$/.exec(tokens[i++] ?? "");
  if (!time) return null;
  const obsMs = obsTimeMs(Number(time[1]), Number(time[2]), Number(time[3]), refMs);

  const out: Metar = {
    station,
    obsMs,
    ceilingFt: null,
    ceilingCover: null,
    lowestLayer: null,
    visSm: null,
    visText: null,
    wx: [],
    windKt: null,
    gustKt: null,
  };

  for (; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t === "RMK") break;
    if (t === "AUTO" || t === "COR") continue;

    const wind = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT$/.exec(t);
    if (wind) {
      out.windKt = Number(wind[2]);
      out.gustKt = wind[3] ? Number(wind[3]) : null;
      continue;
    }

    // "1 1/2SM" arrives as two tokens.
    if (/^\d$/.test(t) && /^\d\/\dSM$/.test(tokens[i + 1] ?? "")) {
      const frac = tokens[i + 1]!.slice(0, -2);
      out.visSm = Number(t) + fraction(frac);
      out.visText = `${t} ${frac}`;
      i++;
      continue;
    }
    const vis = /^([MP])?(\d+\/\d+|\d+)SM$/.exec(t);
    if (vis) {
      out.visSm = vis[2]!.includes("/") ? fraction(vis[2]!) : Number(vis[2]);
      out.visText = `${vis[1] === "M" ? "<" : ""}${vis[2]}`;
      continue;
    }

    const cloud = /^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/{3})/.exec(t);
    if (cloud) {
      const cover = cloud[1]!;
      // "///": the station saw the layer but not its height. Count it as
      // on the ground for a ceiling; skip it as a scattered layer.
      const unknown = cloud[2] === "///";
      const ft = unknown ? 0 : Number(cloud[2]) * 100;
      if (unknown && (cover === "FEW" || cover === "SCT")) continue;
      if ((cover === "BKN" || cover === "OVC" || cover === "VV") && (out.ceilingFt === null || ft < out.ceilingFt)) {
        out.ceilingFt = ft;
        out.ceilingCover = cover;
      }
      if ((cover === "FEW" || cover === "SCT") && out.lowestLayer === null) {
        out.lowestLayer = `${ft.toLocaleString("en-US")} ${cover}`;
      }
      continue;
    }

    if (WX_RE.test(t)) out.wx.push(t);
  }
  return out;
}

function fraction(s: string): number {
  const [n, d] = s.split("/").map(Number) as [number, number];
  return d ? n / d : NaN;
}

/** Day/hour/minute of a DDHHMMZ group, placed in the month of `refMs` (or the one before when the day is ahead). */
function obsTimeMs(day: number, hour: number, minute: number, refMs: number): number {
  const ref = new Date(refMs);
  let t = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), day, hour, minute);
  if (t - refMs > 86_400_000) t = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() - 1, day, hour, minute);
  return t;
}

/**
 * The station worth the line: the lowest ceiling (up to 5,000 ft), then the
 * lowest visibility, then the strongest wind or gust, then WEATHER_STATIONS
 * order. Only each station's newest report counts; reports older than
 * WEATHER_MAX_AGE_MS are skipped. Null when none is left.
 */
export function pickStation(reports: ReadonlyArray<Metar>, nowMs: number): Metar | null {
  const order = (s: string) => {
    const i = (WEATHER_STATIONS as readonly string[]).indexOf(s);
    return i < 0 ? WEATHER_STATIONS.length : i;
  };
  // Newest report per station only.
  const newest = new Map<string, Metar>();
  for (const m of reports) {
    if (nowMs - m.obsMs > WEATHER_MAX_AGE_MS || m.obsMs - nowMs >= 15 * 60_000) continue;
    const seen = newest.get(m.station);
    if (!seen || m.obsMs > seen.obsMs) newest.set(m.station, m);
  }
  const fresh = [...newest.values()];
  // A high deck is no reason for a quiet sky: rank ceilings above 5,000 ft as none.
  const rankCeiling = (m: Metar) => (m.ceilingFt !== null && m.ceilingFt <= 5_000 ? m.ceilingFt : Infinity);
  fresh.sort(
    (a, b) =>
      rankCeiling(a) - rankCeiling(b) ||
      (a.visSm ?? Infinity) - (b.visSm ?? Infinity) ||
      Math.max(b.windKt ?? 0, b.gustKt ?? 0) - Math.max(a.windKt ?? 0, a.gustKt ?? 0) ||
      order(a.station) - order(b.station),
  );
  return fresh[0] ?? null;
}

/**
 * One mono line: `KBFI 1,200 OVC · 3SM BR · WIND 18G26`. Visibility shows
 * only under 6 miles. With no ceiling the lowest scattered layer shows,
 * or CLR when the report has none.
 */
export function weatherLine(m: Metar): string {
  const parts: string[] = [];
  parts.push(
    m.ceilingFt === 0 && m.ceilingCover
      ? `${m.station} ${m.ceilingCover} ///`
      : m.ceilingFt !== null
      ? `${m.station} ${m.ceilingFt.toLocaleString("en-US")} ${m.ceilingCover}`
      : `${m.station} ${m.lowestLayer ?? "CLR"}`,
  );
  if (m.visSm !== null && m.visSm < 6) {
    parts.push([`${m.visText}SM`, ...m.wx].join(" "));
  } else if (m.wx.length > 0) {
    parts.push(m.wx.join(" "));
  }
  if (m.windKt !== null) {
    parts.push(
      m.windKt === 0 && m.gustKt === null
        ? "WIND CALM"
        : `WIND ${m.windKt}${m.gustKt !== null ? `G${m.gustKt}` : ""}`,
    );
  }
  return parts.join(" · ");
}
