import { Glanceable } from "@/components/Glanceable";
import { getSnapshotForRender } from "@/lib/snapshot";
import { applyMockState, parseMockState } from "@/lib/mock-state";
import { getRecentActivity } from "@/lib/activity";
import { getLearningState } from "@/lib/learning";
import { getTimeFormatPref, isHour12 } from "@/lib/user-prefs";
import { historicalContextFrom } from "@/lib/historical-context";
import { getForecastGridCached } from "@/lib/forecast-grid";
import { getFreshness } from "@/lib/freshness";
import { getWeatherLine } from "@/lib/weather";
import { JsonLd } from "@/components/JsonLd";
import { HomeAbout } from "@/components/HomeAbout";
import { UasStrip } from "@/components/UasStrip";
import { AnnouncedPatrols } from "@/components/AnnouncedPatrols";
import { getAnnouncedPatrols } from "@/lib/agency-watch/read";
import { getRegistry } from "@/lib/registry";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo/jsonld";
import { HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo/site";

export const dynamic = "force-dynamic";

// The live status card (./opengraph-image.tsx) stays the share image.
export const metadata = pageMeta({
  title: HOME_TITLE,
  absoluteTitle: true,
  description: HOME_DESCRIPTION,
  path: "/",
  inheritImage: true,
  socialDescription: "Live Washington State Patrol and sheriff aircraft over Washington state. Know when Smokey’s up.",
});

type SP = { mock?: string };

export default async function Page({
  searchParams,
}: {
  searchParams: SP;
}) {
  const [real, activity, learning, freshness, fleet, weather, grid, announced] = await Promise.all([
    getSnapshotForRender(),
    getRecentActivity(1),
    getLearningState(),
    getFreshness(),
    getRegistry(),
    getWeatherLine(),
    // Was read after everything else: 500 activity events per render.
    getForecastGridCached().catch(() => null),
    getAnnouncedPatrols(),
  ]);
  const mockState = parseMockState(searchParams.mock);
  const mockOn = mockState !== null;
  const initial = applyMockState(real, mockState);
  const hour12 = isHour12(getTimeFormatPref());
  // Historical context line — null when learning, sparse, or no bucket data.
  const isCurrentlyUp = initial.aircraft.some((a) => a.airborne);
  const context = grid ? historicalContextFrom(grid, isCurrentlyUp) : null;
  return (
    <>
      <JsonLd data={[websiteJsonLd(), organizationJsonLd()]} />
      <Glanceable
        initial={initial}
        mockOn={mockOn}
        initialActivity={activity}
        learning={learning}
        hour12={hour12}
        contextLine={context?.copy ?? null}
        weather={weather}
        lastSampleMs={freshness.lastSampleMs}
      />
      <UasStrip contacts={initial.uas} />
      <AnnouncedPatrols variant="home" all={announced} />
      <HomeAbout fleet={fleet} />
    </>
  );
}
