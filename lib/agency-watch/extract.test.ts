// Run: npx tsx --test lib/agency-watch/extract.test.ts
//
// Agency watch rules (B60) on real posts, trimmed. WSP and WTSC text as
// published via their WordPress feeds, read 2026-12-06.

import { test } from "node:test";
import assert from "node:assert";
import { extractPatrol, findCounties, findRoads, pacificYmd, stableId } from "./extract";
import type { RawPost } from "./parse";

function post(over: Partial<RawPost> & Pick<RawPost, "title" | "text" | "published">): RawPost {
  return { source: "wsp", agency: "WSP", url: `https://example.test/${over.title.length}`, ...over };
}

const WSU_THANKSGIVING = post({
  title: "WSU Thanksgiving Emphasis Patrols - District 6",
  published: "2026-11-17T22:53:03Z",
  text:
    "November 17, 2026 Grant and Kittitas counties- The Washington State Patrol (WSP) will be conducting emphasis patrols starting November 20th and running through November 30th as Washington State University (WSU) students travel across the state for the Thanksgiving holiday break. District 6 troopers in Grant and Kittitas counties and District 4 troopers in Spokane, Whitman and Adams counties will be focusing on speeding to include driving too fast for conditions, distracted/impaired driving and other collision-causing violations during the emphasis. Motorists traveling to and from WSU will see an increased WSP presence on State Routes 26 & 195 as well as Interstate 90 over Snoqualmie Pass.",
});

test("WSP district release: range, counties, roads, corridor, focus", () => {
  const p = extractPatrol(WSU_THANKSGIVING);
  assert.ok(p);
  assert.equal(p.confidence, "high");
  assert.equal(p.start, "2026-11-20");
  assert.equal(p.end, "2026-11-30");
  assert.equal(p.statewide, false, "students travelling across the state is not a statewide patrol");
  assert.deepStrictEqual(p.counties.sort(), ["Adams", "Grant", "Kittitas", "Spokane", "Whitman"]);
  assert.deepStrictEqual(p.roads, ["SR-26", "US-195", "I-90"]);
  assert.deepStrictEqual(p.corridors, ["i-90"]);
  assert.ok(p.focus.includes("speed") && p.focus.includes("distracted") && p.focus.includes("impaired"));
  assert.equal(p.aircraft, false);
});

test("ordinal written apart: 'November 30 th'", () => {
  const p = extractPatrol({ ...WSU_THANKSGIVING, text: WSU_THANKSGIVING.text.replace("November 30th", "November 30 th") });
  assert.equal(p?.end, "2026-11-30");
});

test("WTSC statewide: day names, comma before 'through', narrative roads dropped", () => {
  const p = extractPatrol(
    post({
      source: "wtsc",
      agency: "WTSC",
      title: '"One More Stop" Emphasis Patrol Honors Fallen WSP Trooper Christopher Gadd',
      published: "2026-09-23T19:59:43Z",
      text:
        'Olympia, WA - The Washington State Patrol (WSP) and the Washington Traffic Safety Commission (WTSC) jointly announce the annual "One More Stop" emphasis patrol in honor of fallen WSP Trooper Christopher Gadd, badge #927. The emphasis patrols will take place from Friday, September 25, through Sunday, September 27, with law enforcement agencies across Washington, Oregon, and Idaho conducting traffic enforcement in Trooper Gadd\'s honor. Trooper Gadd was killed after being struck by an impaired driver on Interstate 5 just north of Marysville on March 2, 2024. Trooper Gadd pulled to the shoulder of I-5 just north of his detachment office with the intent of seeking out one more speeding driver. After sending the message, Trooper Gadd\'s dedication to the citizens of Snohomish County and Washington State was put on display.',
    }),
  );
  assert.ok(p);
  assert.equal(p.confidence, "high");
  assert.equal(p.start, "2026-09-25");
  assert.equal(p.end, "2026-09-27");
  assert.equal(p.statewide, true);
  assert.deepStrictEqual(p.roads, [], "I-5 is where it happened, not where the patrol is");
  assert.deepStrictEqual(p.counties, []);
});

test("WTSC statewide on one road keeps the road", () => {
  const p = extractPatrol(
    post({
      source: "wtsc",
      agency: "WTSC",
      title: "Law Enforcement Launches State-to-State Speed Emphasis on I-90",
      published: "2025-07-14T19:31:31Z",
      text:
        "Olympia, WA - Law enforcement agencies across Washington will participate in a coordinated, cross-country speed enforcement emphasis along Interstate 90 (I-90), in partnership with law enforcement agencies from coast to coast. From July 20 through July 27, drivers traveling on I-90-the longest interstate highway in the United States-will see an increased law enforcement presence aimed at reducing excessive speeds.",
    }),
  );
  assert.ok(p);
  assert.equal(p.start, "2025-07-20");
  assert.equal(p.end, "2025-07-27");
  assert.equal(p.statewide, true);
  assert.deepStrictEqual(p.roads, ["I-90"]);
  assert.deepStrictEqual(p.corridors, ["i-90"]);
});

test("open start: 'beginning this week and continuing through Labor Day, Monday, September 7'", () => {
  const p = extractPatrol(
    post({
      source: "wtsc",
      agency: "WTSC",
      title: "DUI Patrols Increase Across Washington Through Labor Day",
      published: "2026-08-20T19:47:26Z",
      text:
        "OLYMPIA - Law enforcement agencies across Washington will conduct high-visibility DUI patrols beginning this week and continuing through Labor Day, Monday, September 7. The patrols will focus on drivers impaired by alcohol, cannabis, and other drugs.",
    }),
  );
  assert.ok(p);
  assert.equal(p.start, "2026-08-20", "starts the day it was posted");
  assert.equal(p.end, "2026-09-07");
  assert.ok(p.focus.includes("impaired"));
  assert.equal(p.confidence, "high");
});

test("same-month range with an en dash: 'April 6-13'", () => {
  const p = extractPatrol(
    post({
      source: "wtsc",
      agency: "WTSC",
      title: "Traffic Safety Emphasis Patrols Highlight Dangers of Distracted Driving",
      published: "2026-04-08T23:40:50Z",
      text:
        "OLYMPIA - The Washington Traffic Safety Commission (WTSC) is recognizing Distracted Driving Awareness Month this April by supporting high-visibility enforcement (HVE) patrols focused on distracted driving from April 6–13. Law enforcement agencies across the state will be increasing patrols.",
    }),
  );
  assert.equal(p?.start, "2026-04-06");
  assert.equal(p?.end, "2026-04-13");
  assert.equal(p?.statewide, true);
});

test("range in the title, aircraft named, roads without hyphens", () => {
  const p = extractPatrol(
    post({
      title: "Hoopfest Weekend June 26th- 28th, 2026",
      published: "2026-06-22T22:08:18Z",
      text:
        "June 22, 2026 CITY - Spokane This weekend, Downtown Spokane will be transformed into the largest 3-on-3 basketball tournament in the Inland Northwest. TRAFFIC ALERT: This tournament will impact areas on I90, SR2, SR195 and SR395 (Division Street) in the vicinity of the downtown Spokane corridor. The Washington State Patrol, along with partners will have extra traffic safety emphasis patrols out for the weekend. A Washington State Patrol Aviation unit will be over the Spokane area assisting ground patrols looking for collision-causing violations.",
    }),
  );
  assert.ok(p);
  assert.equal(p.start, "2026-06-26");
  assert.equal(p.end, "2026-06-28");
  assert.equal(p.aircraft, true);
  assert.deepStrictEqual(p.roads, ["I-90", "US-2", "US-195", "US-395"]);
  assert.equal(p.confidence, "high");
});

test("'November 3rd and 4th' and a season range later in the text", () => {
  const p = extractPatrol(
    post({
      title: "WSP Conducts Chain Enforcement Emphasis on Snoqualmie Pass",
      published: "2026-11-02T16:44:17Z",
      text:
        'November 2, 2026 WSP troopers are organizing a two-day Snoqualmie Pass chain enforcement emphasis starting November 3rd and 4th. The emphasis will be conducted to educate and enforce the need for Commercial Motor Vehicle (CMV) drivers to carry the appropriate amount of snow traction devices. "Our main goal is to educate and gain compliance with CMV drivers to carry chains from November 1st to April 1st", says Trooper Jeremy Weber.',
    }),
  );
  assert.equal(p?.start, "2026-11-03");
  assert.equal(p?.end, "2026-11-04");
  assert.deepStrictEqual(p?.roads, ["I-90"]);
  assert.ok(p?.focus.includes("commercial"));
});

test("no dates: kept for review, never high", () => {
  const p = extractPatrol(
    post({
      title: "WSP Commercial Vehicle Division to Conduct Fatigued Driving Emphasis Patrols in Thurston County",
      published: "2026-10-01T16:25:48Z",
      text:
        'October 1, 2026 Olympia, Wash. - The Washington State Patrol (WSP) Commercial Vehicle Division (CVD) will conduct "Fatigued Driving" emphasis patrols in Thurston County throughout the fall and winter of 2026.',
    }),
  );
  assert.ok(p);
  assert.equal(p.confidence, "review");
  assert.equal(p.start, null);
  assert.deepStrictEqual(p.counties, ["Thurston"]);
});

test("New Year's Eve with a county list; 'statewide decrease' is not statewide", () => {
  const p = extractPatrol(
    post({
      title: "New Years Eve DUI Emphasis Patrols",
      published: "2025-12-31T16:17:20Z",
      text:
        'December 31, 2025 Chelan, Douglas, Grant, Kittitas Counties, Wash- The Washington State Patrol (WSP) District 6 is proud to announce the 2025-2026 New Years Eve DUI Emphasis Patrols. He goes on to say, "We are seeing a statewide decrease in DUI related fatalities and serious injury collisions which is exactly why we do these types of emphasis patrols".',
    }),
  );
  assert.ok(p);
  assert.equal(p.start, "2025-12-31");
  assert.equal(p.end, "2025-12-31");
  assert.equal(p.statewide, false);
  assert.deepStrictEqual(p.counties.sort(), ["Chelan", "Douglas", "Grant", "Kittitas"]);
});

test("results releases are dropped: by title, and by dates that ended before posting", () => {
  assert.equal(
    extractPatrol(
      post({
        title: 'RESULTS: "No Tipsy Turkeys" Emphasis Patrol',
        published: "2025-12-03T01:00:40Z",
        text: "The Washington State Patrol conducted their emphasis patrol on Wednesday, November 26, 2025 in Bellingham.",
      }),
    ),
    null,
  );
  assert.equal(
    extractPatrol(
      post({
        source: "wtsc",
        agency: "WTSC",
        title: '"One More Stop" Emphasis Patrol: 5,300 Motorist Contacts in 73 hours',
        published: "2025-10-09T19:32:30Z",
        text:
          'In honor of Trooper Gadd, WSP and law enforcement agencies across Washington, Oregon, and Idaho conducted "One More Stop" emphasis patrols from Friday, Sept. 26 to Monday, Sept. 29.',
      }),
    ),
    null,
  );
});

test("not an announcement: 'with an emphasis on' and awareness weeks", () => {
  assert.equal(
    extractPatrol(
      post({
        source: "pierce-county",
        agency: "Pierce SO",
        title: "Council adopts budget",
        published: "2026-11-20T20:00:00Z",
        text: "Pierce County adopted a budget with an emphasis on behavioral health from January 1 through June 30.",
      }),
    ),
    null,
  );
  assert.equal(
    extractPatrol(
      post({
        source: "wtsc",
        agency: "WTSC",
        title: "Older Driver Safety Awareness Week - December 7-11, 2026",
        published: "2026-12-04T17:00:06Z",
        text: "During Older Driver Safety Awareness Week, December 7-11, the WTSC is encouraging older drivers to talk about driving.",
      }),
    ),
    null,
  );
});

test("a December post about January rolls into next year", () => {
  const p = extractPatrol(
    post({
      title: "DUI Emphasis Patrols for the Bowl Game",
      published: "2026-12-28T18:00:00Z",
      text: "Troopers in King County will conduct DUI emphasis patrols from January 2 through January 4.",
    }),
  );
  assert.equal(p?.start, "2027-01-02");
  assert.equal(p?.end, "2027-01-04");
});

test("helpers", () => {
  assert.deepStrictEqual(findRoads("on I-5, SR 167 and Highway 2, then US-101"), ["I-5", "SR-167", "US-2", "US-101"]);
  assert.deepStrictEqual(findRoads("I said 5 things"), []);
  assert.deepStrictEqual(findCounties("in Pierce, King, and Snohomish Counties."), ["Snohomish", "Pierce", "King"]);
  assert.equal(pacificYmd(Date.parse("2026-11-18T06:30:00Z")), "2026-11-17");
  assert.equal(stableId("https://wsp.wa.gov/a/"), stableId("https://wsp.wa.gov/a/"));
  assert.notEqual(stableId("https://wsp.wa.gov/a/"), stableId("https://wsp.wa.gov/b/"));
  assert.equal(stableId("x").length, 12);
});
