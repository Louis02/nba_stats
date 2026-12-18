#!/bin/zsh
# Double-click to start the app. The Mac then keeps it running, and starts it again at every login,
# until "Stop NBA Stats.command" is double-clicked.
cd "${0:A:h}"
port=8230
# Kept out of the app's folder, so that folder holds only the app's own code.
support=~/"Library/Application Support/NBA Stats"
tools=$support/venv
service=nba-stats
agent=~/Library/LaunchAgents/$service.plist

# Stop any copy that is already running, because only one can use the port.
launchctl bootout gui/$UID/$service 2>/dev/null
while launchctl print gui/$UID/$service &>/dev/null; do sleep 0.2; done
while running=$(lsof -ti tcp:$port -sTCP:LISTEN); do
  kill ${(f)running}
  sleep 0.2
done

# First run, or the app's requirements changed: install what it needs.
if [[ ! -e $tools/ready || requirements.txt -nt $tools/ready ]]; then
  echo "Setting up. This takes about a minute..."
  python3 -m venv $tools && $tools/bin/pip install -q -r requirements.txt && touch $tools/ready || exit 1
fi

# Hand the app to macOS. "caffeinate -s" keeps the Mac awake while it is plugged in (the screen still
# turns off), because a sleeping Mac can't answer the phone.
mkdir -p ${agent:h}
cat > $agent <<END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$service</string>
  <key>ProgramArguments</key>
  <array><string>/usr/bin/caffeinate</string><string>-s</string><string>$tools/bin/python</string><string>app.py</string></array>
  <key>WorkingDirectory</key><string>$PWD</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>$support/app.log</string>
</dict>
</plist>
END
rm -f $support/app.log
launchctl bootstrap gui/$UID $agent || exit 1

until nc -z localhost $port 2>/dev/null; do sleep 0.2; done
open "http://localhost:$port"
echo "NBA Stats is running. You can close this window."
echo "On your phone (same Wi-Fi): http://$(scutil --get LocalHostName).local:$port"
