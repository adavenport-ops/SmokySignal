// /state/[st] (B37): does this state time speed from the air, with
// sources, and the aircraft we track there. WA, OR and ID only.
// Content: lib/state-page.ts.

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SS_TOKENS } from "@/lib/tokens";
import { getRegistryCached } from "@/lib/registry";
import { missionLabel } from "@/lib/role-display";
import { normalizeMission } from "@/lib/mission";
import {
  STATE_SLUGS,
  stateAgencies,
  stateFleet,
  stateMetaDescription,
  statePage,
  stateQuestion,
  stateTitle,
} from "@/lib/state-page";
import styles from "@/components/pattern-pages.module.css";
import { JsonLd } from "@/components/JsonLd";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { faqPageJsonLd, simplePageJsonLd } from "@/lib/seo/jsonld";
import { pageMeta } from "@/lib/seo/site";
import type { FleetEntry } from "@/lib/types";

// Static per state, rebuilt every 10 minutes; the registry read is cached.
export const revalidate = 600;
export const dynamicParams = false;

export function generateStaticParams(): { st: string }[] {
  return STATE_SLUGS.map((st) => ({ st }));
}

type Props = { params: { st: string } };

export function generateMetadata({ params }: Props): Metadata {
  const page = statePage(params.st);
  if (!page) return { title: "State not found", robots: { index: false, follow: false } };
  return pageMeta({
    title: stateTitle(page),
    description: stateMetaDescription(page),
    path: `/state/${page.slug}`,
  });
}

export default async function StatePageView({ params }: Props) {
  const page = statePage(params.st);
  if (!page) notFound();
  const registry: FleetEntry[] = await getRegistryCached().catch(() => []);
  const fleet = stateFleet(page, registry);
  const agencies = stateAgencies(page);
  const path = `/state/${page.slug}`;

  return (
    <main className="ss-page" data-testid="state-page" data-state={page.slug}>
      <JsonLd
        data={[
          ...simplePageJsonLd({
            path,
            name: stateTitle(page),
            description: page.answer,
            crumb: page.name,
            parents: [{ name: "The program", path: "/program" }],
          }),
          faqPageJsonLd([{ question: stateQuestion(page), answer: page.answer }], path),
        ]}
      />
      <Breadcrumbs items={[{ label: "The program", href: "/program" }, { label: page.name }]} />
      <span className="ss-eyebrow">SmokySignal · {page.name}</span>

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h1 className={styles.h1} data-testid="state-title">
          {stateTitle(page)}
        </h1>
        <p className={styles.lede} data-testid="state-answer" data-status={page.status}>
          {page.answer}
        </p>
      </section>

      <div className={styles.cols}>
        <div className={styles.col}>
          <section className={styles.card} data-testid="state-detail">
            <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>{stateQuestion(page)}</h2>
            {page.detail.map((d) => (
              <p key={d.slice(0, 24)} style={{ margin: "0 0 8px", fontSize: 14, lineHeight: 1.5, color: SS_TOKENS.fg0 }}>
                {d}
              </p>
            ))}
            <p className="ss-mono" style={{ margin: 0, fontSize: 12, color: SS_TOKENS.fg1 }} data-testid="state-sources">
              Sources:{" "}
              {page.sources.map((s, i) => (
                <span key={s.url}>
                  {i > 0 ? " · " : ""}
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ss-source-link"
                    style={{ color: SS_TOKENS.fg1, textDecoration: "underline" }}
                  >
                    {s.label}
                  </a>
                </span>
              ))}
            </p>
          </section>

          <section className={styles.card} data-testid="state-fleet">
            <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>
              {page.code === "WA" ? "Patrol and sheriff aircraft we track" : "Aircraft we track"} ({fleet.length})
            </h2>
            {fleet.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: SS_TOKENS.fg1 }}>None on our list yet.</p>
            ) : (
              <ul className={styles.list}>
                {fleet.map((a) => (
                  <li key={a.tail} className={styles.row}>
                    <Link href={`/plane/${a.tail}`} className="ss-mono" style={{ color: SS_TOKENS.fg0, fontWeight: 700 }}>
                      {a.tail}
                    </Link>
                    {a.nickname ? <span style={{ color: SS_TOKENS.fg1 }}> {a.nickname}</span> : null}
                    <span style={{ display: "block", fontSize: 12, color: SS_TOKENS.fg1 }}>
                      {a.operator} · {a.model} · {missionLabel(normalizeMission(a.role))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className={styles.col} aria-label={`${page.name} coverage`}>
          <section className={styles.card} data-testid="state-coverage">
            <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>What SmokySignal covers here</h2>
            <p style={{ margin: "0 0 8px", fontSize: 13.5, lineHeight: 1.5, color: SS_TOKENS.fg0 }}>{page.coverage}</p>
            <p style={{ margin: 0, fontSize: 13.5 }}>
              <Link href={page.code === "WA" ? "/" : "/radar"} data-testid="state-live-link" style={{ color: SS_TOKENS.fg0, textDecoration: "underline" }}>
                {page.code === "WA" ? "Who's up right now" : "Open the live map"}
              </Link>
            </p>
          </section>

          {agencies.length > 0 ? (
            <section className={styles.card} data-testid="state-agencies">
              <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>Agencies</h2>
              <ul className={styles.list}>
                {agencies.map((a) => (
                  <li key={a.code} className={styles.row} style={{ fontSize: 13.5 }}>
                    <Link href={`/agency/${a.slug}`} style={{ color: SS_TOKENS.fg0 }}>
                      {a.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className={styles.card}>
            <h2 className={`ss-eyebrow ${styles.sectionTitle}`}>Other states</h2>
            <ul className={styles.list}>
              {STATE_SLUGS.filter((s) => s !== page.slug).map((s) => (
                <li key={s} className={styles.row} style={{ fontSize: 13.5 }}>
                  <Link href={`/state/${s}`} style={{ color: SS_TOKENS.fg0 }}>
                    {stateTitle(statePage(s)!)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
