import { HelpSubpage } from "../HelpSubpage";
import { pageMeta } from "@/lib/seo/site";
import { IPHONE_HELP_DESCRIPTION, IPHONE_HELP_PATH, IPHONE_HELP_TITLE } from "@/lib/iphone-help";

// /help/iphone (B22). Riders told us location failed in Safari until they
// added the app to the home screen. iPhone needs three settings right, in
// order; this page walks them. Copy lives in content/help-iphone.md and
// renders with the /help markdown styles.

export const metadata = pageMeta({
  title: IPHONE_HELP_TITLE,
  description: IPHONE_HELP_DESCRIPTION,
  path: IPHONE_HELP_PATH,
});

export default function IPhoneHelpPage() {
  return (
    <HelpSubpage
      file="help-iphone.md"
      path={IPHONE_HELP_PATH}
      title={IPHONE_HELP_TITLE}
      description={IPHONE_HELP_DESCRIPTION}
      crumb="iPhone setup"
      eyebrow="iPhone"
      testId="iphone-help"
    />
  );
}
