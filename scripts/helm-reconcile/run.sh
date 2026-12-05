#!/bin/bash
# SmokySignal nightly archive reconcile (B28). launchd runs this once a
# night on helm, before the 09:15 UTC rollup cron. Folds adsb.lol's daily
# archive into the stored tracks for the last two closed UTC days (the
# second catches an archive that was published late), then drops those
# days from rollup:index so the cron rebuilds them.
#
# Prod KV creds live in ~/.config/smokysignal/kv-prod.env (0600):
#   KV_REST_API_URL=...
#   KV_REST_API_TOKEN=...
# Needs gh (signed in), curl, tar, node. Streams ~3.5 GB per day.
set -u
REPO="${SS_REPO:-$HOME/Dev/SmokySignal}"
ENV_FILE="$HOME/.config/smokysignal/kv-prod.env"
LOG="$HOME/Library/Logs/smokysignal-reconcile.log"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
log() { echo "$(date -u +%FT%TZ) $*" >>"$LOG"; }
[ -r "$ENV_FILE" ] || { log "missing $ENV_FILE"; exit 1; }
[ -d "$REPO" ] || { log "missing repo $REPO"; exit 1; }
set -a; . "$ENV_FILE"; set +a
FROM=$(date -u -v-2d +%F 2>/dev/null || date -u -d '2 days ago' +%F)
TO=$(date -u -v-1d +%F 2>/dev/null || date -u -d 'yesterday' +%F)
DRY="${SS_RECONCILE_DRY:-}"
cd "$REPO" || exit 1
log "start $FROM..$TO${DRY:+ (dry run)}"
if [ -n "$DRY" ]; then
  npx --yes tsx scripts/backfill-adsblol.ts --from "$FROM" --to "$TO" --reconcile >>"$LOG" 2>&1
else
  npx --yes tsx scripts/backfill-adsblol.ts --from "$FROM" --to "$TO" --reconcile --write >>"$LOG" 2>&1
fi
log "done exit=$?"
# Keep the log bounded.
if [ "$(wc -l <"$LOG")" -gt 2000 ]; then tail -n 1000 "$LOG" >"$LOG.tmp" && mv "$LOG.tmp" "$LOG"; fi
