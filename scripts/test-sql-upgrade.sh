#!/usr/bin/env bash
# Upgrade test: the schema as it is on main (production) with some data in it, then this branch's schema
# on top. Checks that nothing existing changes except what the migration means to change.
# MIGRATIONS=1 applies the migration files that go to production instead of the full schema.
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
DIR=$(mktemp -d)
trap '"$PGBIN/pg_ctl" -D "$DIR/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
chown -R postgres "$DIR" 2>/dev/null || true
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
as_pg "$PGBIN/initdb -D $DIR/data -A trust -U postgres >/dev/null"
as_pg "$PGBIN/pg_ctl -D $DIR/data -o '-k $DIR -p 5498 -c listen_addresses=' -l $DIR/log start -w >/dev/null"
PSQL="psql -h $DIR -p 5498 -U postgres -q -v ON_ERROR_STOP=1 -d t"
apply_new() {
  if [ "${MIGRATIONS:-}" = 1 ]; then
    for f in ${MIGRATION_FILES:-supabase/migrations/2026-12-16-privacy.sql supabase/migrations/2026-12-17-finance.sql supabase/migrations/2026-12-17-planner.sql supabase/migrations/2026-12-17-future.sql supabase/migrations/2026-12-17-decisions.sql supabase/migrations/2026-12-17-memories.sql supabase/migrations/2026-12-17-together.sql supabase/migrations/2026-12-17-leaving.sql supabase/migrations/2026-12-18-activity.sql supabase/migrations/2026-12-19-chat.sql supabase/migrations/2026-12-20-companion.sql supabase/migrations/2026-12-21-beta.sql supabase/migrations/2026-12-22-sea-turns.sql supabase/migrations/2026-12-23-beta-guards.sql}; do $PSQL -f "$f"; done
  else
    $PSQL -f supabase/schema.sql
  fi
}
psql -h $DIR -p 5498 -U postgres -q -c 'create database t'
# The base is production before the Life Together rollout (2026-12-16): the checks below follow every migration since.
git show "${BASE_REF:-494882d}:supabase/schema.sql" > "$DIR/old.sql"
$PSQL -f supabase/test/stubs.sql
$PSQL -f "$DIR/old.sql"
$PSQL <<'SQL'
insert into auth.users values ('11111111-1111-1111-1111-111111111111', '{"name":"Alex"}'), ('22222222-2222-2222-2222-222222222222', '{"name":"Sam"}');
insert into public.crews (id, name, invite_code) values ('cccccccc-0000-0000-0000-000000000001', 'Love City', 'ABCDEFGH');
update public.profiles set crew_id = 'cccccccc-0000-0000-0000-000000000001';
update public.profiles set share_location = true, lat = 40.74113, lng = -73.98972 where name = 'Alex';
insert into public.money_entries (crew_id, user_id, kind, amount, day, note)
  select 'cccccccc-0000-0000-0000-000000000001', id, 'made', 1234.56, '2026-12-01', 'pay' from public.profiles;
insert into public.places (crew_id, user_id, name, kind, lat, lng)
  values ('cccccccc-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Gym', 'gym', 40.7, -74);
insert into public.savings_snapshots (crew_id, user_id, owner, day, balance)
  values ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', null, '2026-12-01', 12500);
update public.crews set monthly_goal = 1500, savings_goal = 20000, savings_goal_label = 'Japan trip';
create table fp_before as
  select 'money' t, md5(string_agg((m.id, m.crew_id, m.user_id, m.day, m.kind, m.amount, m.category, m.note, m.created_at)::text, '|' order by id)) h from public.money_entries m
  union all select 'savings', md5(string_agg(s::text, '|' order by id)) from public.savings_snapshots s
  union all select 'places', md5(string_agg(p::text, '|' order by id)) from public.places p
  union all select 'crews', md5(string_agg(c::text, '|' order by id)) from public.crews c;
SQL
apply_new
$PSQL <<'SQL'
do $$ begin
  assert (select location_level = 'city' and not share_location and not location_chosen from public.profiles where name = 'Alex'),
    'someone who shared is not moved to precise: switched off and asked in the app';
  assert (select lat is null and lng is null from public.profiles where name = 'Alex'), 'and their last point is not shown any more';
  assert (select location_level = 'city' and not location_chosen from public.profiles where name = 'Sam'), 'someone who did not share stays off and is asked too';
  assert not exists (select 1 from public.money_entries where private), 'old money entries stay visible to the partner';
  assert (select count(*) from public.activity) = 0, 'the upgrade writes no feed lines';
  assert (select count(*) from public.chat_messages) = 0 and (select count(*) from public.chat_reads) = 0, 'the upgrade writes no chat';
  assert (select count(*) from public.v_threads) = 0 and (select count(*) from public.v_settings) = 0, 'the upgrade turns V on for nobody';
  assert not exists (select 1 from public.events where invite is not null), 'old plans are not invitations';
  assert (select count(*) from public.money_entries) = 2 and (select sum(amount) from public.money_entries) = 2469.12, 'money untouched';
end $$;
create temp table fp_after as
  select 'money' t, md5(string_agg((m.id, m.crew_id, m.user_id, m.day, m.kind, m.amount, m.category, m.note, m.created_at)::text, '|' order by id)) h from public.money_entries m
  union all select 'savings', md5(string_agg(s::text, '|' order by id)) from public.savings_snapshots s
  union all select 'places', md5(string_agg(p::text, '|' order by id)) from public.places p;
do $$ begin
  assert (select count(*) from fp_after a join fp_before b using (t) where a.h = b.h) = 3, 'money, savings and places identical byte for byte';
  assert not exists (select 1 from public.money_entries where scope <> 'personal' or recurring_id is not null), 'old entries are personal, no bill';
  assert (select count(*) from public.savings_goals) = 1, 'the old savings goal moved into the list';
  assert (select title = 'Japan trip' and target = 20000 and tracks = 'total' and owner is null from public.savings_goals), 'with its name, amount, and all savings';
  assert (select monthly_goal = 1500 and savings_goal = 20000 from public.crews), 'the old columns stay for older app versions';
end $$;
delete from public.savings_goals;
SQL
apply_new
$PSQL <<'SQL'
do $$ begin
  assert (select count(*) from public.savings_goals) = 0, 'a deleted moved goal does not come back on the next run';
end $$;
select 'UPGRADE TEST PASSED' as result;
SQL
