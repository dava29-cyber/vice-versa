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
