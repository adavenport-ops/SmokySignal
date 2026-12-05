import { HelpSubpage } from "../HelpSubpage";
import { pageMeta } from "@/lib/seo/site";
import { SIRI_HELP_DESCRIPTION, SIRI_HELP_PATH, SIRI_HELP_TITLE } from "@/lib/siri-help";

// /help/siri (B45). Riders asked for alerts in their coms. Siri answers
// with the phone locked and speaks through the helmet, so a two-step
// Shortcut that fetches /api/status.say needs no app. Copy lives in
// content/help-siri.md and renders with the /help markdown styles.

export const metadata = pageMeta({
  title: SIRI_HELP_TITLE,
  description: SIRI_HELP_DESCRIPTION,
  path: SIRI_HELP_PATH,
});

export default function SiriHelpPage() {
  return (
    <HelpSubpage
      file="help-siri.md"
      path={SIRI_HELP_PATH}
      title={SIRI_HELP_TITLE}
      description={SIRI_HELP_DESCRIPTION}
      crumb="Siri"
      testId="siri-help"
    />
  );
}
