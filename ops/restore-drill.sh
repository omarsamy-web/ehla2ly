#!/usr/bin/env bash
# Restore drill: proves a backup can be restored into an EMPTY database and the data matches.
# Usage: DATABASE_URL=postgres://user:pw@host/db ADMIN_URL=postgres://user:pw@host/postgres ops/restore-drill.sh
# It creates a scratch database, restores the newest backup of DATABASE_URL into it, compares row counts, drops it.
set -euo pipefail
: "${DATABASE_URL:?}"; : "${ADMIN_URL:?ADMIN_URL (connection to the postgres maintenance db) is required}"
dir="$(mktemp -d)"; scratch="restore_drill_$$"
trap 'psql "$ADMIN_URL" -qc "DROP DATABASE IF EXISTS $scratch" >/dev/null; rm -rf "$dir"' EXIT
file="$("$(dirname "$0")/backup.sh" "$dir")"
psql "$ADMIN_URL" -qc "CREATE DATABASE $scratch"
scratch_url="$(echo "$ADMIN_URL" | sed -E "s#/[^/?]+(\?|$)#/$scratch\1#")"
start=$(date +%s)
pg_restore --no-owner --dbname="$scratch_url" "$file"
secs=$(( $(date +%s) - start ))
fail=0
for t in users shops barbers services bookings payments reviews credit_ledger audit_log; do
  a=$(psql "$DATABASE_URL" -Atc "SELECT count(*) FROM $t"); b=$(psql "$scratch_url" -Atc "SELECT count(*) FROM $t")
  printf '%-14s source=%s restored=%s\n' "$t" "$a" "$b"; [ "$a" = "$b" ] || fail=1
done
# the schema must still enforce the no-double-booking rule after a restore
psql "$scratch_url" -Atc "SELECT count(*) FROM pg_constraint WHERE conname='no_overlap'" | grep -qx 1 || { echo "no_overlap constraint missing"; fail=1; }
[ "$fail" = 0 ] && echo "RESTORE DRILL PASSED (restore took ${secs}s, backup $(du -h "$file" | cut -f1))" || { echo "RESTORE DRILL FAILED"; exit 1; }
