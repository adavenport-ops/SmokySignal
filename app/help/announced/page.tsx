import { HelpSubpage } from "../HelpSubpage";
import { pageMeta } from "@/lib/seo/site";

// /help/announced (B60). Where announced emphasis patrols come from, the
// rules that read them, and the sources we do not use and why.

const ANNOUNCED_HELP_PATH = "/help/announced";
const TITLE = "Announced patrols: where they come from";
const DESCRIPTION =
  "How SmokySignal reads emphasis patrols the agencies announce: which releases, how dates and roads are pulled, and why Waze and social posts are not used.";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: ANNOUNCED_HELP_PATH });

export default function AnnouncedHelpPage() {
  return (
    <HelpSubpage
      file="help-announced.md"
      path={ANNOUNCED_HELP_PATH}
      title={TITLE}
      description={DESCRIPTION}
      crumb="Announced patrols"
      eyebrow="Announced patrols"
      testId="announced-help"
    />
  );
}
