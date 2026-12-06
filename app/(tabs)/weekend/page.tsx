import Link from "next/link";
import { unstable_cache } from "next/cache";
import { JsonLd } from "@/components/JsonLd";
import { BackLink } from "@/components/BackLink";
import { Related } from "@/components/Related";
import { PassWeather } from "@/components/PassWeather";
import { AnnouncedPatrols } from "@/components/AnnouncedPatrols";
import { getAnnouncedPatrols } from "@/lib/agency-watch/read";
import { simplePageJsonLd } from "@/lib/seo/jsonld";
import { pageMeta } from "@/lib/seo/site";
import { SS_TOKENS, TYPE } from "@/lib/tokens";
import { getRegistryCached } from "@/lib/registry";
import { resolveAllowedTails } from "@/lib/mission";
import { getRollupIndex, getRollups } from "@/lib/rollup";
import {
  WEEKEND_LOOKBACK,
  hourSpan,
  summarizeWeekend,
  utcDaysForWeekend,
  weekendHeadline,
  type WeekendDayOutlook,
  type WeekendOutlook,
} from "@/lib/weekend-outlook";

// Static, rebuilt every 10 minutes; every KV read goes through the data cache.
export const revalidate = 600;

const TITLE = "Weekend outlook: how the last eight Saturdays and Sundays went";
const DESCRIPTION =
  "How often the Washington State Patrol plane flew on recent weekends, the busiest hours and the roads it worked, from the flight log.";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: "/weekend" });

const CACHE_SECONDS = 600;

const loadOutlook = unstable_cache(
  async (tails: string[] | null, hourKey: number): Promise<WeekendOutlook> => {
    const nowMs = hourKey * 3_600_000;
    const index = await getRollupIndex();
    const have = new Set(index);
    const docs = await getRollups(utcDaysForWeekend(nowMs).filter((d) => have.has(d)));
    return summarizeWeekend(docs, index, nowMs, tails ? new Set(tails) : null);
  },
  // v2: WeekendDayOutlook gained isTomorrow. The data cache survives
  // deploys, so a changed shape needs a new key.
  ["weekend-outlook-v2"],
  { revalidate: CACHE_SECONDS },
);

const DATE_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
function shortDate(iso: string): string {
  return DATE_FMT.format(new Date(`${iso}T12:00:00Z`));
}
const DAY_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
/** "Dec 6": the card already names the weekday. */
function monthDay(iso: string): string {
  return DAY_FMT.format(new Date(`${iso}T12:00:00Z`));
}

function fmtMin(m: number): string {
  const r = Math.round(m);
  if (r < 60) return `${r} min`;
  const h = Math.floor(r / 60);
  const mm = r % 60;
  return mm ? `${h} h ${mm} min` : `${h} h`;
}

export default async function WeekendPage() {
  let outlook: WeekendOutlook | null = null;
  const announced = await getAnnouncedPatrols();
  try {
    const fleet = await getRegistryCached();
    const allowed = resolveAllowedTails(fleet, { roles: ["police"] });
    outlook = await loadOutlook(allowed ? [...allowed].sort() : null, Math.floor(Date.now() / 3_600_000));
  } catch (e) {
    console.warn("[weekend] outlook load failed:", e);
  }

  return (
    <main className="ss-page">
      <JsonLd data={simplePageJsonLd({ path: "/weekend", name: TITLE, description: DESCRIPTION, crumb: "Weekend outlook" })} />
      <BackLink section="history" />
      <header style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="ss-eyebrow">SmokySignal · Weekend outlook</span>
        <h1 style={h1Style} data-testid="weekend-title">
          Weekend outlook
        </h1>
        <p style={leadStyle} data-testid="weekend-lede">
          {outlook
            ? `${weekendHeadline(outlook.sat)} ${weekendHeadline(outlook.sun)}`
            : "The flight log is not reachable right now."}{" "}
          Smokey-class aircraft only, Pacific time. History, not a promise: the bird flies when it is scheduled, and we
          only see what receivers hear.
        </p>
      </header>

      {outlook ? (
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          <DayCard d={outlook.sat} />
          <DayCard d={outlook.sun} />
        </div>
      ) : null}

      <AnnouncedPatrols variant="page" all={announced} />

      <PassWeather />

      <p style={{ ...leadStyle, fontSize: 12 }}>
        Counts the last {WEEKEND_LOOKBACK} of each day that we have data for; a day the feeds missed is left out, not
        counted as quiet. Roads come from orbit time over the corridors we track.
      </p>

      <Related
        links={[
          { href: "/forecast", label: "Forecast", blurb: "Hour-by-weekday odds for the whole week", icon: "forecast" },
          { href: "/road", label: "Road history", blurb: "Passes over the roads you ride", icon: "road" },
          { href: "/settings/alerts", label: "Alerts", blurb: "A push the moment it goes up", icon: "bell" },
        ]}
      />
    </main>
  );
}

function DayCard({ d }: { d: WeekendDayOutlook }) {
  const name = d.kind === "sat" ? "Saturday" : "Sunday";
  return (
    <section
      data-testid={`weekend-${d.kind}`}
      data-flew={d.flewDays}
      data-days={d.past.length}
      style={{
        background: SS_TOKENS.bg1,
        border: `1px solid ${SS_TOKENS.hairline}`,
        borderRadius: 12,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <span className="ss-eyebrow">
        {name} · {d.isToday ? "today" : d.isTomorrow ? `tomorrow, ${monthDay(d.nextDate)}` : monthDay(d.nextDate)}
      </span>
      <p className="ss-mono" style={{ margin: 0, fontSize: 22, fontWeight: 700, color: SS_TOKENS.fg0, letterSpacing: "-.02em" }}>
        {d.past.length ? `${d.flewDays} of ${d.past.length}` : "No data"}
      </p>
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: SS_TOKENS.fg1 }}>
        {weekendHeadline(d)}
        {d.past.length ? ` Average ${fmtMin(d.avgMin)} airborne per ${name}.` : ""}
      </p>

      {d.past.length ? (
        <ol aria-label={`Last ${name}s`} style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", gap: 4, flexWrap: "wrap" }}>
          {d.past.map((p) => (
            <li
              key={p.date}
              title={`${shortDate(p.date)}: ${p.flew ? `${fmtMin(p.airborneMin)} airborne` : "quiet"}`}
              className="ss-mono"
              data-flew={p.flew ? "1" : "0"}
              style={{
                fontSize: 11,
                padding: "3px 6px",
                borderRadius: 6,
                border: `1px solid ${p.flew ? SS_TOKENS.alert : SS_TOKENS.hairline}`,
                color: p.flew ? SS_TOKENS.fg0 : SS_TOKENS.fg1,
              }}
            >
              {p.date.slice(5)} {p.flew ? fmtMin(p.airborneMin) : "quiet"}
            </li>
          ))}
        </ol>
      ) : null}

      {d.topHours.length ? (
        <div data-testid={`weekend-${d.kind}-hours`}>
          <span className="ss-eyebrow">Busiest hours</span>
          <ul style={listStyle}>
            {d.topHours.map((h) => (
              <li key={h.hour} className="ss-mono">
                {hourSpan(h.hour)} · {fmtMin(h.minutes)} total
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {d.topRoads.length ? (
        <div data-testid={`weekend-${d.kind}-roads`}>
          <span className="ss-eyebrow">Roads worked</span>
          <ul style={listStyle}>
            {d.topRoads.map((r) => (
              <li key={r.label}>
                {r.label} <span className="ss-mono">· {fmtMin(r.minutes)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Link href="/forecast" style={{ fontSize: 13, color: SS_TOKENS.fg1 }}>
        Hour by hour on the forecast ›
      </Link>
    </section>
  );
}

const h1Style: React.CSSProperties = {
  fontSize: TYPE.title,
  fontWeight: 800,
  letterSpacing: "-.03em",
  lineHeight: 1.1,
  color: SS_TOKENS.fg0,
  margin: 0,
};

const leadStyle: React.CSSProperties = { fontSize: 13, color: SS_TOKENS.fg1, lineHeight: 1.5, margin: 0 };

const listStyle: React.CSSProperties = {
  margin: "4px 0 0",
  padding: 0,
  listStyle: "none",
  display: "flex",
  flexDirection: "column",
  gap: 2,
  fontSize: 13,
  color: SS_TOKENS.fg0,
};
