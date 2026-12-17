#!/usr/bin/env bash
# Runs supabase/schema.sql against a throwaway local Postgres with Supabase stand-ins, then the RLS tests.
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
DIR=$(mktemp -d)
trap '"$PGBIN/pg_ctl" -D "$DIR/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
chown -R postgres "$DIR" 2>/dev/null || true
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
as_pg "$PGBIN/initdb -D $DIR/data -A trust -U postgres >/dev/null"
as_pg "$PGBIN/pg_ctl -D $DIR/data -o '-k $DIR -p 5499 -c listen_addresses=' -l $DIR/log start -w >/dev/null"
PSQL="psql -h $DIR -p 5499 -U postgres -q -v ON_ERROR_STOP=1"
$PSQL -c 'create database t' 
$PSQL -d t -f supabase/test/stubs.sql
$PSQL -d t -f supabase/schema.sql
$PSQL -d t -f supabase/schema.sql   # must be re-runnable
$PSQL -d t -f supabase/test/test.sql
# Isolation between couples: a fresh database with what test.sql writes before its "leaving" part (which deletes
# it), then a second couple, a person with no couple and an anonymous visitor attack all of it.
$PSQL -c 'create database iso'
$PSQL -d iso -f supabase/test/stubs.sql
$PSQL -d iso -f supabase/schema.sql
sed '/^-- ── privacy: leaving/,$d' supabase/test/test.sql > "$DIR/seed.sql"
grep -q 'privacy: leaving' supabase/test/test.sql || { echo 'test.sql lost its "leaving" marker: fix the split above'; exit 1; }
$PSQL -d iso -f "$DIR/seed.sql" > /dev/null
$PSQL -d iso -f supabase/test/isolation.sql | sed -n '/isolation findings/,$p'
# The closed beta: invites, the couple cap, V's ceilings, leaving a couple. A fresh database, the beta switched on.
$PSQL -c 'create database beta'
$PSQL -d beta -f supabase/test/stubs.sql
$PSQL -d beta -f supabase/schema.sql
$PSQL -d beta -f supabase/test/beta.sql
