#!/usr/bin/env bash
# One-time: add the auto-deploy cron line (safe to run again).
#   Turn off later with:  crontab -l | grep -v askforbooking/deploy/auto-deploy.sh | crontab -
set -euo pipefail
LINE="*/5 * * * * /opt/askforbooking/deploy/auto-deploy.sh >> /var/log/afb-autodeploy.log 2>&1"
chmod +x /opt/askforbooking/deploy/*.sh
if crontab -l 2>/dev/null | grep -q askforbooking/deploy/auto-deploy.sh; then
  echo "Auto-deploy already enabled."
else
  (crontab -l 2>/dev/null; echo "$LINE") | crontab -
  echo "Auto-deploy enabled: GitHub main is checked every 5 minutes. Log: /var/log/afb-autodeploy.log"
fi
