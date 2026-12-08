#!/usr/bin/env bash
# Nightly database dump. Keeps 14 daily and 4 weekly copies on the server, and copies them off the
# machine when an rclone remote named "offsite" exists (set one up with `rclone config`, for example
# OCI Object Storage through its S3-compatible endpoint, or Backblaze B2).
# Restore: gunzip -c FILE.sql.gz | docker compose exec -T db psql -U monify -d monify
set -euo pipefail
cd /srv/monify
dir=backups
stamp=$(date -u +%Y-%m-%d)
file="$dir/monify-$stamp.sql.gz"

docker compose exec -T db pg_dump -U monify -d monify --no-owner | gzip -9 > "$file.tmp"
mv "$file.tmp" "$file"
# Sundays also make a weekly copy.
[ "$(date -u +%u)" = 7 ] && cp "$file" "$dir/weekly-$stamp.sql.gz"

ls -1t $dir/monify-*.sql.gz 2>/dev/null | tail -n +15 | xargs -r rm --
ls -1t $dir/weekly-*.sql.gz 2>/dev/null | tail -n +5 | xargs -r rm --

if rclone listremotes 2>/dev/null | grep -q '^offsite:'; then
  rclone sync "$dir" offsite:monify-backups --include '*.sql.gz'
fi
# Optional: ping a dead-man's switch (healthchecks.io) so a missed backup sends an alert.
[ -n "${BACKUP_PING_URL:-}" ] && curl -fsS -m 10 "$BACKUP_PING_URL" >/dev/null || true
echo "$(date -u) backup ok: $file ($(du -h "$file" | cut -f1))"
