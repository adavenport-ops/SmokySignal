import { HelpSubpage } from "../HelpSubpage";
import { pageMeta } from "@/lib/seo/site";
import { DRONES_HELP_DESCRIPTION, DRONES_HELP_PATH, DRONES_HELP_TITLE } from "@/lib/uas";

// /help/drones. What SmokySignal can and can't see of drones: small
// drones may not transmit ADS-B, Remote ID is local and anonymous, and
// the only drones shown are category B6 rows on ADS-B (lib/uas.ts).

export const metadata = pageMeta({
  title: DRONES_HELP_TITLE,
  description: DRONES_HELP_DESCRIPTION,
  path: DRONES_HELP_PATH,
});

export default function DronesHelpPage() {
  return (
    <HelpSubpage
      file="help-drones.md"
      path={DRONES_HELP_PATH}
      title={DRONES_HELP_TITLE}
      description={DRONES_HELP_DESCRIPTION}
      crumb="Drones"
      eyebrow="Drones"
      testId="drones-help"
    />
  );
}
