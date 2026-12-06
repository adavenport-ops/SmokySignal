#!/bin/bash
# Install the Friday weekend push job on helm (macOS launchd).
# Usage (on helm, from the repo): ./scripts/helm-weekend/install.sh
# Needs ~/.config/smokysignal/cron-secret (written by helm-pinger/install.sh).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
LABEL="app.smokysignal.weekend"
BIN="$HOME/.local/bin/smokysignal-weekend.sh"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
[ -r "$HOME/.config/smokysignal/cron-secret" ] || { echo "missing ~/.config/smokysignal/cron-secret; run helm-pinger/install.sh first"; exit 1; }
mkdir -p "$HOME/.local/bin" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
install -m 0755 "$DIR/run.sh" "$BIN"
cat >"$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$BIN</string></array>
  <key>StartCalendarInterval</key><dict>
    <key>Weekday</key><integer>5</integer>
    <key>Hour</key><integer>18</integer>
    <key>Minute</key><integer>2</integer>
  </dict>
</dict></plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed $LABEL (Fridays 18:02 local). Log: ~/Library/Logs/smokysignal-weekend.log"
echo "Uninstall: launchctl bootout gui/\$(id -u)/$LABEL && rm $PLIST"
