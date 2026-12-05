import fs from "node:fs/promises";
import path from "node:path";
import { SS_TOKENS } from "@/lib/tokens";
import { HelpMarkdown } from "../HelpView";
import { BackLink } from "@/components/BackLink";
import { pageMeta } from "@/lib/seo/site";
import { JsonLd } from "@/components/JsonLd";
import { simplePageJsonLd } from "@/lib/seo/jsonld";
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

export default async function SiriHelpPage() {
  const source = await fs.readFile(path.join(process.cwd(), "content", "help-siri.md"), "utf8");
  return (
    <main
      data-testid="siri-help"
      style={{
        minHeight: "100dvh",
        background: SS_TOKENS.bg0,
        color: SS_TOKENS.fg1,
        // Outside the (tabs) layout, like /help: clear the root-layout
        // overlays at the bottom.
        paddingBottom: 120,
      }}
    >
      <JsonLd
        data={simplePageJsonLd({
          path: SIRI_HELP_PATH,
          name: SIRI_HELP_TITLE,
          description: SIRI_HELP_DESCRIPTION,
          crumb: "Siri",
          parents: [{ name: "Help", path: "/help" }],
        })}
      />
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          background: "rgba(11,13,16,0.85)",
          borderBottom: `.5px solid ${SS_TOKENS.hairline}`,
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
        }}
      >
        <div
          style={{
            maxWidth: 720,
            margin: "0 auto",
            padding: "12px 18px",
            display: "grid",
            gridTemplateColumns: "1fr auto 1fr",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span style={{ justifySelf: "start", display: "flex" }}>
            <BackLink />
          </span>
          <span
            className="ss-mono"
            style={{
              fontSize: 12,
              color: SS_TOKENS.fg1,
              letterSpacing: ".12em",
              textTransform: "uppercase",
              justifySelf: "center",
              whiteSpace: "nowrap",
            }}
          >
            Help · Siri
          </span>
          <span />
        </div>
      </header>

      <article style={{ maxWidth: 720, margin: "0 auto", padding: "24px 18px 80px" }}>
        <HelpMarkdown source={source} />
      </article>
    </main>
  );
}
