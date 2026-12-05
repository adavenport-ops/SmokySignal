import { HelpSubpage } from "../HelpSubpage";
import { pageMeta } from "@/lib/seo/site";
import { ANTENNA_HELP_DESCRIPTION, ANTENNA_HELP_PATH, ANTENNA_HELP_TITLE } from "@/lib/antenna-help";

// /help/antenna. SmokySignal only hears what adsb.fi and adsb.lol hear;
// gaps behind ridges are receiver gaps. This page asks people to put up
// a receiver and feed both. Linked from every <CoverageNote/>.

export const metadata = pageMeta({
  title: ANTENNA_HELP_TITLE,
  description: ANTENNA_HELP_DESCRIPTION,
  path: ANTENNA_HELP_PATH,
});

export default function AntennaHelpPage() {
  return (
    <HelpSubpage
      file="help-antenna.md"
      path={ANTENNA_HELP_PATH}
      title={ANTENNA_HELP_TITLE}
      description={ANTENNA_HELP_DESCRIPTION}
      crumb="Raise an antenna"
      eyebrow="Antenna"
      testId="antenna-help"
    />
  );
}
