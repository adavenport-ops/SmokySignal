// Drone programs (B41). Checks data/drone-programs.json and, given the
// Atlas of Surveillance CSV (https://atlasofsurveillance.org/download.csv,
// CC BY 4.0), lists its drone rows for agencies on our registry so a
// person can compare them with the file. Writes nothing.
//
//   npm run drone-programs                       validate the file
//   npm run drone-programs -- --atlas aos.csv    plus Atlas rows to review
//
// Match is by state and agency name (ATLAS_NAMES below). Review rules:
// docs/drone-programs.md.

import { readFileSync } from "node:fs";
import { DRONES, validateDrones } from "../lib/drone-programs";

/** Atlas "State|Agency" → our operator code. */
export const ATLAS_NAMES: Readonly<Record<string, string>> = {
  "WA|Washington State Patrol": "WSP",
  "WA|King County Sheriff's Office": "KCSO",
  "WA|Snohomish County Sheriff's Department": "Snohomish SO",
  "WA|Snohomish County Sheriff's Office": "Snohomish SO",
  "WA|Spokane County Sheriff's Office": "Spokane SO",
  "WA|Chelan County Sheriff's Office": "Chelan SO",
  "WA|Pierce County Sheriff's Department": "Pierce SO",
  "WA|Pierce County Sheriff's Office": "Pierce SO",
  "OR|Portland Police Bureau": "Portland PB",
  "OR|Oregon State Police": "OSP",
  "OR|Multnomah County Sheriff's Office": "Multnomah SO",
  "OR|Clackamas County Sheriff's Office": "Clackamas SO",
  "OR|Washington County Sheriff's Office": "Washington Co SO",
  "OR|Hood River County Sheriff's Office": "Hood River SO",
  "ID|Kootenai County Sheriff's Office": "Kootenai RAS",
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(f);
      f = "";
    } else if (c === "\n") {
      row.push(f.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      f = "";
    } else f += c;
  }
  if (f || row.length) rows.push([...row, f]);
  return rows;
}

function main(): void {
  const problems = validateDrones(DRONES);
  for (const p of problems) console.error(p);
  console.log(`${DRONES.agencies.length} agencies on file, ${problems.length} problems`);

  const i = process.argv.indexOf("--atlas");
  if (i >= 0) {
    const rows = parseCsv(readFileSync(process.argv[i + 1]!, "utf8"));
    const h = rows[0] ?? [];
    const col = (n: string) => h.indexOf(n);
    for (const r of rows.slice(1)) {
      if (!/drone/i.test(r[col("Technology")] ?? "")) continue;
      const code = ATLAS_NAMES[`${r[col("State")]}|${r[col("Agency")]}`];
      if (!code) continue;
      const have = DRONES.agencies.find((a) => a.code === code);
      const id = r[col("AOSNUMBER")];
      const mark = have?.atlas === id ? "on file" : have ? `on file as ${have.atlas ?? "non-Atlas"}` : "NEW";
      console.log(`${code.padEnd(18)} ${id} ${mark}: ${r[col("Summary")]}`);
    }
  }
  process.exit(problems.length ? 1 : 0);
}

main();
