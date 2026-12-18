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

# Exercise a real upgrade and two separate transactions competing for the last place.
$PSQL -c 'create database guards'
PSQL="$PSQL -d guards"
$PSQL -f supabase/test/stubs.sql
git show e391cbb8ad61a5caad62d939323c22dd4963a201:supabase/schema.sql | $PSQL
$PSQL -f supabase/test/legacy.sql
$PSQL -f supabase/migrations/2026-12-21-beta.sql
$PSQL -f supabase/migrations/2026-12-22-sea-turns.sql
$PSQL -f supabase/migrations/2026-12-23-beta-guards.sql
$PSQL -f supabase/test/guards.sql
# Hold the first transaction open until the second waits on its lock or exits.
mkfifo "$DIR/release"
$PSQL <<SQL &
begin;
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000004';
select id from public.create_crew('New city',current_date,'TEST004');
\! touch "$DIR/ready"
\! cat "$DIR/release"
commit;
SQL
first=$!
for i in {1..100}; do if test -f "$DIR/ready"; then break; fi; sleep 0.05; done
test -f "$DIR/ready"
PGAPPNAME=beta_contender $PSQL >"$DIR/second" 2>&1 <<'SQL' &
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000005';
select id from public.create_crew('Over cap',current_date,'TEST005');
SQL
second=$!
for i in {1..100}; do
  if ! kill -0 "$second" 2>/dev/null || [ "$($PSQL -Atc "select count(*) from pg_stat_activity where application_name='beta_contender' and wait_event_type='Lock'")" = 1 ]; then break; fi
  sleep 0.05
done
echo >"$DIR/release"
wait "$first"
if wait "$second"; then echo 'Two codes claimed one place'; exit 1; fi
grep -q beta_full "$DIR/second" || { cat "$DIR/second"; exit 1; }
$PSQL -f supabase/migrations/2026-12-23-beta-guards.sql
$PSQL <<'SQL'
do $$ begin
  assert (select count(*) = 2 from public.crews), 'capacity exceeded';
  assert (select uses = 0 from public.beta_codes where code = 'TEST005'), 'loser spent code';
  assert (select public.vv_joinable(invite_code) is not null from public.crews where name = 'New city'), 'rerun locked a valid invite';
end $$;
select 'LEGACY AND CONCURRENCY TESTS PASSED';
SQL
