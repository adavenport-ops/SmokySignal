#!/bin/bash
# Install the nightly archive reconcile as a launchd agent on helm (macOS).
# Usage (on helm, from the repo):  ./scripts/helm-reconcile/install.sh
# Reads prod KV creds from $KV_REST_API_URL / $KV_REST_API_TOKEN, or prompts
# (input hidden). Runs nightly at 00:20 local (08:20 UTC in winter, 07:20
# in summer), ahead of the 09:15 UTC rollup cron.
# Dry run first:  SS_RECONCILE_DRY=1 ~/.local/bin/smokysignal-reconcile.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
LABEL="app.smokysignal.reconcile"
BIN="$HOME/.local/bin/smokysignal-reconcile.sh"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
ENV_FILE="$HOME/.config/smokysignal/kv-prod.env"
mkdir -p "$HOME/.config/smokysignal" "$HOME/.local/bin" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
if [ ! -r "$ENV_FILE" ]; then
  if [ -z "${KV_REST_API_URL:-}" ]; then read -rp "KV_REST_API_URL (Production, from Vercel): " KV_REST_API_URL; fi
  if [ -z "${KV_REST_API_TOKEN:-}" ]; then read -rsp "KV_REST_API_TOKEN (Production): " KV_REST_API_TOKEN; echo; fi
  umask 077
  printf 'KV_REST_API_URL=%s\nKV_REST_API_TOKEN=%s\n' "$KV_REST_API_URL" "$KV_REST_API_TOKEN" >"$ENV_FILE"
fi
install -m 0755 "$DIR/run.sh" "$BIN"
cat >"$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$BIN</string></array>
  <key>EnvironmentVariables</key><dict><key>SS_REPO</key><string>$(cd "$DIR/../.." && pwd)</string></dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>0</integer><key>Minute</key><integer>20</integer></dict>
</dict></plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed. Dry run now: SS_RECONCILE_DRY=1 $BIN && tail -n 5 ~/Library/Logs/smokysignal-reconcile.log"
echo "Uninstall: launchctl bootout gui/\$(id -u)/$LABEL && rm $PLIST"
