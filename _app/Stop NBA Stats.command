#!/bin/zsh
# Double-click to stop the app and keep it from starting at login. "Start NBA Stats.command" turns it back on.
service=nba-stats
launchctl bootout gui/$UID/$service 2>/dev/null
rm -f ~/Library/LaunchAgents/$service.plist
echo "NBA Stats is stopped. You can close this window."
