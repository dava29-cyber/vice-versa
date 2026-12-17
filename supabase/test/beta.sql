-- Closed beta: invites, the couple cap, V's ceilings, leaving a couple and the rule for it, feedback, metrics.
-- Runs on a fresh database after stubs.sql and schema.sql (scripts/test-sql.sh).
\set ON_ERROR_STOP on
grant all on storage.objects to authenticated;
alter table storage.objects enable row level security;

create or replace function pg_temp.refused(stmt text, needle text, label text) returns void language plpgsql as $$
begin
  begin execute stmt;
  exception when others then
    if sqlstate in ('42601', '42703', '42883', '42P01', '42702', '42804', '22P02') then
      raise exception 'TEST BUG in "%": % (%)', label, sqlerrm, sqlstate;
    end if;
    if needle <> '' and position(needle in sqlerrm) = 0 then
      raise exception 'WRONG REFUSAL in "%": %', label, sqlerrm;
    end if;
    return;
  end;
  raise exception 'NOT REFUSED: %', label;
end $$;
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u::text, false); $$;

-- ── sign-up needs an invite ──
do $$ begin assert (select invite_only and max_couples = 50 and v_cap_all_micro = 30000000 and v_cap_couple_micro = 1000000
  from public.beta_config), 'beta defaults: invite only, 50 couples, $30 for everyone, $1 a couple'; end $$;
select pg_temp.refused($$insert into auth.users values ('a0000000-0000-0000-0000-000000000001', '{"name":"Nobody"}')$$, 'invite_required', 'no invite, no account');
select pg_temp.refused($$insert into auth.users values ('a0000000-0000-0000-0000-000000000001', '{"name":"Guess","invite":"WRONG123"}')$$, 'invite_required', 'a made-up code');
insert into public.beta_codes (code, max_uses, note) values ('FIRST2026', 1, 'one couple'), ('PAIR2026', 2, 'two couples');
insert into auth.users values ('a1000000-0000-0000-0000-000000000001', '{"name":"Ann","invite":"first2026"}');
do $$ begin assert exists (select 1 from public.profiles where id = 'a1000000-0000-0000-0000-000000000001' and name = 'Ann'), 'a beta code lets a person in, any case'; end $$;
-- the code is spent when a city starts, not at sign-up
insert into auth.users values ('a2000000-0000-0000-0000-000000000002', '{"name":"Abe","invite":"FIRST2026"}');
set role authenticated;
select pg_temp.as_user('a1000000-0000-0000-0000-000000000001');
create temp table ann as select * from public.create_crew('Ann City', null);
do $$ begin assert (select after_breakup = 'stays' and paired_at is null and left_at is null from ann), 'a new city: shared things stay by default, not yet two'; end $$;
select pg_temp.as_user('a2000000-0000-0000-0000-000000000002');
select pg_temp.refused($$select public.create_crew('Abe City', null)$$, 'invite_required', 'a used-up code starts no second city');
reset role;
do $$ begin assert (select uses from public.beta_codes where code = 'FIRST2026') = 1, 'one use counted'; end $$;
select pg_temp.refused($$insert into auth.users values ('a0000000-0000-0000-0000-000000000003', '{"invite":"FIRST2026"}')$$, 'invite_required', 'a used-up code signs nobody up');

-- the partner signs up with the couple code
insert into auth.users values ('a3000000-0000-0000-0000-000000000003', format('{"name":"Bo","invite":"%s"}', (select invite_code from ann))::jsonb);
set role authenticated;
select pg_temp.as_user('a3000000-0000-0000-0000-000000000003');
select public.join_crew((select invite_code from ann));
reset role;
do $$ begin assert (select paired_at is not null and invite_code <> (select invite_code from ann) from public.crews where id = (select id from ann)), 'two now: paired, the code retired'; end $$;
select pg_temp.refused(format($$insert into auth.users values ('a0000000-0000-0000-0000-000000000004', '{"invite":"%s"}')$$, (select invite_code from ann)),
  'invite_required', 'the old couple code signs nobody else up');
select pg_temp.refused(format($$insert into auth.users values ('a0000000-0000-0000-0000-000000000004', '{"invite":"%s"}')$$, (select invite_code from public.crews where id = (select id from ann))),
  'invite_required', 'nor does the new one while the couple is full');

-- a person from before the beta (no invite) starts a city with a code typed now
update public.beta_config set invite_only = false;
insert into auth.users values ('a4000000-0000-0000-0000-000000000004', '{"name":"Old"}');
update public.beta_config set invite_only = true;
set role authenticated;
select pg_temp.as_user('a4000000-0000-0000-0000-000000000004');
select pg_temp.refused($$select public.create_crew('Old City', null)$$, 'invite_required', 'no code, no city');
select pg_temp.refused($$select public.create_crew('Old City', null, null, 'sometimes')$$, '', 'a rule that does not exist');
create temp table old as select * from public.create_crew('Old City', null, 'pair2026', 'leaves');
do $$ begin assert (select after_breakup from old) = 'leaves', 'the rule chosen at the start'; end $$;
reset role;

-- the cap: no new couples once it is reached, by sign-up or by starting a city
update public.beta_config set max_couples = (select count(*) from public.crews);
select pg_temp.refused($$insert into auth.users values ('a0000000-0000-0000-0000-000000000005', '{"invite":"PAIR2026"}')$$, 'beta_full', 'full beta: no sign-up');
update public.beta_config set max_couples = 50;
insert into auth.users values ('a5000000-0000-0000-0000-000000000005', '{"name":"Cy","invite":"PAIR2026"}');
update public.beta_config set max_couples = (select count(*) from public.crews);
set role authenticated;
select pg_temp.as_user('a5000000-0000-0000-0000-000000000005');
select pg_temp.refused($$select public.create_crew('Cy City', null)$$, 'beta_full', 'full beta: no new city');
reset role;
update public.beta_config set max_couples = 50;
do $$ begin assert (select uses from public.beta_codes where code = 'PAIR2026') = 1, 'a refused city spends nothing'; end $$;
-- a waiting partner may still come when the beta is full
update public.beta_config set max_couples = 0;
insert into auth.users values ('a6000000-0000-0000-0000-000000000006', format('{"name":"Di","invite":"%s"}', (select invite_code from old))::jsonb);
update public.beta_config set max_couples = 50;
set role authenticated;
select pg_temp.as_user('a6000000-0000-0000-0000-000000000006');
select public.join_crew((select invite_code from old));
reset role;

-- ── the rule: alone I set it; two of us, one proposes and the other agrees ──
set role authenticated;
select pg_temp.as_user('a1000000-0000-0000-0000-000000000001');
select pg_temp.refused($$update public.crews set after_breakup = 'leaves'$$, 'can''t be changed', 'the rule is not a plain field');
select pg_temp.refused($$update public.crews set left_at = now()$$, 'can''t be changed', 'nor is leaving');
do $$ begin assert (select after_breakup = 'stays' and after_breakup_proposal = 'leaves' from public.set_after_breakup('leaves')), 'Ann proposes'; end $$;
do $$ begin assert (select after_breakup = 'stays' and after_breakup_proposal = 'leaves' from public.set_after_breakup('leaves')), 'proposing twice changes nothing'; end $$;
select pg_temp.as_user('a3000000-0000-0000-0000-000000000003');
do $$ begin assert (select after_breakup = 'leaves' and after_breakup_proposal is null from public.set_after_breakup('leaves')), 'Bo agrees: the rule changes'; end $$;
do $$ begin assert (select after_breakup = 'leaves' and after_breakup_proposal = 'stays' and after_breakup_by = auth.uid() from public.set_after_breakup('stays')), 'Bo proposes back'; end $$;
select pg_temp.as_user('a1000000-0000-0000-0000-000000000001');
do $$ begin assert (select after_breakup = 'leaves' and after_breakup_proposal is null from public.set_after_breakup('leaves')), 'Ann keeps it as it is: the proposal goes'; end $$;
do $$ begin assert (select after_breakup_proposal = 'stays' from public.set_after_breakup('stays')), 'Ann proposes stays'; end $$;
select pg_temp.as_user('a3000000-0000-0000-0000-000000000003');
do $$ begin assert (select after_breakup = 'stays' from public.set_after_breakup('stays')), 'Bo agrees: shared things stay'; end $$;
select pg_temp.refused($$select public.set_after_breakup('maybe')$$, '', 'no such rule');
reset role;

-- ── leaving the couple, keeping my account (rule: what we shared stays) ──
select set_config('vv.trusted', 'on', false);
insert into public.memories (crew_id, created_by, title, day) select id, 'a1000000-0000-0000-0000-000000000001', 'Ann memory', '2026-10-01' from ann;
insert into public.money_entries (crew_id, user_id, day, kind, amount, scope, note) select id, 'a1000000-0000-0000-0000-000000000001', '2026-12-12', 'spent', 60, 'shared', 'Ann shared' from ann;
insert into public.money_entries (crew_id, user_id, day, kind, amount, note, private) select id, 'a1000000-0000-0000-0000-000000000001', '2026-12-12', 'spent', 5, 'Ann mine', true from ann;
insert into public.chat_messages (crew_id, sender, body) select id, 'a1000000-0000-0000-0000-000000000001', 'Ann says hi' from ann;
select set_config('vv.trusted', '', false);
insert into storage.objects (bucket_id, name, owner) select 'photos', id::text || '/a1000000-0000-0000-0000-000000000001/x.jpg', 'a1000000-0000-0000-0000-000000000001' from ann;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('a1000000-0000-0000-0000-000000000001', 'https://push.example/ann', 'k', 'a');
insert into public.notification_prefs (user_id, preview) values ('a1000000-0000-0000-0000-000000000001', 'hidden');
insert into public.v_settings (user_id, enabled) values ('a1000000-0000-0000-0000-000000000001', true);
update public.profiles set share_location = true, lat = 40.7, lng = -74, locale = 'ru' where id = 'a1000000-0000-0000-0000-000000000001';
set role authenticated;
select pg_temp.as_user('a1000000-0000-0000-0000-000000000001');
select public.leave_crew();
do $$ begin assert (select crew_id is null and name = 'Ann' and locale = 'ru' and not share_location and lat is null from public.profiles where id = auth.uid()),
  'I am still here, out of the couple, my location gone'; end $$;
do $$ begin assert (select count(*) from public.profiles) = 1, 'I see nobody from my old couple'; end $$;
do $$ begin assert (select count(*) from public.memories) = 0 and (select count(*) from public.chat_messages) = 0, 'nor anything of it'; end $$;
reset role;
do $$ begin assert exists (select 1 from auth.users where id = 'a1000000-0000-0000-0000-000000000001'), 'the account stays'; end $$;
do $$ begin assert exists (select 1 from public.push_subscriptions where user_id = 'a1000000-0000-0000-0000-000000000001')
  and (select preview from public.notification_prefs where user_id = 'a1000000-0000-0000-0000-000000000001') = 'hidden'
  and (select enabled from public.v_settings where user_id = 'a1000000-0000-0000-0000-000000000001'), 'my phone, my settings and my V stay mine'; end $$;
do $$ begin assert (select created_by from public.memories where title = 'Ann memory') = 'a3000000-0000-0000-0000-000000000003'
  and (select user_id from public.money_entries where note = 'Ann shared') = 'a3000000-0000-0000-0000-000000000003', 'what we shared stays with Bo'; end $$;
do $$ begin assert not exists (select 1 from public.money_entries where note = 'Ann mine'), 'my own money leaves with me'; end $$;
do $$ begin assert (select sender is null from public.chat_messages where body = 'Ann says hi'), 'my messages stay for Bo without my name'; end $$;
do $$ begin assert (select owner from storage.objects where name like '%/x.jpg') = 'a3000000-0000-0000-0000-000000000003', 'the photos that stay are Bo''s files now'; end $$;
do $$ begin assert (select left_at is not null and after_breakup_proposal is null from public.crews where id = (select id from ann)), 'the city remembers someone left'; end $$;
-- nobody new comes into a city someone left: not by sign-up, not by joining
select pg_temp.refused(format($$insert into auth.users values ('a0000000-0000-0000-0000-000000000007', '{"invite":"%s"}')$$, (select invite_code from public.crews where id = (select id from ann))),
  'invite_required', 'a city someone left signs nobody up');
set role authenticated;
select pg_temp.as_user('a1000000-0000-0000-0000-000000000001');
do $$ begin assert (public.join_crew((select invite_code from public.crews where id = (select id from ann)))).id is null, 'not even me, back'; end $$;
select pg_temp.as_user('a5000000-0000-0000-0000-000000000005');
do $$ begin assert (public.join_crew((select k.invite_code from public.crews k join ann on k.id = ann.id))).id is null, 'nor a stranger'; end $$;
-- the one who stayed starts again: the old city goes with them
select pg_temp.as_user('a3000000-0000-0000-0000-000000000003');
select public.leave_crew();
reset role;
do $$ begin assert not exists (select 1 from public.crews where id = (select id from ann)), 'the last one out closes the city'; end $$;
do $$ begin assert exists (select 1 from public.profiles where id = 'a3000000-0000-0000-0000-000000000003' and crew_id is null), 'Bo is free to start again'; end $$;
set role authenticated;
select pg_temp.refused($$select public.leave_crew()$$, 'No crew', 'leaving with no couple');
reset role;

-- rule "each takes their own": what I made for the two of us leaves with me
select set_config('vv.trusted', 'on', false);
insert into public.memories (crew_id, created_by, title, day) select id, 'a4000000-0000-0000-0000-000000000004', 'Old memory', '2026-10-01' from old;
insert into public.memories (crew_id, created_by, title, day) select id, 'a6000000-0000-0000-0000-000000000006', 'Di memory', '2026-10-01' from old;
insert into public.chat_messages (crew_id, sender, body) select id, 'a4000000-0000-0000-0000-000000000004', 'Old says hi' from old;
select set_config('vv.trusted', '', false);
set role authenticated;
select pg_temp.as_user('a4000000-0000-0000-0000-000000000004');
select public.delete_my_account(true);  -- the phone asks to keep: the couple's rule says no
reset role;
do $$ begin assert not exists (select 1 from public.memories where title = 'Old memory') and not exists (select 1 from public.chat_messages where body = 'Old says hi'),
  'each takes their own: my part goes, whatever the phone asked'; end $$;
do $$ begin assert exists (select 1 from public.memories where title = 'Di memory'), 'Di''s own stays'; end $$;
do $$ begin assert (select left_at is not null from public.crews where id = (select id from old)), 'Di''s city takes no one new'; end $$;

-- ── V: a ceiling for everyone together, and per couple ──
update public.beta_config set v_cap_all_micro = 3000000, v_cap_couple_micro = 2000000;
do $$ declare k1 uuid := gen_random_uuid(); k2 uuid := gen_random_uuid(); begin
  assert public.v_reserve(k1, 'a6000000-0000-0000-0000-000000000006', 1500000, 5000000, 60, 6) = 'ok', 'a request under both ceilings';
  assert public.v_reserve(k1, 'a6000000-0000-0000-0000-000000000006', 1000000, 5000000, 60, 6) = 'budget', 'the beta''s couple ceiling is lower than the server''s';
  assert public.v_reserve(k2, 'a5000000-0000-0000-0000-000000000005', 1000000, 5000000, 60, 6) = 'ok', 'another couple, room left for everyone';
  assert public.v_reserve(k2, 'a5000000-0000-0000-0000-000000000005', 600000, 5000000, 60, 6) = 'budget', 'the month for everyone together is used up';
  perform public.v_settle(k1, 1500000, 100000);
  assert public.v_reserve(k2, 'a5000000-0000-0000-0000-000000000005', 600000, 5000000, 60, 6) = 'ok', 'settled at the real cost: room again';
end $$;

-- ── the shared talk's consent answers only for my own couple ──
insert into public.v_shared_consent (crew_id, user_id) select k.id, p.id from public.crews k join public.profiles p on p.crew_id = k.id where k.id = (select id from old);
insert into auth.users values ('a7000000-0000-0000-0000-000000000007', '{"name":"Ed","invite":"PAIR2026"}');
update public.profiles set crew_id = (select id from old) where id = 'a7000000-0000-0000-0000-000000000007';  -- fixture: a second member
insert into public.v_shared_consent (crew_id, user_id) values ((select id from old), 'a7000000-0000-0000-0000-000000000007');
set role authenticated;
select pg_temp.as_user('a6000000-0000-0000-0000-000000000006');
do $$ begin assert public.v_shared_on((select id from old)), 'my couple: on'; end $$;
select pg_temp.as_user('a5000000-0000-0000-0000-000000000005');
do $$ begin assert not public.v_shared_on((select id from old)), 'another couple''s consent is not mine to read'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);  -- the server: no person
do $$ begin assert public.v_shared_on((select id from old)), 'the server may still ask'; end $$;

-- ── feedback and days: written by people, read only by the owner ──
set role authenticated;
select pg_temp.as_user('a6000000-0000-0000-0000-000000000006');
select public.send_feedback('  The map is great  ', '2.1');
select pg_temp.refused($$select public.send_feedback('   ')$$, '', 'empty feedback');
select pg_temp.refused($$select * from public.feedback$$, 'permission denied', 'people cannot read feedback');
select public.mark_seen();
select public.mark_seen();
select pg_temp.refused($$select * from public.app_days$$, 'permission denied', 'people cannot read the days');
select pg_temp.refused($$select * from public.beta_metrics$$, 'permission denied', 'nor the metrics');
select pg_temp.refused($$select * from public.beta_codes$$, 'permission denied', 'nor the beta codes');
select pg_temp.refused($$select * from public.beta_config$$, 'permission denied', 'nor the switches');
do $$ begin for i in 1..9 loop perform public.send_feedback('more ' || i); end loop; end $$;
select pg_temp.refused($$select public.send_feedback('the eleventh')$$, 'enough for today', 'ten a day');
reset role;
set role anon;
select pg_temp.refused($$select public.send_feedback('hi')$$, '', 'a visitor sends no feedback');
select pg_temp.refused($$select public.leave_crew()$$, '', 'a visitor leaves nothing');
select pg_temp.refused($$select public.set_after_breakup('stays')$$, '', 'a visitor sets no rule');
reset role;
do $$ begin assert (select body from public.feedback order by created_at limit 1) = 'The map is great', 'feedback kept as written, trimmed'; end $$;
do $$ begin assert (select count(*) from public.app_days where user_id = 'a6000000-0000-0000-0000-000000000006') = 1, 'one row a day, however often'; end $$;
insert into public.app_days (user_id, crew_id, day) values ('a7000000-0000-0000-0000-000000000007', (select id from old), (now() at time zone 'UTC')::date - 2);
do $$ begin assert (select wac from public.beta_metrics) = 1 and (select couples_left from public.beta_metrics) = 1 and (select feedback_7d from public.beta_metrics) = 10,
  'the owner''s numbers: one couple active this week'; end $$;

-- ── hygiene: no truncate, trigger or references for people ──
do $$ begin assert not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and (has_table_privilege('anon', c.oid, 'TRUNCATE') or has_table_privilege('authenticated', c.oid, 'TRUNCATE')
    or has_table_privilege('anon', c.oid, 'TRIGGER') or has_table_privilege('anon', c.oid, 'REFERENCES'))), 'no table rights people never needed'; end $$;

select 'BETA TESTS PASSED' as result;
