import { EXPORT_FORMATS, exportCameras, exportFilename, exportPath } from "@/lib/camera-export";
import type { CameraState } from "@/lib/cameras";
import Link from "next/link";
import { SS_TOKENS } from "@/lib/tokens";
import { TOWNS, townHref } from "@/lib/towns";
import { CAMERAS, CAMERA_FILES } from "@/lib/cameras-data";
import {
  CAMERAS_DESCRIPTION,
  CAMERAS_PATH,
  CAMERAS_TITLE,
  KINDS,
  KIND_COLOR,
  KIND_LABEL,
  cameraStateBox,
  camerasLede,
  countByKind,
  countByState,
  parseDirections,
  topValues,
  townCounts,
} from "@/lib/cameras";
import styles from "@/components/pattern-pages.module.css";
import { BackLink } from "@/components/BackLink";
import { JsonLd } from "@/components/JsonLd";
import { camerasDatasetJsonLd, simplePageJsonLd } from "@/lib/seo/jsonld";
import { pageMeta } from "@/lib/seo/site";

// /cameras: fixed cameras in Washington from OpenStreetMap (lib/cameras.ts).
// Static data, rendered at build time.

export const metadata = pageMeta({
  title: CAMERAS_TITLE,
  description: CAMERAS_DESCRIPTION,
  path: CAMERAS_PATH,
});

/** Cameras count for a town within this distance of its centre, nm (about 5 mi). */
const TOWN_CAMERA_NM = 4;

function isoDay(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "unknown";
}

export default function CamerasPage() {
  const cams = CAMERAS.cameras;
  const counts = countByKind(cams);
  const byState = countByState(cams);
  const brands = topValues(cams.filter((c) => c.kind === "alpr"), "brand", 6);
  const operators = topValues(cams, "operator", 12);
  const towns = townCounts(cams, TOWNS, TOWN_CAMERA_NM);
  const alprUntagged = cams.filter((c) => c.kind === "alpr" && !c.brand).length;
  const withDirection = cams.filter((c) => parseDirections(c.direction).length > 0).length;
  return (
    <main className="ss-page">
      <JsonLd
        data={[
          ...simplePageJsonLd({
            path: CAMERAS_PATH,
            name: CAMERAS_TITLE,
            description: CAMERAS_DESCRIPTION,
            crumb: "Cameras",
          }),
          camerasDatasetJsonLd({
            areas: byState.map((r) => ({ name: r.name, box: cameraStateBox(r.state) })),
            total: cams.length,
            alpr: counts.alpr,
            speed: counts.speed,
            redLight: counts.red_light,
            osmBase: CAMERAS.osm_base,
            fetched: CAMERAS.fetched,
          }),
        ]}
      />
      <BackLink />
      <span className="ss-eyebrow">SmokySignal · Cameras</span>

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h1 className={styles.h1}>Fixed cameras</h1>
        <p className={styles.lede}>
          {camerasLede(cams)} Turn on <strong>Cameras</strong> under LAYERS on the{" "}
          <Link href="/radar" style={{ color: SS_TOKENS.fg0, textDecoration: "underline" }}>
            radar
          </Link>{" "}
          to see each one.
        </p>
        <p className="ss-mono" data-testid="cameras-freshness" style={{ margin: 0, fontSize: 12, color: SS_TOKENS.fg1 }}>
          OSM copy {isoDay(CAMERAS.osm_base)} · pulled {isoDay(CAMERAS.fetched)}
        </p>
      </section>

      <section className={styles.card} data-testid="cameras-counts" style={{ padding: 16 }}>
        <dl style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "8px 16px", margin: 0 }}>
          {KINDS.map((k) => (
            <div key={k} style={{ display: "contents" }}>
              <dt style={{ fontSize: 14, color: SS_TOKENS.fg0 }}>
                <span aria-hidden style={{ color: KIND_COLOR[k] }}>● </span>
                {KIND_LABEL[k]}
              </dt>
              <dd className="ss-mono" data-kind={k} style={{ margin: 0, fontSize: 14, color: SS_TOKENS.fg0, textAlign: "right" }}>
                {counts[k].toLocaleString("en-US")}
              </dd>
            </div>
          ))}
        </dl>
        {byState.length > 1 ? (
          <ul data-testid="cameras-by-state" style={{ listStyle: "none", margin: "12px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {byState.map((r) => (
              <li key={r.state} data-state={r.state} className="ss-mono" style={{ fontSize: 12.5, display: "flex", flexDirection: "column", gap: 1, color: SS_TOKENS.fg1 }}>
                {/* State name over its counts, the same for every state: a
                    side-by-side row wrapped for Washington and not for
                    Oregon on a phone. Never break inside a count. */}
                <span style={{ whiteSpace: "nowrap", color: SS_TOKENS.fg2, fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase" }}>{r.name}</span>
                <span>
                  <span style={{ whiteSpace: "nowrap" }}>{r.counts.alpr.toLocaleString("en-US")} plate</span> ·{" "}
                  <span style={{ whiteSpace: "nowrap" }}>{r.counts.speed} speed</span> ·{" "}
                  <span style={{ whiteSpace: "nowrap" }}>{r.counts.red_light} red-light</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {towns.length > 0 ? (
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 className={`ss-eyebrow ${styles.sectionTitle}`} style={{ marginBottom: 0 }}>
            By town, within about 5 mi
          </h2>
          <ul className={styles.indexGrid} data-testid="cameras-towns">
            {towns.map((t) => (
              <li key={t.slug} className={styles.card} style={{ padding: "4px 16px" }}>
                <Link href={townHref(t)} className={styles.linkRow}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: SS_TOKENS.fg0, padding: "8px 0", whiteSpace: "nowrap", flexShrink: 0 }}>{t.name}</span>
                  <span className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg1, textAlign: "right", minWidth: 0 }}>
                    {KINDS.filter((k) => t.counts[k] > 0).map((k, i) => (
                      <span key={k}>
                        {i > 0 ? " · " : ""}
                        <span style={{ whiteSpace: "nowrap" }}>
                          {t.counts[k]} {k === "alpr" ? "plate" : k === "speed" ? "speed" : "red-light"}
                        </span>
                      </span>
                    ))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {brands.length > 0 || operators.length > 0 ? (
        <section style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          {brands.length > 0 ? (
            <div className={styles.card} style={{ padding: 16 }} data-testid="cameras-brands">
              <h2 className="ss-eyebrow" style={{ marginTop: 0 }}>Plate reader makers</h2>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                {brands.map((b) => (
                  <li key={b.name} className="ss-mono" style={{ fontSize: 12.5, display: "flex", justifyContent: "space-between", gap: 12 }}>
                    <span>{b.name}</span>
                    <span>{b.count}</span>
                  </li>
                ))}
                {alprUntagged > 0 ? (
                  <li className="ss-mono" style={{ fontSize: 12.5, display: "flex", justifyContent: "space-between", color: SS_TOKENS.fg2 }}>
                    <span>Maker not tagged</span>
                    <span>{alprUntagged}</span>
                  </li>
                ) : null}
              </ul>
            </div>
          ) : null}
          {operators.length > 0 ? (
            <div className={styles.card} style={{ padding: 16 }} data-testid="cameras-operators">
              <h2 className="ss-eyebrow" style={{ marginTop: 0 }}>Most tagged operators</h2>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                {operators.map((o) => (
                  <li key={o.name} className="ss-mono" style={{ fontSize: 12.5, display: "flex", justifyContent: "space-between", gap: 12 }}>
                    <span>{o.name}</span>
                    <span>{o.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className={styles.card} data-testid="cameras-downloads" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        <h2 className={`ss-eyebrow ${styles.sectionTitle}`} style={{ margin: 0 }}>
          For your Garmin or TomTom
        </h2>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: SS_TOKENS.fg1 }}>
          Speed and red-light cameras as a file, dated and attributed. GPX loads in most sat-navs and in Garmin BaseCamp or
          Explore; the CSV is for Garmin POI Loader. Plate readers are left out.
        </p>
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: 8 }}>
          {(Object.keys(CAMERA_FILES) as CameraState[]).flatMap((st) =>
            EXPORT_FORMATS.map((fmt) => (
              <li key={`${st}-${fmt}`}>
                <a
                  href={exportPath(st, fmt)}
                  download={exportFilename(st, CAMERA_FILES[st], fmt)}
                  data-testid={`cameras-download-${st.toLowerCase()}-${fmt}`}
                  className="ss-mono"
                  style={{ display: "inline-block", fontSize: 13, padding: "6px 10px", borderRadius: 8, border: `1px solid ${SS_TOKENS.hairline2}`, color: SS_TOKENS.fg0, textDecoration: "none" }}
                >
                  {st} · {fmt.toUpperCase()} · {exportCameras(CAMERA_FILES[st]).length.toLocaleString("en-US")}
                </a>
              </li>
            )),
          )}
        </ul>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h2 className={`ss-eyebrow ${styles.sectionTitle}`} style={{ marginBottom: 0 }}>
          Read this first
        </h2>
        <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6, fontSize: 14, lineHeight: 1.5, color: SS_TOKENS.fg1 }}>
          <li>Crowd-mapped. A road with no dot may still have a camera, and a dot may be gone.</li>
          <li data-testid="cameras-direction-note">
            {withDirection.toLocaleString("en-US")} of {cams.length.toLocaleString("en-US")} have the way they face mapped. Zoom in on the
            radar to see a short wedge for those; Ride mode says whether a speed camera is facing you.
          </li>
          <li>
            Plate readers photograph plates that pass and do not measure speed. Speed and red-light cameras in Washington are
            run by cities and counties under state law (RCW 46.63.170), with signs posted; in Oregon, under ORS 810.434
            (photo red light) and 810.438 (photo radar). Town counts cover Washington towns.
          </li>
          <li>
            Most plate readers here were added by{" "}
            <a href="https://deflock.me" target="_blank" rel="noopener noreferrer" style={{ color: SS_TOKENS.fg0, textDecoration: "underline" }}>
              DeFlock
            </a>{" "}
            contributors. Seen one that is missing or wrong? Add or fix it there or on OpenStreetMap; it shows here on the next
            refresh.
          </li>
        </ul>
        <p className="ss-mono" data-testid="cameras-attribution" style={{ margin: 0, fontSize: 12, color: SS_TOKENS.fg2 }}>
          Data ©{" "}
          <a href={CAMERAS.source.url} target="_blank" rel="noopener noreferrer" style={{ color: SS_TOKENS.fg2, textDecoration: "underline" }}>
            {CAMERAS.source.name}
          </a>
          , {CAMERAS.source.license}.
        </p>
      </section>
    </main>
  );
}
