// /agency/[slug] (B42): one page per agency. Fleet (active first), flights
// and hours by month, where it flies from its own tracks, and whether it
// times speed from the air, with a source. Fold: lib/agency-page.ts.

import Link from "next/link";
import { notFound } from "next/navigation";
import { unstable_cache } from "next/cache";
import type { Metadata } from "next";
import { SS_TOKENS } from "@/lib/tokens";
import { AGENCY, agencyCodeBySlug } from "@/lib/agencies";
import { agencyDescription, agencySlugs, agencySummary, agencyTitleName, type AgencySummary } from "@/lib/agency-page";
import { getRegistry, getRegistryCached } from "@/lib/registry";
import { getRollupIndex, getRollups } from "@/lib/rollup";
import { missionLabel, sourceLabel } from "@/lib/role-display";
import { formatTs } from "@/lib/time";
import { Tile } from "@/components/RoadParts";
import { DroneProgramCard } from "@/components/DronePrograms";
import { AgencyAnnouncedPatrols } from "@/components/AnnouncedPatrols";
import { getAnnouncedPatrols } from "@/lib/agency-watch/read";
import styles from "@/components/pattern-pages.module.css";
import { JsonLd } from "@/components/JsonLd";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { agencyPageJsonLd, breadcrumbJsonLd } from "@/lib/seo/jsonld";
import { pageMeta } from "@/lib/seo/site";
import { agencyMetaDescription, agencyTitle } from "@/lib/seo/meta-fit";
import type { FleetEntry } from "@/lib/types";

// Static per agency, rebuilt every 10 minutes; every KV read goes through
// the data cache.
export const revalidate = 600;

/** Every agency page is built at deploy time; unknown slugs 404. */
export function generateStaticParams(): { slug: string }[] {
  return agencySlugs().map(({ slug }) => ({ slug }));
}

/** Rollup days read. A year and a bit, like the logbook. */
const MAX_ROLLUP_DAYS = 400;

type Props = { params: { slug: string } };

async function readSummary(code: string): Promise<AgencySummary | null> {
  const [fleet, index] = await Promise.all([getRegistry(), getRollupIndex()]);
  const docs = await getRollups(index.slice(-MAX_ROLLUP_DAYS));
  return agencySummary({ code, fleet, docs, nowMs: Date.now() });
}

async function loadSummary(code: string): Promise<AgencySummary | null> {
  try {
    return await unstable_cache(() => readSummary(code), ["agency-v1", code], { revalidate: 600 })();
  } catch (e) {
    console.warn(`[agency] ${code} rollup read failed:`, e);
    const fleet: FleetEntry[] = await getRegistryCached().catch(() => []);
    return agencySummary({ code, fleet, docs: [], nowMs: Date.now() });
  }
}

export function generateMetadata({ params }: Props): Metadata {
  const code = agencyCodeBySlug(params.slug);
  if (!code) return { title: "Agency not found", robots: { index: false, follow: false } };
  const name = agencyTitleName(code);
  return pageMeta({
    title: agencyTitle(name),
    description: agencyMetaDescription(name),
    path: `/agency/${params.slug}`,
    // opengraph-image.tsx / twitter-image.tsx in this segment: the agency card.
    inheritImage: true,
  });
}

function hh(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

function monthShort(m: string): string {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return names[Number(m.slice(5, 7)) - 1] ?? m;
}

export default async function AgencyPage({ params }: Props) {
  const code = agencyCodeBySlug(params.slug);
  if (!code || !AGENCY[code]) notFound();
  const s = await loadSummary(code);
  if (!s || s.fleet.length === 0) notFound();
  const announced = await getAnnouncedPatrols();
  const maxHours = Math.max(1, ...s.months.map((m) => m.hours));
  const lastMonth = s.months[s.months.length - 1]!;

  return (
    <main className="ss-page" data-testid="agency-page" data-agency={s.slug}>
      <JsonLd
        data={[
          agencyPageJsonLd({
            slug: s.slug,
            name: s.name,
            area: s.area,
            fleet: s.fleet,
            speedSource: s.speed.source,
            description: agencyDescription(s),
          }),
          breadcrumbJsonLd([
            { name: "SmokySignal", path: "/" },
            { name: "The program", path: "/program" },
            { name: s.name, path: `/agency/${s.slug}` },
          ]),
        ]}
      />
      <Breadcrumbs items={[{ label: "The program", href: "/program" }, { label: s.name }]} />
      <span className="ss-eyebrow">SmokySignal · Agency</span>

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h1 className={styles.h1} data-testid="agency-title">
          {s.name}
        </h1>
        <p className={styles.lede} data-testid="agency-lede">
          {agencyDescription(s).slice(s.name.length + 2).replace(/^./, (c) => c.toUpperCase())}
        </p>
        {s.area ? <p style={{ margin: 0, fontSize: 13.5, color: SS_TOKENS.fg1, lineHeight: 1.5 }}>{s.area}</p> : null}
      </section>

      <div className={styles.cols}>
        <div className={styles.col}>
          <section aria-label="Totals" className={styles.tiles}>
            <Tile label="Aircraft" value={String(s.fleet.length)} sub={`${s.totals.active_30d} flew in 30 days`} />
            <Tile label="This month" value={String(lastMonth.flights)} sub={`flights · ${lastMonth.hours} h`} />
            <Tile label="On file" value={String(s.totals.flights)} sub={`flights · ${s.totals.hours} h`} />
          </section>

          <section className={styles.card} data-testid="agency-speed">
            <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>Aerial speed enforcement</h2>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: SS_TOKENS.fg0 }}>
              {s.speed.text}
              {s.speed.source ? (
                <>
                  {" "}
                  <a
                    href={s.speed.source}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ss-mono ss-source-link"
                    style={{ fontSize: 12, color: SS_TOKENS.fg2, textDecoration: "underline" }}
                  >
                    {sourceLabel(s.speed.source)}
                  </a>
                </>
              ) : null}
            </p>
          </section>

          <AgencyAnnouncedPatrols code={s.code} all={announced} className={styles.card} titleClass={styles.sectionTitle} />

          <DroneProgramCard code={s.code} className={styles.card} titleClass={styles.sectionTitle} />

          <section className={styles.card} data-testid="agency-fleet">
            <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>Fleet, most recently flown first</h2>
            <ul className={styles.list}>
              {s.fleet.map((a) => (
                <li key={a.tail} className={styles.row} style={{ display: "flex", flexDirection: "row", flexWrap: "nowrap", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <Link href={`/plane/${a.tail}`} className="ss-mono" style={{ color: SS_TOKENS.fg0, fontWeight: 700 }}>
                      {a.tail}
                    </Link>
                    {a.nickname ? <span style={{ color: SS_TOKENS.fg1 }}> {a.nickname}</span> : null}
                    <span style={{ display: "block", fontSize: 12, color: SS_TOKENS.fg2 }}>
                      {a.model} · {missionLabel(a.role)}
                    </span>
                  </span>
                  <span className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg1, textAlign: "right", whiteSpace: "nowrap" }}>
                    {a.last_flew_ts ? `last ${formatTs(a.last_flew_ts, "date")}` : "not seen yet"}
                    <span style={{ display: "block", color: SS_TOKENS.fg2 }}>{a.flights_30d} in 30 d</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className={styles.col} aria-label={`${s.name} activity`}>
          <section className={styles.card} data-testid="agency-months">
            <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>Flights by month</h2>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 72 }} aria-hidden="true">
              {s.months.map((m) => (
                <div
                  key={m.month}
                  title={`${m.month}: ${m.flights} flights, ${m.hours} h`}
                  style={{
                    flex: 1,
                    height: `${Math.max(2, (m.hours / maxHours) * 100)}%`,
                    background: m.flights > 0 ? SS_TOKENS.fg1 : SS_TOKENS.hairline,
                    borderRadius: 2,
                  }}
                />
              ))}
            </div>
            <div className="ss-mono" style={{ display: "flex", gap: 4, fontSize: 10, color: SS_TOKENS.fg2, marginTop: 4 }}>
              {s.months.map((m) => (
                <span key={m.month} style={{ flex: 1, textAlign: "center" }}>
                  {monthShort(m.month)}
                </span>
              ))}
            </div>
            <ul className={styles.list} style={{ marginTop: 8 }}>
              {s.months
                .filter((m) => m.flights > 0)
                .slice(-4)
                .reverse()
                .map((m) => (
                  <li key={m.month} className={`ss-mono ${styles.row}`} style={{ fontSize: 12.5 }}>
                    {m.month}: {m.flights} flights, {m.hours} h
                  </li>
                ))}
            </ul>
          </section>

          <section className={styles.card} data-testid="agency-where">
            <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>Where it flies</h2>
            {s.fields.length === 0 && s.roads.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: SS_TOKENS.fg1 }}>
                Nothing in the tracks yet. Flights land here the day after they fly.
              </p>
            ) : (
              <>
                {s.fields.length > 0 ? (
                  <p style={{ margin: "0 0 6px", fontSize: 13, color: SS_TOKENS.fg1, lineHeight: 1.5 }}>
                    Takes off from{" "}
                    {s.fields.map((f, i) => (
                      <span key={f.id}>
                        {i > 0 ? (i === s.fields.length - 1 ? " and " : ", ") : ""}
                        <span className="ss-mono">{f.id}</span> {f.name} ({f.count})
                      </span>
                    ))}
                    .
                  </p>
                ) : null}
                {s.roads.length > 0 ? (
                  <ul className={styles.list}>
                    {s.roads.map((r) => (
                      <li key={r.road} className={`ss-mono ${styles.row}`} style={{ fontSize: 12.5 }}>
                        {r.road}
                        {r.place ? ` near ${r.place}` : ""} · {Math.round(r.s / 60)} min on station
                      </li>
                    ))}
                  </ul>
                ) : null}
                {s.peak_hours ? (
                  <p style={{ margin: "6px 0 0", fontSize: 12.5, color: SS_TOKENS.fg2 }}>
                    Busiest hours {hh(s.peak_hours.start)} to {hh(s.peak_hours.end)} PT.
                  </p>
                ) : null}
              </>
            )}
          </section>

          <section className={styles.card}>
            <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>How this is counted</h2>
            <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: SS_TOKENS.fg1 }}>
              From the permanent daily log of public ADS-B tracks, for the tails on our list only. A flight is
              takeoff to landing; roads are where it worked a pattern. Times Pacific. Each aircraft page has
              its own dossier and logbook.
            </p>
          </section>
        </aside>
      </div>
    </main>
  );
}
