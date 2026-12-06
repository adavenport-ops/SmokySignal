// twitter:image for /agency/[slug]: the agency card (lib/og/agency-card.tsx),
// so a shared agency page unfurls with its own name and fleet, not the
// home status card.

import { AGENCY_CARD_ALT, renderAgencyCard } from "@/lib/og/agency-card";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const contentType = "image/png";
export const size = { width: 1200, height: 630 };
export const alt = AGENCY_CARD_ALT;

export default function Image({ params }: { params: { slug: string } }) {
  return renderAgencyCard(params.slug);
}
