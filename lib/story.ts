// /story: why the bird is called Smokey, in four chapters. The copy lives
// here so the page and its FAQ structured data share one string (FAQ
// answers are joined chapter paragraphs, verbatim by construction).
//
// Every claim has a source or is common knowledge:
//   - the campaign hat stayed in the 2016 uniform update: KNKX, 2016-07-07
//   - "Smokey 3, one of the five Cessna aircraft used by WSP in traffic
//     control": WSP, 2023-05-10 (the same post /program cites)
//   - painted marks and timing: Fox 13, 2013 (also on /program)
// Brand rules: no "police", "cop" or "law enforcement" in visible copy;
// "Smokey" with the e for the bird, "SmokySignal" for the product.

import type { FaqEntry } from "@/lib/seo/faq";

export type StorySource = { label: string; href: string };

export type StoryChapter = {
  id: "hat" | "radio" | "bird" | "signal";
  numeral: string;
  eyebrow: string;
  title: string;
  paras: readonly string[];
  sources: readonly StorySource[];
  more?: { href: string; label: string };
};

export const KNKX_UNIFORM_URL =
  "https://www.knkx.org/post/after-more-50-years-washington-state-troopers-get-new-uniforms";
export const WSP_AVIATION_URL =
  "https://wsp.wa.gov/2023/05/10/aviation-becoming-increasingly-important-tool-for-states-law-enforcement/";
export const FOX13_MARKS_URL =
  "https://www.fox13seattle.com/washingtons-most-wanted/surface-to-air-speed-traps-hash-marks-on-ground-helping-troopers-high-in-the-sky";

export const STORY_LEDE =
  "One word, four jobs: a hat, a radio call, a plane, and this app.";

export const STORY: readonly StoryChapter[] = [
  {
    id: "hat",
    numeral: "I",
    eyebrow: "The hat",
    title: "A campaign hat",
    paras: [
      "Washington State Patrol troopers wear a campaign hat: a flat brim and a tall crown pinched into four dents. It is the same hat Smokey Bear wears on the wildfire posters.",
      "When WSP updated its uniform in 2016, the bow tie, the French blue and the campaign hat stayed.",
    ],
    sources: [{ label: "KNKX, 2016", href: KNKX_UNIFORM_URL }],
  },
  {
    id: "radio",
    numeral: "II",
    eyebrow: "Channel 19",
    title: "A word on the radio",
    paras: [
      "In the CB radio boom of the 1970s, truckers on channel 19 built a slang for warning each other about the road ahead. A trooper in that hat was a Smokey, or a Smokey Bear. A patrol plane overhead was a bear in the air.",
      "Smokey and the Bandit (1977) took the words national.",
    ],
    sources: [],
  },
  {
    id: "bird",
    numeral: "III",
    eyebrow: "The bird",
    title: "A plane called Smokey",
    paras: [
      "WSP's Aviation Section flies Cessnas out of Olympia, and WSP's own posts call them Smokey with a number. In a 2023 post, WSP wrote that Smokey 3 was overhead and recorded a vehicle's speeds and route.",
      "On a speed patrol, the crew times a car between white marks on the shoulder and radios a trooper on the ground, who makes the stop. Half a mile in 30 seconds is 60 mph.",
    ],
    sources: [
      { label: "WSP, 2023", href: WSP_AVIATION_URL },
      { label: "Fox 13, 2013", href: FOX13_MARKS_URL },
    ],
    more: { href: "/program", label: "How aerial speed enforcement works" },
  },
  {
    id: "signal",
    numeral: "IV",
    eyebrow: "The signal",
    title: "A smoke signal, by radio",
    paras: [
      "Like almost every aircraft, those planes broadcast their position over ADS-B so other pilots and controllers can see them. Volunteer receivers pick it up and share it.",
      "SmokySignal listens to two of those networks and boils it all down to one answer: is Smokey up. A smoke signal on a ridge did the same job. One look, and you knew.",
    ],
    sources: [
      { label: "adsb.fi", href: "https://adsb.fi" },
      { label: "adsb.lol", href: "https://adsb.lol" },
    ],
  },
];

function chapter(id: StoryChapter["id"]): StoryChapter {
  const c = STORY.find((s) => s.id === id);
  if (!c) throw new Error(`no story chapter ${id}`);
  return c;
}

const para = (id: StoryChapter["id"], i: number): string => chapter(id).paras[i]!;

/** FAQ structured data for /story; every answer is visible page copy. */
export const STORY_FAQ: readonly FaqEntry[] = [
  {
    question: "Why are state troopers called Smokey?",
    answer: `${para("hat", 0)} ${para("radio", 0)}`,
  },
  {
    question: "Why is the Washington State Patrol plane called Smokey?",
    answer: para("bird", 0),
  },
  {
    question: "What does bear in the air mean?",
    answer: para("radio", 0),
  },
  {
    question: "Why is it called SmokySignal?",
    answer: `${para("signal", 0)} ${para("signal", 1)}`,
  },
];
