#!/usr/bin/env bash
#
# Re-seed the public demo so its "today" is actually today.
#
# The seed generates 60 days of history ending on the JST date it runs, so a
# demo left alone shows an empty dashboard from the next midnight onward —
# every 本日 figure reads zero and the site looks broken to a first-time
# visitor. Re-running nightly keeps the front page populated.
#
# It also makes the demo self-healing: anyone can log in with the published
# credentials and change data, and the next run puts it back.
#
# DESTRUCTIVE: drops and regenerates every row. Safe here because the database
# holds nothing but generated demo data — do not point this at real data.
#
# Enable (runs 03:10 JST daily, after the JST date has rolled over):
#   (crontab -l 2>/dev/null; echo "10 3 * * * /home/sunhawk/Development/fyagri-system/scripts/refresh-demo.sh >> /home/sunhawk/.pm2/logs/fyagri-reseed.log 2>&1") | crontab -
#
# Disable:
#   crontab -l | grep -v refresh-demo.sh | crontab -

set -euo pipefail

APP_DIR="/home/sunhawk/Development/fyagri-system"
cd "$APP_DIR"

# cron runs with a bare environment; nvm's node is not on the default PATH.
export PATH="/home/sunhawk/.nvm/versions/node/v22.22.3/bin:$PATH"

echo "=== $(date '+%Y-%m-%d %H:%M:%S %Z') refreshing demo data ==="

# Production connection string and secret live here, not in .env.
set -a
# shellcheck disable=SC1091
. ./.env.production.local
set +a

# Wait for Postgres — on a reboot cron may fire before postgresql@16-main is up.
for i in $(seq 1 30); do
  if pg_isready -h 127.0.0.1 -p 5432 -U fyagri -d fyagri >/dev/null 2>&1; then break; fi
  [ "$i" -eq 30 ] && { echo "postgres not ready after 30s, aborting"; exit 1; }
  sleep 1
done

npx tsx prisma/seed.ts

# Server components cache aggressively per-request only, but restarting keeps
# any in-process Prisma state aligned with the rebuilt dataset.
pm2 restart fyagri-demo --update-env >/dev/null

echo "=== done ==="
