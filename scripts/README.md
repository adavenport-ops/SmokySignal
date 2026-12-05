# scripts/

Operator scripts. Each one expects `.env.local` to be populated
(`npm run env:pull` handles that on a fresh clone).

| Script | Purpose | Idempotent? |
|---|---|---|
| `gen-icons.mjs` | (Legacy) regenerate icons from the brand kit. The current canonical assets live in `design/` and ship via `public/icons/` — generally don't touch this unless you're regenerating from a glyph change. | N/A |

## Nightly archive reconcile (B28)

`scripts/helm-reconcile/install.sh` on helm installs a launchd job that runs
`backfill-adsblol.ts --reconcile --write` for the last two closed UTC days at
00:20 local. It fills gaps in stored tracks from adsb.lol's public archive
(live points stay; archive points within 15 s of one are dropped, see
`lib/archive-reconcile.ts`), swaps each changed day in with `RENAME`, and
drops the day from `rollup:index` so the 09:15 UTC rollup cron rebuilds it.
Dry run: `SS_RECONCILE_DRY=1 ~/.local/bin/smokysignal-reconcile.sh`. Log:
`~/Library/Logs/smokysignal-reconcile.log`.
