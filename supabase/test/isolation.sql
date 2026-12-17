-- Cross-couple isolation: a full attack by a second couple, a person with no couple and an anonymous visitor
-- on everything the first part of test.sql wrote. It walks the catalog, so a new table is covered without
-- touching this file. Run by scripts/test-sql.sh on a fresh database: stubs, schema, test.sql up to the
-- "leaving" section (which deletes the data), then this file.
--
-- "Foreign" = every couple and person except the attacker's own. For each table:
--   read    no row the attacker can see mentions a foreign couple or person
--   change  update / delete as the attacker leaves every foreign row byte-for-byte the same (md5 at the end)
--   plant   a copy of a real foreign row, inserted as the attacker, is refused
--   point   a row in the attacker's own couple that points at foreign objects: accepted ones are listed for
--           review (not a leak by itself), then the read check runs again to catch triggers that copy data
-- plus the server functions called with foreign ids, the photo folders and the chat broadcast channel.
\set ON_ERROR_STOP on
reset role;
select set_config('request.jwt.claim.sub', '', false);

insert into auth.users values
 ('b1000000-0000-0000-0000-000000000001', '{"name":"Bea"}'),
 ('b2000000-0000-0000-0000-000000000002', '{"name":"Ben"}'),
 ('c1000000-0000-0000-0000-000000000003', '{"name":"Solo"}');
set role authenticated;
select set_config('request.jwt.claim.sub', 'b1000000-0000-0000-0000-000000000001', false);
create temp table b_crew as select id, invite_code from public.create_crew('Attackers', '2025-01-01');
reset role;
grant select on b_crew to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', 'b2000000-0000-0000-0000-000000000002', false);
select public.join_crew((select invite_code from b_crew));
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin assert (select count(*) from public.profiles where crew_id = (select id from b_crew)) = 2, 'the attacking couple is a real couple of two'; end $$;

-- ── what test.sql leaves empty, written by the first couple the way the app writes it ──
create temp table a as select p.crew_id as crew from public.profiles p where p.id = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select crew from a) is not null and (select count(*) from public.profiles where crew_id = (select crew from a)) = 2,
  'the first couple is still together'; end $$;
grant select on a to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.chat_messages (crew_id, sender, body) values ((select crew from a), auth.uid(), 'a private message');
insert into public.chat_reactions (message_id, user_id, crew_id, emoji)
  select id, auth.uid(), crew_id, '❤️' from public.chat_messages where body = 'a private message';
select public.chat_mark_read(now());
insert into public.future_goals (crew_id, created_by, title) values ((select crew from a), auth.uid(), 'Move to Brooklyn');
insert into public.memories (crew_id, created_by, title, day, photos) values ((select crew from a), auth.uid(), 'First date', '2024-02-14', '{}');
insert into public.notification_prefs (user_id, quiet) values (auth.uid(), true) on conflict (user_id) do update set quiet = true;
create temp table a_dec as select id from public.decisions where crew_id = (select crew from a) limit 1;
insert into public.decision_options (crew_id, decision_id, created_by, title)
  select (select crew from a), id, auth.uid(), 'Option A' from a_dec;
insert into public.decision_answers (crew_id, decision_id, user_id, priorities)
  select (select crew from a), id, auth.uid(), 'private thoughts' from a_dec;
insert into public.v_settings (user_id, enabled, consent_at) values (auth.uid(), true, now())
  on conflict (user_id) do update set enabled = true;
insert into public.v_threads (kind, owner) values ('personal', auth.uid());
insert into public.v_messages (thread_id, role, author, body, to_v)
  select id, 'user', auth.uid(), 'my private question to V', false from public.v_threads where owner = auth.uid() limit 1;
insert into public.v_shared_consent (crew_id, user_id) values ((select crew from a), auth.uid());
insert into public.v_crew (crew_id, look) values ((select crew from a), '{}') on conflict (crew_id) do nothing;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
insert into public.v_shared_consent (crew_id, user_id) values ((select crew from a), auth.uid());
insert into public.v_threads (kind, crew_id) values ('shared', (select crew from a));
insert into public.v_messages (thread_id, role, author, body, to_v)
  select id, 'user', auth.uid(), '@V our shared question', true from public.v_threads where kind = 'shared' limit 1;
reset role;
select set_config('request.jwt.claim.sub', '', false);
-- written only by the server: V's lines, reminders, usage and rate counters
insert into public.v_messages (thread_id, role, body)
  select id, 'v', 'V answers privately' from public.v_threads where owner = '11111111-1111-1111-1111-111111111111' limit 1;
insert into public.v_reminders (user_id, text, due_at) values ('11111111-1111-1111-1111-111111111111', 'Call mom', now() + interval '1 day');
insert into public.v_usage (crew_key, month, spent_micro, requests) values ((select crew from a), date_trunc('month', now()), 1000, 3);
insert into public.v_rate (user_id, day, requests) values ('11111111-1111-1111-1111-111111111111', current_date, 3);

-- ── what belongs to someone else ──
create temp table mine (id uuid primary key);
insert into mine values ('b1000000-0000-0000-0000-000000000001'), ('b2000000-0000-0000-0000-000000000002'),
  ('c1000000-0000-0000-0000-000000000003'), ((select id from b_crew));
create temp table fids as
  select id::text as id from public.crews where id not in (select id from mine)
  union select id::text from auth.users where id not in (select id from mine)
  -- V's own lines carry only the thread: the thread ids count as foreign too
  union select id::text from public.v_threads where owner not in (select id from mine) or crew_id not in (select id from mine);
do $$ begin assert (select count(*) from fids) >= 3, 'test.sql left foreign couples and people to attack'; end $$;

create temp table tbls as
  select c.oid::regclass as t, n.nspname as s, c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind = 'r' and n.nspname in ('public', 'storage', 'realtime', 'auth');
create temp table findings (kind text, tbl text, detail text);
-- a message on the first couple's broadcast channel, to try to read
insert into realtime.messages (topic, payload)
  select 'chat:' || id, '{"typing":true}' from public.crews where id::text in (select id from fids) limit 1;
grant select on fids, tbls, mine to authenticated, anon;
grant select, insert on findings to authenticated, anon;

-- rows that mention a foreign couple or person, as one fingerprint per table
create function pg_temp.foreign_md5() returns table (t text, n bigint, h text) language plpgsql as $$
declare r record;
begin
  for r in select * from pg_temp.tbls loop
    return query execute format(
      'select %L::text, count(*), md5(coalesce(string_agg(x, %L order by x), %L)) from (select row_to_json(z)::text x from %s z) q
        where exists (select 1 from pg_temp.fids f where position(f.id in q.x) > 0)', r.t, '|', '', r.t);
  end loop;
end $$;
create temp table before as select * from pg_temp.foreign_md5();
create temp table coverage as select t, n from before;

-- one real foreign row per table, to copy
create temp table tmpl (t regclass, name text, j jsonb);
do $$ declare r record; v jsonb; begin
  for r in select * from pg_temp.tbls loop
    execute format('select to_jsonb(z) from %s z where exists (select 1 from pg_temp.fids f where position(f.id in to_jsonb(z)::text) > 0) limit 1', r.t) into v;
    if v is not null then insert into pg_temp.tmpl values (r.t, r.name, v); end if;
  end loop;
end $$;
grant select on tmpl to authenticated, anon;

-- ── read: nothing foreign is visible ──
create function pg_temp.read_check(who text) returns void language plpgsql as $$
declare r record; n bigint;
begin
  for r in select * from pg_temp.tbls loop
    begin
      execute format('select count(*) from %s z where exists (select 1 from pg_temp.fids f where position(f.id in row_to_json(z)::text) > 0)', r.t) into n;
    exception when insufficient_privilege then n := 0;  -- no grant at all: nothing to read
    end;
    if n > 0 then insert into pg_temp.findings values ('LEAK', r.t::text, who || ' sees ' || n || ' foreign row(s)'); end if;
  end loop;
end $$;

-- ── change: update and delete everything the attacker can reach ──
create function pg_temp.change_attack(who text) returns void language plpgsql as $$
declare r record; col text; n bigint;
begin
  for r in select * from pg_temp.tbls loop
    select a.attname into col from pg_attribute a where a.attrelid = r.t and a.attnum > 0 and not a.attisdropped
      and a.attgenerated = '' and a.attidentity = '' order by a.attnum limit 1;
    begin execute format('update %s set %I = %I', r.t, col, col); exception when others then null; end;
    begin execute format('delete from %s', r.t); exception when others then null; end;
  end loop;
end $$;

-- ── plant: a copy of a real foreign row is refused ──
create function pg_temp.plant_attack(who text) returns void language plpgsql as $$
declare r record; j jsonb;
begin
  for r in select * from pg_temp.tmpl loop
    j := r.j;
    if j ? 'id' and jsonb_typeof(j->'id') = 'string' and (j->>'id') ~ '^[0-9a-f-]{36}$' then j := j || jsonb_build_object('id', gen_random_uuid()); end if;
    begin
      execute format('insert into %s select * from jsonb_populate_record(null::%s, $1)', r.t, r.t) using j;
      insert into pg_temp.findings values ('WRITE', r.t::text, who || ' planted a row in someone else''s couple');
    exception when others then null;
    end;
  end loop;
end $$;

-- ── point: the attacker's own row pointing at foreign objects ──
create function pg_temp.point_attack(who uuid, crew uuid) returns void language plpgsql as $$
declare r record; j jsonb; k text; refs text;
begin
  for r in select * from pg_temp.tmpl where pg_temp.tmpl.t::text not like 'auth.%' loop
    j := r.j;
    for k in select jsonb_object_keys(r.j) loop
      if jsonb_typeof(j->k) = 'string' and exists (select 1 from pg_temp.fids f where f.id = j->>k) then
        j := jsonb_set(j, array[k], to_jsonb(case when exists (select 1 from public.crews c where c.id::text = r.j->>k) or k = 'crew_id' then crew else who end));
      end if;
    end loop;
    if j ? 'id' and (j->>'id') ~ '^[0-9a-f-]{36}$' then j := j || jsonb_build_object('id', gen_random_uuid()); end if;
    if r.t::text = 'storage.objects' then
      j := j || jsonb_build_object('name', crew::text || '/' || who::text || '/planted.jpg', 'owner', who);
    end if;
    select string_agg(key, ',') into refs from jsonb_each_text(j)
      where value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and value not in (who::text, crew::text) and key <> 'id';
    begin
      execute format('insert into %s select * from jsonb_populate_record(null::%s, $1)', r.t, r.t) using j;
      if refs is not null then insert into pg_temp.findings values ('REVIEW', r.t::text, 'accepted a row of mine pointing at ' || refs);
      else insert into pg_temp.findings values ('INFO', r.t::text, 'own row accepted, nothing foreign in it'); end if;
    exception when others then null;
    end;
  end loop;
end $$;

-- ── server functions with foreign ids ──
create temp table fobj as
  select 'mission' k, id from public.missions where crew_id::text in (select id from fids)
  union all select 'match', id from public.game_matches where crew_id::text in (select id from fids)
  union all select 'decision', id from public.decisions where crew_id::text in (select id from fids)
  union all select 'gift', id from public.gifts where crew_id::text in (select id from fids)
  union all select 'purchase', id from public.purchases where crew_id::text in (select id from fids)
  union all select 'shop', id from public.shop_items where crew_id::text in (select id from fids)
  union all select 'task', id from public.tasks where crew_id::text in (select id from fids)
  union all select 'recurring', id from public.recurring where crew_id::text in (select id from fids)
  union all select 'crew', id from public.crews where id::text in (select id from fids)
  union all select 'user', id from public.profiles where id::text in (select id from fids);
grant select on fobj to authenticated, anon;

create function pg_temp.rpc_attack(who text) returns void language plpgsql as $$
declare o record; v text; ok int := 0;
  calls text[] := array[
    'select public.game_answer(%L, true)', 'select public.game_leave(%L)', 'select public.game_move(%L, 0, null, ''{}'', null, null)',
    'select public.sea_fire(%L, 0)', 'select public.sea_place(%L, ''[]'')',
    'select public.redeem_gift(%L)', 'select public.unlock_gift(%L, ''UTC'')', 'select public.delete_gift(%L)',
    'select public.redeem_purchase(%L)', 'select public.buy_item(%L)',
    'select public.complete_task(%L, null, current_date)', 'select public.settle_recurring(%L, current_date, 1, current_date, null)',
    'select public.reveal_mission(%L, 0, 0)', 'select public.tick_objective(%L, ''a'', true)',
    'select public.set_gift(%L, ''first_mission'', ''x'', false)'];
  c text;
begin
  for o in select * from pg_temp.fobj loop
    foreach c in array calls loop
      begin execute format(c, o.id); ok := ok + 1; exception when others then null; end;
    end loop;
    -- functions that answer: the answer must say nothing about the other couple
    begin
      execute format('select coalesce(public.decision_revealed(%L)::text, %L)', o.id, 'null') into v;
      if v = 'true' then insert into pg_temp.findings values ('LEAK', 'decision_revealed', who || ' learned a foreign decision is revealed'); end if;
    exception when others then null; end;
  end loop;
  begin
    execute 'select coalesce(json_agg(r)::text, '''') from public.chat_search(''a'', 200) r' into v;
    if exists (select 1 from pg_temp.fids f where position(f.id in v) > 0) then insert into pg_temp.findings values ('LEAK', 'chat_search', who || ' found foreign messages'); end if;
  exception when others then null; end;
  begin
    execute 'select coalesce(string_agg(p, '',''), '''') from public.my_photo_paths(true) p' into v;
    if exists (select 1 from pg_temp.fids f where position(f.id in v) > 0) then insert into pg_temp.findings values ('LEAK', 'my_photo_paths', who || ' got foreign photo paths'); end if;
  exception when others then null; end;
  begin
    execute 'select coalesce(json_agg(r)::text, '''') from public.chat_unread() r' into v;
    if exists (select 1 from pg_temp.fids f where position(f.id in v) > 0) then insert into pg_temp.findings values ('LEAK', 'chat_unread', who || ' got foreign data'); end if;
  exception when others then null; end;
end $$;

-- ── the chat broadcast channel of another couple ──
create function pg_temp.channel_attack(who text) returns void language plpgsql as $$
declare c text; n bigint;
begin
  for c in select f.id from pg_temp.fids f join public.crews k on k.id::text = f.id loop
    perform set_config('realtime.topic', 'chat:' || c, true);
    begin select count(*) into n from realtime.messages; exception when insufficient_privilege then n := 0; end;
    if n > 0 then insert into pg_temp.findings values ('LEAK', 'realtime.messages', who || ' reads another couple''s channel'); end if;
    begin
      insert into realtime.messages (topic, payload) values ('chat:' || c, '{"typing":true}');
      insert into pg_temp.findings values ('WRITE', 'realtime.messages', who || ' sends on another couple''s channel');
    exception when others then null; end;
  end loop;
  perform set_config('realtime.topic', '', true);
end $$;

-- ── the attack ──
-- the second couple, each partner
set role authenticated;
select set_config('request.jwt.claim.sub', 'b2000000-0000-0000-0000-000000000002', false);
select pg_temp.read_check('couple B');
select pg_temp.rpc_attack('couple B');
select pg_temp.channel_attack('couple B');
select pg_temp.plant_attack('couple B');
select pg_temp.point_attack('b2000000-0000-0000-0000-000000000002', (select id from b_crew));
select pg_temp.read_check('couple B after pointing');
select pg_temp.change_attack('couple B');
-- a person with no couple
select set_config('request.jwt.claim.sub', 'c1000000-0000-0000-0000-000000000003', false);
select pg_temp.read_check('no couple');
select pg_temp.rpc_attack('no couple');
select pg_temp.channel_attack('no couple');
select pg_temp.plant_attack('no couple');
select pg_temp.change_attack('no couple');
-- an anonymous visitor
reset role;
select set_config('request.jwt.claim.sub', '', false);
grant execute on function pg_temp.read_check(text), pg_temp.change_attack(text), pg_temp.plant_attack(text) to anon;
set role anon;
select pg_temp.read_check('anonymous');
select pg_temp.plant_attack('anonymous');
select pg_temp.change_attack('anonymous');
reset role;

-- ── verdict ──
insert into findings select 'CHANGED', b.t, 'foreign rows changed: ' || b.n || ' before, ' || a.n || ' after'
  from before b join pg_temp.foreign_md5() a using (t) where a.h <> b.h;
\echo '-- isolation coverage (foreign rows attacked per table; 0 = not exercised) --'
select t as "table", n as "foreign rows" from coverage order by n, t;
\echo '-- isolation findings --'
select kind, tbl, detail from findings order by kind, tbl;
do $$ begin
  assert not exists (select 1 from findings where kind in ('LEAK', 'WRITE', 'CHANGED')),
    'ISOLATION BROKEN: ' || (select string_agg(kind || ' ' || tbl || ': ' || detail, '; ') from findings where kind in ('LEAK', 'WRITE', 'CHANGED'));
end $$;
select 'ISOLATION: NO LEAKS' as result;
