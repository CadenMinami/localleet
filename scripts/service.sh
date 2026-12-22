#!/bin/sh
# Runs the leetlocal server in the background on this Mac, without a terminal.
#
# It uses launchd, the part of macOS that starts background programs. A small
# settings file (a "launch agent") tells launchd to start the server when you log
# in and to start it again if it ever stops.
#
#   scripts/service.sh install     start now, and at every login
#   scripts/service.sh uninstall   stop it and remove the launch agent
#   scripts/service.sh status      say whether it is running
set -eu

LABEL="com.leetlocal.server"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
LOG_DIR="$HOME/.leetlocal"
# "gui/<your user number>" is launchd's name for "this logged-in user's programs".
DOMAIN="gui/$(id -u)"

install() {
  [ -x "$REPO/.venv/bin/uvicorn" ] || { echo "Run 'make setup' first: $REPO/.venv is missing." >&2; exit 1; }
  [ -f "$REPO/web/dist/index.html" ] || { echo "Run 'make build' first: the web app isn't built." >&2; exit 1; }
  mkdir -p "$HOME/Library/LaunchAgents" "$LOG_DIR"
  cat > "$PLIST" <<PLIST_END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <!-- The name launchd knows this program by. -->
  <key>Label</key><string>$LABEL</string>
  <!-- The same command as 'make serve'. caffeinate -s keeps the Mac awake while it is plugged in. -->
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string><string>-s</string>
    <string>$REPO/.venv/bin/uvicorn</string>
    <string>--factory</string><string>leetlocal_server.app:create_default_app</string>
    <string>--app-dir</string><string>$REPO/server</string>
    <string>--host</string><string>127.0.0.1</string>
    <string>--port</string><string>8000</string>
  </array>
  <key>WorkingDirectory</key><string>$REPO</string>
  <!-- Start at login, and start again if it stops. -->
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <!-- Everything the server prints goes here. -->
  <key>StandardOutPath</key><string>$LOG_DIR/server.log</string>
  <key>StandardErrorPath</key><string>$LOG_DIR/server.log</string>
</dict>
</plist>
PLIST_END
  # Remove an older copy first, so installing twice is safe.
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  launchctl bootstrap "$DOMAIN" "$PLIST"
  echo "leetlocal now runs in the background on http://localhost:8000 (log: $LOG_DIR/server.log)."
}

uninstall() {
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "leetlocal no longer runs in the background."
}

status() {
  if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
    echo "Installed. Server answers: $(curl -s -m 3 http://127.0.0.1:8000/api/health || echo 'no')"
  else
    echo "Not installed."
  fi
}

case "${1:-}" in
  install) install ;;
  uninstall) uninstall ;;
  status) status ;;
  *) echo "usage: $0 install|uninstall|status" >&2; exit 2 ;;
esac
