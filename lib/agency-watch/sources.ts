// Agency watch (B60): what we read, per agency. One row per feed. Every
// agency in lib/agencies.ts is either here or in NOT_WATCHED with the
// reason, so a new registry agency shows up as a gap in the tests.
// Checked by hand 2026-12-06 from a browser (the build container's proxy
// blocks these hosts). How to add one: docs/agency-watch.md.

export type WatchSource = {
  id: string;
  /** Operator code from lib/agencies.ts, or a key of WATCH_ONLY. */
  agency: string;
  kind: "wp-json" | "rss";
  url: string;
  /** Rider-facing name for the source line. */
  label: string;
};

/** Publishers we follow that fly nothing: they announce the patrols. */
export const WATCH_ONLY: Record<string, { name: string; url: string }> = {
  WTSC: { name: "Washington Traffic Safety Commission", url: "https://wtsc.wa.gov/" },
};

const WP_FIELDS = "_fields=id,date,date_gmt,link,title,content";

export const WATCH_SOURCES: ReadonlyArray<WatchSource> = [
  {
    id: "wsp",
    agency: "WSP",
    kind: "wp-json",
    url: `https://wsp.wa.gov/wp-json/wp/v2/posts?per_page=30&${WP_FIELDS}`,
    label: "WSP news releases",
  },
  {
    id: "wtsc",
    agency: "WTSC",
    kind: "wp-json",
    url: `https://wtsc.wa.gov/wp-json/wp/v2/posts?per_page=20&${WP_FIELDS}`,
    label: "Traffic Safety Commission releases",
  },
  {
    id: "pierce-county",
    agency: "Pierce SO",
    kind: "rss",
    url: "https://www.piercecountywa.gov/RSSFeed.aspx?ModID=1&CID=All-newsflash.xml",
    label: "Pierce County news",
  },
  {
    id: "snohomish-county",
    agency: "Snohomish SO",
    kind: "rss",
    url: "https://snohomishcountywa.gov/RSSFeed.aspx?ModID=1&CID=All-newsflash.xml",
    label: "Snohomish County news",
  },
  {
    id: "spokane-county",
    agency: "Spokane SO",
    kind: "rss",
    url: "https://www.spokanecounty.gov/RSSFeed.aspx?ModID=1&CID=All-newsflash.xml",
    label: "Spokane County news",
  },
  {
    id: "kootenai-county",
    agency: "Kootenai RAS",
    kind: "rss",
    url: "https://www.kcgov.us/RSSFeed.aspx?ModID=1&CID=All-newsflash.xml",
    label: "Kootenai County news",
  },
];

/** Registry agencies we do not read, and why. */
export const NOT_WATCHED: Record<string, string> = {
  "State of WA": "Flown by WSP; WSP's releases cover it.",
  KCSO: "King County posts sheriff news as web pages with no feed.",
  "Chelan SO": "No county news feed found.",
  OSP: "Posts to FlashAlert, which sends email but publishes no feed.",
  "Portland PB": "City news pages have no feed.",
  "Multnomah SO": "Posts to FlashAlert, which sends email but publishes no feed.",
  "Clackamas SO": "Posts to FlashAlert, which sends email but publishes no feed.",
  "Washington Co SO": "Posts to FlashAlert, which sends email but publishes no feed.",
  "Hood River SO": "No county news feed found.",
  CBP: "Federal; no traffic duty.",
  "WA DNR": "Wildfire duty; no traffic duty.",
  "Chelan FD1": "Fire duty; no traffic duty.",
  WDFW: "Wildlife duty; no traffic duty.",
};

/** Display name for a source's agency code. */
export function watchAgencyName(code: string, agencyName: (c: string) => string): string {
  return WATCH_ONLY[code]?.name ?? agencyName(code);
}
