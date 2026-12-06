// Run: npx tsx --test lib/agency-watch/watch.test.ts
//
// Agency watch (B60): feed parsing, merge and prune, what riders see, and
// that every registry agency is either read or listed with a reason.

import { test } from "node:test";
import assert from "node:assert";
import { AGENCY } from "../agencies";
import { decodeEntities, htmlToText, parseRss, parseWpPosts } from "./parse";
import { mergePatrols, type StoredPatrol } from "./store";
import { feedToAnnounced, focusLabel, mergeAnnounced } from "./announced";
import { patrolWhere, upcomingPatrols, type AnnouncedPatrol } from "../announced-patrols";
import { NOT_WATCHED, WATCH_ONLY, WATCH_SOURCES } from "./sources";

test("WordPress REST posts: GMT date, entities, markup stripped", () => {
  const posts = parseWpPosts(
    [
      {
        id: 142869,
        date: "2026-11-17T14:53:03",
        date_gmt: "2026-11-17T22:53:03",
        link: "https://wsp.wa.gov/wsu-thanksgiving-emphasis-patrols-district-6-2/",
        title: { rendered: "WSU Thanksgiving Emphasis Patrols &#8211; District 6" },
        content: { rendered: "<p>November 17, 2026 &#8220;Grant&#8221;&nbsp;and Kittitas counties</p><p>Second.</p>" },
      },
      { id: 1, title: { rendered: "no link" } },
    ],
    "wsp",
    "WSP",
  );
  assert.equal(posts.length, 1);
  assert.equal(posts[0]!.published, "2026-11-17T22:53:03.000Z");
  assert.equal(posts[0]!.title, "WSU Thanksgiving Emphasis Patrols - District 6");
  assert.equal(posts[0]!.text, 'November 17, 2026 "Grant" and Kittitas counties Second.');
  assert.deepStrictEqual(parseWpPosts({ code: "rest_disabled" }, "wsp", "WSP"), []);
});

test("RSS: CDATA, escaped markup, RFC 822 dates", () => {
  const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Pierce County, WA - News Flash</title>
  <item><title>Emphasis patrols on SR 512</title><link>https://www.piercecountywa.gov/CivicAlerts.aspx?aid=7304</link>
  <pubDate>Fri, 04 Dec 2026 15:15:05 -0800</pubDate><description>&lt;p&gt;Deputies &amp;amp; troopers&lt;/p&gt;</description></item>
  <item><title><![CDATA[Second &#8211; one]]></title><link>https://x.test/2</link><pubDate>Thu, 03 Dec 2026 13:20:00 -0800</pubDate>
  <content:encoded><![CDATA[<p>Body <strong>here</strong></p>]]></content:encoded><description>short</description></item>
  <item><title>No date</title><link>https://x.test/3</link></item></channel></rss>`;
  const posts = parseRss(xml, "pierce-county", "Pierce SO");
  assert.equal(posts.length, 2);
  assert.equal(posts[0]!.published, "2026-12-04T23:15:05.000Z");
  assert.equal(posts[0]!.text, "Deputies & troopers");
  assert.equal(posts[1]!.title, "Second - one");
  assert.equal(posts[1]!.text, "Body here", "content:encoded wins over description");
});

test("entities and curly punctuation fold to ASCII", () => {
  assert.equal(decodeEntities("a&#x2019;b &#8220;c&#8221; &amp; &unknown;"), "a'b \"c\" & &unknown;");
  assert.equal(htmlToText("<script>x()</script>April 6–13<br>next"), "April 6-13 next");
});

function stored(over: Partial<StoredPatrol> & Pick<StoredPatrol, "id">): StoredPatrol {
  return {
    agency: "WSP",
    source: "wsp",
    title: "t",
    url: `https://x.test/${over.id}`,
    published: "2026-11-17T22:53:03.000Z",
    start: "2026-11-20",
    end: "2026-11-30",
    statewide: false,
    roads: ["I-90"],
    corridors: ["i-90"],
    counties: [],
    focus: ["speed"],
    aircraft: false,
    confidence: "high",
    firstSeen: "2026-11-18T15:05:00.000Z",
    ...over,
  };
}

test("merge keeps firstSeen, replaces the reading, prunes old, sorts newest first", () => {
  const old = stored({ id: "a", roads: [] });
  const ancient = stored({ id: "b", end: "2025-01-01", start: "2024-12-30" });
  const undatedOld = stored({ id: "c", start: null, end: null, confidence: "review", published: "2026-06-01T00:00:00.000Z" });
  const { firstSeen: _f, ...freshA } = stored({ id: "a", roads: ["I-90", "SR-26"] });
  const { firstSeen: _g, ...freshD } = stored({ id: "d", published: "2026-12-01T00:00:00.000Z" });
  const out = mergePatrols([old, ancient, undatedOld], [freshA, freshD], "2026-12-06T15:05:00.000Z", "2026-12-06");
  assert.deepStrictEqual(out.map((p) => p.id), ["d", "a"]);
  assert.equal(out[1]!.firstSeen, "2026-11-18T15:05:00.000Z");
  assert.deepStrictEqual(out[1]!.roads, ["I-90", "SR-26"]);
  assert.equal(out[0]!.firstSeen, "2026-12-06T15:05:00.000Z");
});

const FILE_ENTRY: AnnouncedPatrol = {
  id: "wsp-cvd-fatigue-i5-thurston-2026-12-15",
  agency: "WSP",
  title: "Fatigued-driving emphasis, commercial vehicles",
  start: "2026-12-15",
  end: "2026-12-15",
  roads: ["I-5 mileposts 100 to 111"],
  counties: ["Thurston"],
  aircraft: false,
  source: "https://wsp.wa.gov/fatigue/",
  published: "2026-10-01",
};

test("feed entry to the site's shape: prefixed id, Pacific publish date, source URL", () => {
  const a = feedToAnnounced(stored({ id: "abc", published: "2026-11-18T06:30:00.000Z", statewide: true }));
  assert.ok(a);
  assert.equal(a.id, "feed-abc");
  assert.equal(a.published, "2026-11-17");
  assert.equal(a.source, "https://x.test/abc");
  assert.equal(a.origin, "feed");
  assert.equal(a.statewide, true);
  assert.equal(feedToAnnounced(stored({ id: "nodate", start: null, end: null })), null);
});

test("merge: file entries kept, feed high only, same source URL defers to the file, hide works, publish switch", () => {
  const feed = [
    stored({ id: "a" }),
    stored({ id: "b", confidence: "review" }),
    stored({ id: "dup", url: "https://wsp.wa.gov/fatigue" }),
    stored({ id: "hidden" }),
  ];
  const out = mergeAnnounced([FILE_ENTRY], feed, ["feed-hidden"]);
  assert.deepStrictEqual(out.map((p) => p.id), [FILE_ENTRY.id, "feed-a"]);
  assert.equal(out[0]!.origin, "file");
  assert.deepStrictEqual(mergeAnnounced([FILE_ENTRY], feed, [], false).map((p) => p.id), [FILE_ENTRY.id]);
  assert.deepStrictEqual(mergeAnnounced([FILE_ENTRY], [], [FILE_ENTRY.id]), []);
});

test("district copies of one push (same agency, dates and places) show once", () => {
  const d4 = stored({ id: "d4", start: "2026-11-20", end: "2026-11-30", roads: ["SR-26", "US-195", "I-90"], counties: ["Spokane", "Whitman"] });
  const d6 = stored({ id: "d6", start: "2026-11-20", end: "2026-11-30", roads: ["I-90", "SR-26", "US-195"], counties: ["Whitman", "Spokane"] });
  const other = stored({ id: "d5", start: "2026-11-20", end: "2026-11-30", roads: ["I-5"], counties: [] });
  assert.deepStrictEqual(mergeAnnounced([], [d4, d6, other], []).map((p) => p.id), ["feed-d4", "feed-d5"]);
});

test("merged entries flow through the existing window and place label", () => {
  const out = mergeAnnounced([FILE_ENTRY], [stored({ id: "s", start: "2026-12-05", end: "2026-12-07", roads: [], statewide: true })], []);
  assert.deepStrictEqual(upcomingPatrols("2026-12-06", out).map((p) => p.id), ["feed-s"]);
  assert.equal(patrolWhere(out[1]!), "Statewide");
  assert.equal(patrolWhere({ ...FILE_ENTRY, statewide: true }), "Statewide · I-5 mileposts 100 to 111 · Thurston County");
});

test("focus words", () => {
  assert.equal(focusLabel(["speed", "impaired", "motorcycle"]), "speed, impaired driving and motorcycles");
  assert.equal(focusLabel(["speed"]), "speed");
});

test("every registry agency is read or listed with a reason", () => {
  const read = new Set(WATCH_SOURCES.map((s) => s.agency));
  for (const code of Object.keys(AGENCY)) {
    assert.ok(read.has(code) || NOT_WATCHED[code], `${code}: add a feed to WATCH_SOURCES or a reason to NOT_WATCHED`);
  }
  for (const s of WATCH_SOURCES) assert.ok(AGENCY[s.agency] || WATCH_ONLY[s.agency], `${s.id}: unknown agency ${s.agency}`);
  assert.equal(new Set(WATCH_SOURCES.map((s) => s.id)).size, WATCH_SOURCES.length);
});
