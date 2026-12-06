// Agency share card: 1200x630 PNG for /agency/[slug] (app/(tabs)/agency/
// [slug]/opengraph-image.tsx). The agency name, how many aircraft we
// track for it and what kind. Registry only, no flight counts, so the
// card never goes stale between unfurls and needs no KV read.
//
// Neutral colours, like the road and town cards: orange means "Smokey is
// up", and an agency card is reference, not status.

import { ImageResponse } from "next/og";
import { agencyCodeBySlug } from "@/lib/agencies";
import { agencyTitleName, fleetKinds, modelList } from "@/lib/agency-page";
import { getRegistry } from "@/lib/registry";
import { SS_TOKENS } from "@/lib/tokens";
import type { FleetEntry } from "@/lib/types";
import { loadGoogleFont } from "./status-card";

export const AGENCY_CARD_SIZE = { width: 1200, height: 630 };
export const AGENCY_CARD_ALT =
  "SmokySignal agency card: the agency's name and the aircraft SmokySignal tracks for it.";
const CACHE_SECONDS = 3600;

type OgFont = { name: string; data: ArrayBuffer; weight: 600 | 800; style: "normal" };

export async function renderAgencyCard(slug: string): Promise<Response> {
  const code = agencyCodeBySlug(slug);
  const name = code ? agencyTitleName(code) : "Agency";
  let fleet: FleetEntry[] = [];
  if (code) {
    try {
      fleet = (await getRegistry()).filter((f) => f.operator === code);
    } catch (e) {
      console.warn("[og/agency] registry read failed:", e);
    }
  }
  const models = fleet.map((f) => f.model).filter(Boolean);
  const brand = "SMOKYSIGNAL";
  const line2 = `${fleet.length} aircraft`;
  const kinds = fleetKinds(models);
  const detail = kinds ? `${kinds} · ${modelList(models, 2)}` : "Fleet, flights and sources";
  const url = `smokysignal.app/agency/${code ? slug : ""}`;

  const [inter, mono] = await Promise.all([
    loadGoogleFont("Inter", 800, `${name}${brand}`),
    loadGoogleFont("JetBrains Mono", 600, `${line2}${detail}${url}`),
  ]);
  const fonts: OgFont[] = [];
  if (inter) fonts.push({ name: "Inter", data: inter, weight: 800, style: "normal" });
  if (mono) fonts.push({ name: "JetBrains Mono", data: mono, weight: 600, style: "normal" });
  const sansStyle = inter ? { fontFamily: "Inter" } : {};
  const monoStyle = mono ? { fontFamily: "JetBrains Mono" } : {};
  const big = name.length > 40 ? 52 : name.length > 24 ? 62 : 72;

  const image = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: SS_TOKENS.bg0,
          color: SS_TOKENS.fg0,
          padding: 72,
          borderLeft: `16px solid ${SS_TOKENS.fg2}`,
        }}
      >
        <span style={{ ...sansStyle, fontSize: 26, fontWeight: 800, letterSpacing: 3, color: SS_TOKENS.fg1 }}>
          {brand}
        </span>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <span style={{ ...sansStyle, fontSize: big, fontWeight: 800, letterSpacing: -2, lineHeight: 1.05 }}>{name}</span>
          <span style={{ ...monoStyle, fontSize: 110, fontWeight: 600, lineHeight: 1 }}>{line2}</span>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            borderTop: `1px solid ${SS_TOKENS.hairline2}`,
            paddingTop: 28,
            gap: 24,
          }}
        >
          <span style={{ ...monoStyle, fontSize: 24, fontWeight: 600, color: SS_TOKENS.fg0 }}>{detail}</span>
          <span style={{ ...monoStyle, fontSize: 22, fontWeight: 600, color: SS_TOKENS.fg1, flexShrink: 0 }}>{url}</span>
        </div>
      </div>
    ),
    { ...AGENCY_CARD_SIZE, fonts: fonts.length ? fonts : undefined },
  );
  return new Response(image.body, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": `public, max-age=0, s-maxage=${CACHE_SECONDS}`,
    },
  });
}
