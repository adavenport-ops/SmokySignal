// Validate data/announced-patrols.json (B60) and list what /weekend and
// home show today. Writes nothing.
//
//   npm run patrols:check

import raw from "../data/announced-patrols.json";
import { patrolWhen, patrolWhere, upcomingPatrols, validateAnnouncedPatrols } from "../lib/announced-patrols";
import { ptParts } from "../lib/rollup-core";

const errs = validateAnnouncedPatrols(raw);
if (errs.length) {
  for (const e of errs) console.error(`x ${e}`);
  process.exit(1);
}
const today = ptParts(Date.now()).date;
const live = upcomingPatrols(today);
console.log(`ok ${(raw as { patrols: unknown[] }).patrols.length} entries; ${live.length} in the next 7 days from ${today}`);
for (const p of live) console.log(`  ${patrolWhen(p, today)} · ${p.title} · ${patrolWhere(p)}${p.aircraft ? " · aircraft named" : ""}`);
