// Agency watch (B60): turn what an agency publishes into plain posts.
// Pure: no fetch, no KV. Two shapes cover every source we follow today:
// WordPress REST (`/wp-json/wp/v2/posts`, WSP and WTSC) and RSS 2.0
// (CivicPlus county news flash feeds). See docs/agency-watch.md.

export type RawPost = {
  /** WatchSource.id it came from. */
  source: string;
  /** Operator code from lib/agencies.ts, or a watch-only code (WTSC). */
  agency: string;
  title: string;
  url: string;
  /** ISO timestamp, UTC. */
  published: string;
  /** Plain text: the full body when the source gives it, else the summary. */
  text: string;
};

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "'",
  lsquo: "'",
  ldquo: '"',
  rdquo: '"',
  ndash: "-",
  mdash: "-",
  hellip: "...",
  bull: "*",
};

/** Decodes the HTML entities agency sites actually use. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0) return m;
      // Curly quotes and dashes fold to ASCII so the date and road rules
      // see one spelling.
      if (code === 0x2018 || code === 0x2019) return "'";
      if (code === 0x201c || code === 0x201d) return '"';
      if (code === 0x2013 || code === 0x2014) return "-";
      try {
        return String.fromCodePoint(code);
      } catch {
        return m;
      }
    }
    return NAMED[body.toLowerCase()] ?? m;
  });
}

/** HTML to one line of plain text. Block ends become spaces. */
export function htmlToText(html: string): string {
  let src = html.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Some feeds escape the markup inside <description> instead of CDATA.
  if (/&lt;\/?[a-z]/i.test(src)) src = decodeEntities(src);
  return decodeEntities(
    src
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|li|div|h[1-6]|tr)>|<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type WpPost = {
  id?: number;
  date_gmt?: string;
  date?: string;
  link?: string;
  title?: { rendered?: string };
  content?: { rendered?: string };
  excerpt?: { rendered?: string };
};

/** WordPress REST posts to RawPosts. Rows without a link or date are dropped. */
export function parseWpPosts(json: unknown, source: string, agency: string): RawPost[] {
  if (!Array.isArray(json)) return [];
  const out: RawPost[] = [];
  for (const p of json as WpPost[]) {
    const url = typeof p?.link === "string" ? p.link : "";
    const gmt = typeof p?.date_gmt === "string" ? p.date_gmt : "";
    const local = typeof p?.date === "string" ? p.date : "";
    const ms = gmt ? Date.parse(`${gmt}Z`) : local ? Date.parse(local) : NaN;
    if (!url || !Number.isFinite(ms)) continue;
    out.push({
      source,
      agency,
      title: htmlToText(p.title?.rendered ?? ""),
      url,
      published: new Date(ms).toISOString(),
      text: htmlToText(p.content?.rendered ?? p.excerpt?.rendered ?? ""),
    });
  }
  return out;
}

function tag(block: string, name: string): string {
  const re = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i");
  return re.exec(block)?.[1] ?? "";
}

/** RSS 2.0 items to RawPosts. Tolerant: a regex reader, not a full XML parser. */
export function parseRss(xml: string, source: string, agency: string): RawPost[] {
  const out: RawPost[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml))) {
    const block = m[1] ?? "";
    const url = htmlToText(tag(block, "link"));
    const ms = Date.parse(htmlToText(tag(block, "pubDate")));
    if (!url || !Number.isFinite(ms)) continue;
    const body = tag(block, "content:encoded") || tag(block, "description");
    out.push({
      source,
      agency,
      title: htmlToText(tag(block, "title")),
      url,
      published: new Date(ms).toISOString(),
      text: htmlToText(body),
    });
  }
  return out;
}
