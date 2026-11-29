#!/usr/bin/env bash
# Logical backup of the Ehlaqly database. Usage: DATABASE_URL=postgres://... ops/backup.sh [output-dir]
# Run it from cron or a scheduler at least daily, copy the file off the server, and keep 14+ days.
# A managed Postgres with point-in-time recovery is better than this script; use both until PITR is proven.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
out="${1:-./backups}"; mkdir -p "$out"
file="$out/ehla2ly-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" --file="$file"
pg_restore --list "$file" >/dev/null   # the file must at least be readable
echo "$file"
