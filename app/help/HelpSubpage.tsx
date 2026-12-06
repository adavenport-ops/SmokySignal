import fs from "node:fs/promises";
import path from "node:path";
import { SS_TOKENS } from "@/lib/tokens";
import { HelpMarkdown } from "./HelpMarkdown";
import { BackLink } from "@/components/BackLink";
import { JsonLd } from "@/components/JsonLd";
import { simplePageJsonLd } from "@/lib/seo/jsonld";

// Shell for the markdown help sub-pages (/help/iphone, /help/siri,
// /help/antenna): sticky header with back link, JSON-LD with the Help
// breadcrumb, and content/<file> rendered with the /help styles. Outside
// the (tabs) layout, like /help.

export async function HelpSubpage({
  file,
  path: pagePath,
  title,
  description,
  crumb,
  eyebrow,
  testId,
}: {
  /** Markdown file under content/. */
  file: string;
  path: string;
  title: string;
  description: string;
  /** Breadcrumb name in the JSON-LD. */
  crumb: string;
  /** Header eyebrow after "Help · ". Defaults to crumb. */
  eyebrow?: string;
  testId: string;
}) {
  const source = await fs.readFile(path.join(process.cwd(), "content", file), "utf8");
  return (
    <main
      data-testid={testId}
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
          path: pagePath,
          name: title,
          description,
          crumb,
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
            Help · {eyebrow ?? crumb}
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
