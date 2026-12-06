// /story: why the bird is called Smokey. The origin page BRAND.md §7 asks
// for: hat, CB radio, the plane's name, the product. Four chapters, each
// with a line-art plate (components/art/StoryPlates.tsx); copy and sources
// in lib/story.ts. Fully static: no KV, no live state.

import Link from "next/link";
import { SS_TOKENS, TYPE } from "@/lib/tokens";
import { BackLink } from "@/components/BackLink";
import { JsonLd } from "@/components/JsonLd";
import { OrbitMark } from "@/components/brand/OrbitMark";
import { StoryPlate } from "@/components/art/StoryPlates";
import { STORY, STORY_FAQ, STORY_LEDE, type StoryChapter } from "@/lib/story";
import { faqPageJsonLd, simplePageJsonLd } from "@/lib/seo/jsonld";
import { pageMeta } from "@/lib/seo/site";

const TITLE = "Why Smokey: the hat, the CB word and the plane";
const DESCRIPTION =
  "Why Washington State Patrol troopers and their planes are called Smokey: the campaign hat, 1970s CB slang, Smokey 3, and where SmokySignal got its name.";

export const metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: "/story" });

export default function StoryPage() {
  return (
    <main className="ss-page" style={{ gap: 36 }}>
      <JsonLd
        data={[
          ...simplePageJsonLd({
            path: "/story",
            name: TITLE,
            description: DESCRIPTION,
            crumb: "Why Smokey",
            parents: [{ name: "More", path: "/about" }],
          }),
          faqPageJsonLd(STORY_FAQ, "/story"),
        ]}
      />
      <BackLink section="about" />

      <header style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ color: SS_TOKENS.fg2, flexShrink: 0 }}>
            <OrbitMark size={64} blip={SS_TOKENS.fg0} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="ss-eyebrow">SmokySignal · The name</span>
            <h1
              style={{
                fontSize: TYPE.title,
                fontWeight: 800,
                letterSpacing: "-.03em",
                lineHeight: 1.1,
                margin: 0,
                color: SS_TOKENS.fg0,
              }}
            >
              Why Smokey.
            </h1>
          </div>
        </div>
        <p style={{ ...BODY, fontSize: TYPE.heading, lineHeight: 1.4, color: SS_TOKENS.fg0 }}>
          {STORY_LEDE}
        </p>
      </header>

      {STORY.map((ch) => (
        <Chapter key={ch.id} ch={ch} />
      ))}

      <section style={CALLOUT} data-testid="story-close">
        <div className="ss-eyebrow" style={{ marginBottom: 8 }}>
          Channel 19
        </div>
        <p style={{ ...BODY, color: SS_TOKENS.fg0, fontWeight: 600 }}>
          We listen, we don&rsquo;t talk.
        </p>
        <p style={{ ...BODY, marginTop: 6 }}>
          SmokySignal is a hobby project, not affiliated with WSP or any other agency. No accounts, and your
          location for the map stays in your browser.
        </p>
        <nav style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
          <Link href="/" className="ss-mono ss-tap" style={PILL}>
            Is Smokey up now?
          </Link>
          <Link href="/about" className="ss-mono ss-tap" style={PILL}>
            More about SmokySignal
          </Link>
        </nav>
      </section>
    </main>
  );
}

function Chapter({ ch }: { ch: StoryChapter }) {
  return (
    <section id={ch.id} data-testid={`story-${ch.id}`} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <div className="ss-eyebrow" style={{ marginBottom: 6 }}>
          {ch.numeral} · {ch.eyebrow}
        </div>
        <h2
          style={{
            fontSize: TYPE.heading + 4,
            fontWeight: 700,
            letterSpacing: "-.02em",
            lineHeight: 1.2,
            margin: 0,
            color: SS_TOKENS.fg0,
          }}
        >
          {ch.title}
        </h2>
      </div>
      <StoryPlate chapter={ch} />
      {ch.paras.map((p) => (
        <p key={p.slice(0, 24)} style={BODY}>
          {p}
        </p>
      ))}
      {ch.sources.length > 0 || ch.more ? (
        <p className="ss-mono" style={{ fontSize: 12, lineHeight: 1.6, color: SS_TOKENS.fg1, margin: 0 }}>
          {ch.sources.length > 0 ? (
            <>
              {ch.id === "signal" ? "Feeds: " : "Sources: "}
              {ch.sources.map((s, i) => (
                <span key={s.href}>
                  {i > 0 ? " · " : null}
                  <a href={s.href} target="_blank" rel="noopener noreferrer" style={INLINE_LINK}>
                    {s.label}
                  </a>
                </span>
              ))}
            </>
          ) : null}
          {ch.more ? (
            <>
              {ch.sources.length > 0 ? <br /> : null}
              <Link href={ch.more.href} style={INLINE_LINK}>
                {ch.more.label} →
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}

const BODY: React.CSSProperties = {
  fontSize: 15,
  lineHeight: 1.6,
  color: SS_TOKENS.fg1,
  margin: 0,
  maxWidth: 620,
};

const INLINE_LINK: React.CSSProperties = {
  color: SS_TOKENS.fg0,
  textDecoration: "underline",
};

const CALLOUT: React.CSSProperties = {
  background: SS_TOKENS.bg1,
  border: `.5px solid ${SS_TOKENS.hairline}`,
  borderRadius: 14,
  padding: "16px 16px 18px",
  maxWidth: 620,
};

const PILL: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  minHeight: 44,
  padding: "0 16px",
  borderRadius: 999,
  border: `.5px solid ${SS_TOKENS.hairline2}`,
  background: SS_TOKENS.bg0,
  color: SS_TOKENS.fg0,
  fontSize: 12,
  letterSpacing: ".06em",
  textDecoration: "none",
};
