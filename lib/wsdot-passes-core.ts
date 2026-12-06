// WSDOT mountain pass conditions (B65 slice 2), pure half. Parses the
// Traveler API GetMountainPassConditionsAsJson rows and folds them into
// one plain line per pass. lib/wsdot.ts does the IO.

export type RawRestriction = { RestrictionText?: string | null; TravelDirection?: string | null } | null;

export type RawPass = {
  DateUpdated?: string;
  ElevationInFeet?: number;
  Latitude?: number;
  Longitude?: number;
  MountainPassId?: number;
  MountainPassName?: string;
  RestrictionOne?: RawRestriction;
  RestrictionTwo?: RawRestriction;
  RoadCondition?: string | null;
  TemperatureInFahrenheit?: number | null;
  TravelAdvisoryActive?: boolean;
  WeatherCondition?: string | null;
};

export type PassStatus = "open" | "restricted" | "closed";

export type Pass = {
  id: number;
  name: string;
  /** Short road label, e.g. "I-90". Null for passes we do not map. */
  road: string | null;
  elevationFt: number | null;
  status: PassStatus;
  /** "Eastbound: Traction tires advised" etc., closed or restricted only. */
  restrictions: string[];
  road_condition: string | null;
  weather: string | null;
  tempF: number | null;
  updatedMs: number | null;
};

/** The crossings riders ask about, in the order the strip lists them. */
export const PASS_ROADS: ReadonlyArray<{ match: RegExp; road: string; corridor: string | null }> = [
  { match: /snoqualmie/i, road: "I-90", corridor: "i-90" },
  { match: /stevens/i, road: "US 2", corridor: null },
  { match: /white pass/i, road: "US 12", corridor: null },
  { match: /chinook/i, road: "SR 410", corridor: null },
  { match: /cayuse/i, road: "SR 123", corridor: null },
  { match: /blewett/i, road: "US 97", corridor: null },
  { match: /north cascades|washington pass|rainy/i, road: "SR 20", corridor: null },
];

/** "/Date(1765000000000-0800)/" -> unix ms. */
export function parseMsDate(s: string | undefined | null): number | null {
  if (!s) return null;
  const m = /\/Date\((-?\d+)/.exec(s);
  return m ? Number(m[1]) : null;
}

function clean(s: string | null | undefined): string | null {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  if (!t || /^no restrictions?\.?$/i.test(t) || /^n\/a$/i.test(t)) return null;
  return t;
}

function titleDir(d: string | null | undefined): string {
  const t = (d ?? "").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : "";
}

export function parsePass(r: RawPass): Pass | null {
  if (typeof r.MountainPassId !== "number" || !r.MountainPassName) return null;
  const restrictions: string[] = [];
  for (const x of [r.RestrictionOne, r.RestrictionTwo]) {
    const text = clean(x?.RestrictionText);
    if (!text) continue;
    const dir = titleDir(x?.TravelDirection);
    restrictions.push(dir ? `${dir}: ${text}` : text);
  }
  const all = `${restrictions.join(" ")} ${r.RoadCondition ?? ""}`;
  const status: PassStatus = /\bclosed\b/i.test(all) && !/\bnot closed\b/i.test(all)
    ? "closed"
    : restrictions.length > 0
      ? "restricted"
      : "open";
  const mapped = PASS_ROADS.find((p) => p.match.test(r.MountainPassName!));
  return {
    id: r.MountainPassId,
    name: r.MountainPassName.trim(),
    road: mapped?.road ?? null,
    elevationFt: typeof r.ElevationInFeet === "number" ? r.ElevationInFeet : null,
    status,
    restrictions,
    road_condition: clean(r.RoadCondition),
    weather: clean(r.WeatherCondition),
    tempF: typeof r.TemperatureInFahrenheit === "number" ? r.TemperatureInFahrenheit : null,
    updatedMs: parseMsDate(r.DateUpdated),
  };
}

/** Mapped passes only, in PASS_ROADS order. */
export function riderPasses(rows: ReadonlyArray<RawPass>): Pass[] {
  const parsed = rows.map(parsePass).filter((p): p is Pass => p !== null && p.road !== null);
  const rank = (p: Pass) => PASS_ROADS.findIndex((x) => x.match.test(p.name));
  return parsed.sort((a, b) => rank(a) - rank(b));
}

/** "Snoqualmie Pass I-90: open" / "...: restricted. Eastbound: Traction tires advised" */
export function passLine(p: Pass): string {
  const roadInName = p.road && p.name.replace(/\s+/g, "").toUpperCase().includes(p.road.replace(/\s+/g, "").toUpperCase());
  const head = `${p.name}${p.road && !roadInName ? ` ${p.road}` : ""}: ${p.status}`;
  return p.restrictions.length ? `${head}. ${p.restrictions.join("; ")}` : head;
}
