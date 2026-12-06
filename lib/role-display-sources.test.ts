// Run: npx tsx --test lib/role-display-sources.test.ts
//
// Source link labels: one per site, told apart when a tail cites two pages
// on the same site.

import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceLabel, sourceLabels } from "./role-display";
import { FLEET } from "./seed";

test("single sources keep the short host label", () => {
  assert.deepEqual(
    sourceLabels(["https://registry.faa.gov/AircraftInquiry/Search/NNumberResult?nNumberTxt=N305DK", "https://www.kingcounty.gov/sheriff/air"]),
    ["FAA registry", "kingcounty.gov"],
  );
});

test("two pages on one site are told apart by date, words, or post id", () => {
  assert.deepEqual(
    sourceLabels([
      "https://registry.faa.gov/AircraftInquiry/Search/NNumberResult?nNumberTxt=N305DK",
      "https://wsp.wa.gov/?p=74948",
      "https://wsp.wa.gov/2023/05/10/aviation-becoming-increasingly-important-tool-for-states-law-enforcement/",
    ]),
    ["FAA registry", "wsp.wa.gov, post 74948", "wsp.wa.gov, 2023-05-10"],
  );
  assert.deepEqual(sourceLabels(["https://a.gov/air-support-unit.html", "https://a.gov/fleet"]), [
    "a.gov, air support unit",
    "a.gov, fleet",
  ]);
  assert.deepEqual(sourceLabels(["https://a.gov/", "https://a.gov/?x=1"]), ["a.gov, link 1", "a.gov, link 2"]);
});

test("long path words are cut with an ellipsis", () => {
  const [, b] = sourceLabels(["https://a.gov/x", "https://a.gov/a-very-long-page-name-about-the-aviation-unit"]);
  assert.ok(b!.length <= "a.gov, ".length + 28, b);
  assert.ok(b!.endsWith("…"), b);
});

test("every seed tail gets distinct source labels", () => {
  for (const f of FLEET) {
    const labels = sourceLabels(f.sources);
    assert.equal(new Set(labels).size, labels.length, `${f.tail}: ${labels.join(" | ")}`);
  }
});

test("sourceLabel itself is unchanged", () => {
  assert.equal(sourceLabel("https://www.wsp.wa.gov/x"), "wsp.wa.gov");
  assert.equal(sourceLabel("not a url"), "source");
});
