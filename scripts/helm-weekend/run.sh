#!/bin/bash
# SmokySignal Friday weekend push (B55). launchd runs this at 18:00 local
# (Pacific) on Fridays, and on wake if the Mac slept through it. Repeats
# while the route reports remaining sends; the route itself refuses
# outside Friday 18:00-21:00 PT and never sends twice for one Friday.
# Secret: ~/.config/smokysignal/cron-secret (shared with the pinger).
set -u
SECRET_FILE="$HOME/.config/smokysignal/cron-secret"
URL="${SS_WEEKEND_URL:-https://www.smokysignal.app/api/cron/weekend-push}"
LOG="$HOME/Library/Logs/smokysignal-weekend.log"
[ -r "$SECRET_FILE" ] || { echo "$(date -u +%FT%TZ) missing $SECRET_FILE" >>"$LOG"; exit 1; }
SECRET=$(tr -d '\n' <"$SECRET_FILE")
for i in 1 2 3 4 5; do
  OUT=$(curl -sS -m 70 -H "Authorization: Bearer $SECRET" "$URL" 2>&1)
  echo "$(date -u +%FT%TZ) try=$i $OUT" >>"$LOG"
  echo "$OUT" | grep -q '"remaining":[1-9]' || break
  sleep 5
done
