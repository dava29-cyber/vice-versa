\set ON_ERROR_STOP on
-- these tests are about the game, not the closed beta (supabase/test/beta.sql): anyone may sign up here
update public.beta_config set invite_only = false, v_cap_all_micro = 1000000000000, v_cap_couple_micro = 1000000000000;
grant all on storage.objects to authenticated;
alter table storage.objects enable row level security;

insert into auth.users values
 ('11111111-1111-1111-1111-111111111111', '{"name":"Alex"}'),
 ('22222222-2222-2222-2222-222222222222', '{"name":"Sam"}'),
 ('33333333-3333-3333-3333-333333333333', '{"name":"Intruder"}'),
 ('44444444-4444-4444-4444-444444444444', '{}');

do $$ begin assert (select count(*) from public.profiles) = 4, 'signup trigger made profiles'; end $$;
do $$ begin assert (select name from public.profiles where id='44444444-4444-4444-4444-444444444444') = 'Player', 'default name'; end $$;

set role authenticated;
-- Alex creates a crew
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
create temp table code_holder as select invite_code, id from public.create_crew('Love City', '2024-02-14');
do $$ begin assert (select length(invite_code) from code_holder) = 8, 'eight-character code'; end $$;
-- Sam joins
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.join_crew((select lower(invite_code) from code_holder));
do $$ begin assert (select count(*) from public.profiles) = 2, 'Sam sees both crew profiles'; end $$;
insert into public.missions (crew_id, created_by, assignee, category, title)
  values ((select id from code_holder), '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'romance', 'Breakfast');
-- Intruder: cannot join a full crew, cannot see anything
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (public.join_crew((select invite_code from code_holder))).id is null, 'full crew refused, the same way as a wrong code'; end $$;
do $$ begin assert (select crew_id from public.profiles where id = auth.uid()) is null, 'intruder still has no crew'; end $$;
do $$ begin assert (select count(*) from public.missions) = 0, 'intruder sees no missions'; end $$;
do $$ begin assert (select count(*) from public.profiles) = 1, 'intruder sees only self'; end $$;
do $$ begin
  begin
    insert into public.missions (crew_id, created_by, assignee, category, title)
      values ((select id from code_holder), '33333333-3333-3333-3333-333333333333', null, 'heist', 'x');
    raise exception 'should have failed';
  exception when insufficient_privilege then null; end;
end $$;
-- intruder cannot hijack a crew by editing their profile
do $$ begin
  begin
    update public.profiles set crew_id = (select id from code_holder) where id = '33333333-3333-3333-3333-333333333333';
    raise exception 'should have failed';
  exception when insufficient_privilege then null; end;
end $$;
-- intruder cannot upload into the crew's photo folder
do $$ begin
  begin
    insert into storage.objects (bucket_id, name, owner)
      values ('photos', (select id from code_holder)::text || '/x/a.jpg', '33333333-3333-3333-3333-333333333333');
    raise exception 'should have failed';
  exception when insufficient_privilege then null; end;
end $$;

-- Alex sees and completes the mission, uploads proof, edits own profile, cannot edit Sam's
-- helper: assert that a statement is refused
create or replace function pg_temp.refused(stmt text, label text) returns void language plpgsql as $$
begin
  begin execute stmt;
  exception when others then
    -- a typo in the test is not a refusal
    if sqlstate in ('42601', '42703', '42883', '42P01', '42702', '42804', '22P02') then
      raise exception 'TEST BUG in "%": % (%)', label, sqlerrm, sqlstate;
    end if;
    return;
  end;
  raise exception 'NOT REFUSED: %', label;
end $$;
create or replace function pg_temp.untouched(stmt text, label text) returns void language plpgsql as $$
declare n int;
begin
  execute stmt; get diagnostics n = row_count;
  if n <> 0 then raise exception 'CHANGED % ROWS: %', n, label; end if;
end $$;
\set A '''11111111-1111-1111-1111-111111111111'''
\set S '''22222222-2222-2222-2222-222222222222'''
\set I '''33333333-3333-3333-3333-333333333333'''

-- ── missions: the server owns rewards, timestamps and the order of moves ──
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
insert into public.missions (crew_id, created_by, assignee, category, title, difficulty, xp_reward, cash_reward, status)
  values ((select id from code_holder), auth.uid(), :A, 'date', 'Cheat', 3, 99999, 99999, 'completed');
do $$ begin assert (select xp_reward from public.missions where title = 'Cheat') = 175 and (select cash_reward from public.missions where title = 'Cheat') = 500
  and (select status from public.missions where title = 'Cheat') = 'offered', 'insert: rewards and status come from the server'; end $$;
select pg_temp.refused($$insert into public.missions (crew_id, created_by, assignee, category, title) values ((select id from code_holder), auth.uid(), auth.uid(), 'date', 'self')$$, 'mission to yourself');
select pg_temp.refused($$insert into public.missions (crew_id, created_by, assignee, category, title) values ((select id from code_holder), auth.uid(), '33333333-3333-3333-3333-333333333333', 'date', 'x')$$, 'mission to an outsider');
select pg_temp.refused($$update public.missions set status = 'active' where title = 'Cheat'$$, 'creator accepts own mission');

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$update public.missions set status = 'completed' where title = 'Breakfast'$$, 'complete before accepting');
update public.missions set status = 'active' where title = 'Breakfast';
select pg_temp.refused($$update public.missions set cash_reward = 999999 where title = 'Breakfast'$$, 'raise own reward');
select pg_temp.refused($$update public.missions set title = 'Easier' where title = 'Breakfast'$$, 'edit a sent mission');
select pg_temp.refused($$update public.missions set status = 'cancelled' where title = 'Breakfast'$$, 'assignee cancels');
update public.missions set status = 'completed', completed_at = '2020-01-01' where title = 'Breakfast';
do $$ begin assert (select status from public.missions where title = 'Breakfast') = 'completed', 'Alex completed the mission'; end $$;
do $$ begin assert (select completed_at > now() - interval '1 minute' from public.missions where title = 'Breakfast'), 'server time, not the phone''s'; end $$;
do $$ begin assert (select cash_reward from public.missions where title = 'Breakfast') = 250, 'difficulty 2 pays $250'; end $$;
select pg_temp.untouched($$delete from public.missions where title = 'Breakfast'$$, 'non-author deletes');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.untouched($$delete from public.missions where title = 'Breakfast'$$, 'author deletes a completed mission');
select pg_temp.refused($$update public.missions set status = 'failed' where title = 'Cheat'$$, 'fail before the deadline');
update public.missions set status = 'cancelled' where title = 'Cheat';
delete from public.missions where title = 'Cheat';
do $$ begin assert not exists (select 1 from public.missions where title = 'Cheat'), 'author deletes a cancelled mission'; end $$;

-- photo proof: only the approver signs off
insert into public.missions (crew_id, created_by, assignee, category, title, requires_proof, objectives)
  values ((select id from code_holder), auth.uid(), :A, 'romance', 'Proof job', true, '[{"id":"o1","text":"Find it","done":true}]');
do $$ begin assert (select objectives->0->>'done' from public.missions where title = 'Proof job') = 'false', 'objectives start unticked'; end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update public.missions set status = 'active' where title = 'Proof job';
update public.missions set objectives = '[{"id":"o1","text":"Find it","done":true}]' where title = 'Proof job';
select pg_temp.refused($$update public.missions set objectives = '[{"id":"o1","text":"Nothing","done":true}]' where title = 'Proof job'$$, 'rewrite objectives');
select pg_temp.refused($$update public.missions set status = 'review' where title = 'Proof job'$$, 'review without a photo');
select pg_temp.refused($$update public.missions set status = 'completed' where title = 'Proof job'$$, 'skip the review');
update public.missions set status = 'review', proof_path = 'x/y/p.jpg', proof_note = 'done' where title = 'Proof job';
select pg_temp.refused($$update public.missions set status = 'completed' where title = 'Proof job'$$, 'approve your own proof');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
update public.missions set status = 'completed' where title = 'Proof job';
do $$ begin assert (select submitted_by from public.missions where title = 'Proof job') = '11111111-1111-1111-1111-111111111111', 'submitted by Alex'; end $$;

-- ── secret missions: the content never reaches the player until it is revealed ──
insert into public.missions (crew_id, created_by, assignee, category, title, briefing, is_secret, lat, lng, radius_m, place_name)
  values ((select id from code_holder), auth.uid(), :A, 'romance', 'Meet me at the Plaza', 'Wear the blue dress', true, 40.7644, -73.9745, 150, 'The Plaza');
insert into public.missions (crew_id, created_by, assignee, category, title, is_secret)
  values ((select id from code_holder), auth.uid(), :A, 'romance', 'Surprise on accept', true);
insert into public.missions (crew_id, created_by, assignee, category, title, is_secret, unlock_at)
  values ((select id from code_holder), auth.uid(), :A, 'romance', 'Tomorrow night', true, now() + interval '1 day');
do $$ begin assert (select count(*) from public.mission_secrets) = 3, 'author reads own secrets'; end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select count(*) from public.missions where title in ('Meet me at the Plaza','Surprise on accept','Tomorrow night')) = 0, 'secret titles never reach Alex'; end $$;
do $$ begin assert (select count(*) from public.missions where briefing = 'Wear the blue dress' or place_name = 'The Plaza') = 0, 'nor briefing or place'; end $$;
do $$ begin assert (select count(*) from public.mission_secrets) = 0, 'Alex cannot read the sealed table'; end $$;
update public.missions set status = 'active' where is_secret;
do $$ begin assert (select count(*) from public.missions where title = 'Surprise on accept') = 1, 'a secret without conditions opens on accept'; end $$;
select pg_temp.refused($$select public.reveal_mission((select id from public.missions where lat is not null and is_secret), 40.70, -74.00)$$, 'reveal from far away');
select pg_temp.refused($$select public.reveal_mission((select id from public.missions where unlock_at is not null))$$, 'reveal before its time');
select pg_temp.refused($$update public.missions set unlocked_at = now() where is_secret$$, 'set unlocked_at directly');
select pg_temp.refused($$update public.missions set status = 'completed' where lat is not null and is_secret$$, 'complete while still classified');
-- the phone said Miami a moment ago: being at the Plaza now doesn't add up
update public.profiles set location_level = 'precise' where id = auth.uid(); -- the check needs a shared point
update public.profiles set lat = 25.7617, lng = -80.1918, location_at = now() - interval '5 hours' where id = auth.uid();
do $$ begin assert (select location_at from public.profiles where id = auth.uid()) > now() - interval '1 minute', 'the server stamps when a location was sent'; end $$;
select pg_temp.refused($$select public.reveal_mission((select id from public.missions where lat is not null and is_secret), 40.7646, -73.9747)$$, 'reveal after an impossible jump');
-- hours later the old position says nothing
reset role;
select set_config('vv.trusted', 'on', false);
update public.profiles set location_at = now() - interval '6 hours' where id = :A;
select set_config('vv.trusted', '', false);
set role authenticated;
select public.reveal_mission((select id from public.missions where lat is not null and is_secret), 40.7646, -73.9747);
do $$ begin assert (select briefing from public.missions where title = 'Meet me at the Plaza') = 'Wear the blue dress', 'revealed at the marker'; end $$;
update public.missions set status = 'completed' where title = 'Meet me at the Plaza';

-- ── storage: your crew folder, your own sub-folder ──
insert into storage.objects (bucket_id, name, owner)
  values ('photos', (select id from code_holder)::text || '/11111111-1111-1111-1111-111111111111/p.jpg', auth.uid());
select pg_temp.refused($$insert into storage.objects (bucket_id, name, owner) values ('photos', (select id from code_holder)::text || '/22222222-2222-2222-2222-222222222222/fake.jpg', auth.uid())$$, 'upload into partner folder');
update public.profiles set name = 'Alexis', lat = 25.7, lng = -80.2 where id = auth.uid();
update public.profiles set name = 'Hacked' where id = '22222222-2222-2222-2222-222222222222';
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), 'https://push/1', 'k', 'a');
select pg_temp.refused($$update public.crews set invite_code = 'HACKED'$$, 'change invite code');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select name from public.profiles where id = '22222222-2222-2222-2222-222222222222') = 'Sam', 'cannot edit partner'; end $$;
do $$ begin assert (select count(*) from storage.objects) = 1, 'Sam sees crew photo'; end $$;
do $$ begin assert (select count(*) from public.push_subscriptions) = 0, 'push subs are private'; end $$;

-- ── money, places, savings: everyone reads, you change only your own ──
insert into public.money_entries (crew_id, user_id, day, kind, amount, category)
  values ((select id from code_holder), auth.uid(), '2026-12-01', 'made', 1250.50, 'salary');
select pg_temp.refused($$insert into public.money_entries (crew_id, user_id, day, kind, amount) values ((select id from code_holder), auth.uid(), '2026-12-01', 'spent', -5)$$, 'negative amount');
select pg_temp.refused($$insert into public.money_entries (crew_id, user_id, day, kind, amount) values ((select id from code_holder), '11111111-1111-1111-1111-111111111111', '2026-12-01', 'spent', 5)$$, 'log money as partner');
update public.crews set monthly_goal = 800;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select sum(amount) from public.money_entries) = 1250.50, 'Alex sees crew money'; end $$;
do $$ begin assert (select monthly_goal from public.crews) = 800, 'goal saved'; end $$;
select pg_temp.untouched($$delete from public.money_entries$$, 'delete partner money');
select pg_temp.untouched($$update public.money_entries set amount = 1$$, 'edit partner money');
insert into public.places (crew_id, user_id, name, kind, lat, lng) values ((select id from code_holder), auth.uid(), 'Office', 'work', 40.74, -73.99);
insert into public.savings_snapshots (crew_id, user_id, owner, day, balance) values ((select id from code_holder), auth.uid(), null, '2026-12-01', 12500.00);
select pg_temp.refused($$insert into public.savings_snapshots (crew_id, user_id, owner, day, balance) values ((select id from code_holder), auth.uid(), '33333333-3333-3333-3333-333333333333', '2026-12-01', 1)$$, 'savings account of an outsider');
select pg_temp.refused($$insert into public.savings_snapshots (crew_id, user_id, day, balance) values ((select id from code_holder), auth.uid(), '2026-12-02', -1)$$, 'negative balance');
update public.savings_snapshots set note = 'Checked the app' where user_id = auth.uid();
do $$ begin assert (select note from public.savings_snapshots) = 'Checked the app', 'edit own balance'; end $$;
select pg_temp.refused($$update public.savings_snapshots set owner = '33333333-3333-3333-3333-333333333333' where user_id = auth.uid()$$, 'move a balance into an outsider account');
select pg_temp.refused($$insert into public.places (crew_id, user_id, name, kind, lat, lng) values ((select id from code_holder), auth.uid(), 'x', 'castle', 1, 1)$$, 'bad place kind');
update public.crews set savings_goal = 20000, savings_goal_label = 'Japan trip';
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.places) = 1 and (select balance from public.savings_snapshots) = 12500, 'Sam sees places and savings'; end $$;
select pg_temp.untouched($$delete from public.places$$, 'delete partner place');
select pg_temp.untouched($$update public.places set name = 'x'$$, 'rename partner place');
select pg_temp.untouched($$delete from public.savings_snapshots$$, 'delete partner balance');
select pg_temp.untouched($$update public.savings_snapshots set balance = 1$$, 'edit partner balance');
update public.money_entries set amount = 1300.25, note = 'Paycheck', category = 'salary', day = '2026-12-02' where user_id = auth.uid();
do $$ begin assert (select amount from public.money_entries where note = 'Paycheck') = 1300.25, 'edit own money entry'; end $$;
select pg_temp.refused($$update public.money_entries set user_id = '11111111-1111-1111-1111-111111111111' where user_id = auth.uid()$$, 'hand a money entry to the partner');
select pg_temp.refused($$update public.money_entries set amount = 0 where user_id = auth.uid()$$, 'zero amount');
update public.money_entries set amount = 1250.50, day = '2026-12-01' where user_id = auth.uid();
do $$ begin assert (select savings_goal_label from public.crews) = 'Japan trip', 'savings goal saved'; end $$;

-- ── languages: each person picks their own, the partner can read it, nobody else can change it ──
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select locale from public.profiles where id = auth.uid()) = 'en', 'English by default'; end $$;
update public.profiles set locale = 'ru' where id = auth.uid();
select pg_temp.refused($$update public.profiles set locale = 'Русский' where id = auth.uid()$$, 'a language that is not a code');
select pg_temp.refused($$update public.profiles set locale = '' where id = auth.uid()$$, 'an empty language');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select locale from public.profiles where id = '11111111-1111-1111-1111-111111111111') = 'ru', 'the partner reads it (for pushes)'; end $$;
do $$ begin assert (select locale from public.profiles where id = auth.uid()) = 'en', 'the partner keeps their own'; end $$;
update public.profiles set locale = 'uk' where id = '11111111-1111-1111-1111-111111111111';
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select locale from public.profiles where id = auth.uid()) = 'ru', 'the partner cannot change it'; end $$;
update public.profiles set locale = 'en' where id = auth.uid();
-- ── calendar: both partners plan, outsiders see nothing ──
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.places (crew_id, user_id, name, kind, lat, lng) values ((select id from code_holder), auth.uid(), 'Carbone', 'food', 40.72, -74.0);
insert into public.events (crew_id, created_by, title, day, at_time, place_id)
  values ((select id from code_holder), auth.uid(), 'Dinner at Carbone', '2026-12-18', '20:00', (select id from public.places where name = 'Carbone'));
insert into public.events (crew_id, created_by, title, day, yearly) values ((select id from code_holder), auth.uid(), 'Sam''s birthday', '1996-02-29', true);
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day) values ((select id from code_holder), '22222222-2222-2222-2222-222222222222', 'x', '2026-12-18')$$, 'an event in the partner''s name');
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day) values ((select id from code_holder), auth.uid(), '   ', '2026-12-18')$$, 'an empty title');
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day) values ((select id from code_holder), auth.uid(), repeat('x', 81), '2026-12-18')$$, 'an 81-character title');
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day, at_time) values ((select id from code_holder), auth.uid(), 'x', '2026-12-18', '25:00')$$, 'hour 25');
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day, at_time) values ((select id from code_holder), auth.uid(), 'x', '2026-12-18', '8pm')$$, 'a time that is not HH:MM');
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day, note) values ((select id from code_holder), auth.uid(), 'x', '2026-12-18', repeat('n', 301))$$, 'a 301-character note');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.events) = 2, 'the partner sees both events'; end $$;
do $$ declare n int; begin
  update public.events set title = 'Dinner at Carbone!', at_time = '20:30' where title = 'Dinner at Carbone'; get diagnostics n = row_count;
  assert n = 1, 'the partner edits an event';
end $$;
-- another couple, with a place of their own
reset role;
insert into auth.users values ('55555555-5555-5555-5555-555555555555', '{"name":"Neighbour"}');
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
create temp table other_crew as select id from public.create_crew('Next Door', '2020-01-01');
insert into public.places (crew_id, user_id, name, kind, lat, lng) values ((select id from other_crew), auth.uid(), 'Their place', 'home', 1, 1);
create temp table other_place as select id from public.places;
do $$ begin assert (select count(*) from public.events) = 0, 'another couple sees none of our events'; end $$;
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day) values ((select id from code_holder), auth.uid(), 'x', '2026-12-18')$$, 'another couple writes into our calendar');
select pg_temp.untouched($$update public.events set title = 'x'$$, 'another couple edits our events');
select pg_temp.untouched($$delete from public.events$$, 'another couple deletes our events');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day, place_id) values ((select id from code_holder), auth.uid(), 'x', '2026-12-18', (select id from other_place))$$, 'a place of another couple');
select pg_temp.refused($$update public.events set place_id = (select id from other_place) where yearly$$, 'moving an event to another couple''s place');
delete from public.places where name = 'Carbone';
do $$ begin assert (select place_id from public.events where not yearly) is null and (select count(*) from public.events) = 2, 'deleting the place keeps the event'; end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
delete from public.events where yearly;
do $$ begin assert (select count(*) from public.events) = 1, 'the partner deletes an event'; end $$;

-- ── gifts: set by the giver, opened by the server, surprise text sealed until then ──
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$insert into public.gifts (crew_id, giver, recipient, achievement_id, text) values ((select id from code_holder), auth.uid(), '22222222-2222-2222-2222-222222222222', 'ten', 'x')$$, 'insert a gift directly');
select public.set_gift(:S, 'ten', 'Something small', false);
select public.set_gift(:S, 'ten', 'Dinner anywhere', true);
select pg_temp.refused($$select public.set_gift('11111111-1111-1111-1111-111111111111', 'ten', 'x', false)$$, 'gift to yourself');
select pg_temp.refused($$select public.set_gift('22222222-2222-2222-2222-222222222222', 'made-up', 'x', false)$$, 'unknown achievement');
do $$ begin assert (select text from public.gift_secrets) = 'Dinner anywhere' and (select count(*) from public.gifts) = 1, 'giver reads the sealed text; one gift per achievement'; end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select text from public.gifts) = '' and (select surprise from public.gifts), 'surprise text never reaches Sam'; end $$;
do $$ begin assert (select count(*) from public.gift_secrets) = 0, 'Sam cannot read the sealed text'; end $$;
select pg_temp.refused($$select public.unlock_gift((select id from public.gifts))$$, 'open before the achievement');
select pg_temp.untouched($$update public.gifts set unlocked_at = now()$$, 'set unlocked_at directly');
select pg_temp.refused($$select public.redeem_gift((select id from public.gifts))$$, 'cash in before unlock');
reset role;
set request.jwt.claim.sub = '';  -- the server itself
insert into public.missions (crew_id, created_by, assignee, category, title, status, completed_at, xp_reward, cash_reward)
  select (select id from code_holder), '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'errand', 'Job ' || g, 'completed', now(), 100, 250
  from generate_series(1, 10) g;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert public.unlock_gift((select id from public.gifts)) = 'Dinner anywhere', 'opens after 10 missions'; end $$;
do $$ begin assert (select text from public.gifts) = 'Dinner anywhere', 'text revealed to Sam'; end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$select public.set_gift('22222222-2222-2222-2222-222222222222', 'ten', 'Changed my mind', false)$$, 'edit an unlocked gift');
select pg_temp.refused($$select public.delete_gift((select id from public.gifts))$$, 'remove an unlocked gift');
select pg_temp.refused($$select public.redeem_gift((select id from public.gifts))$$, 'giver cashes in');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.redeem_gift((select id from public.gifts));
do $$ begin assert (select redeemed_at from public.gifts) is not null, 'Sam cashed it in'; end $$;

-- ── Reward Shop: the server checks the cash ──
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.shop_items (crew_id, owner, title, price) values ((select id from code_holder), auth.uid(), 'Massage', 2000);
insert into public.shop_items (crew_id, owner, title, price) values ((select id from code_holder), auth.uid(), 'Car', 900000);
select pg_temp.refused($$insert into public.shop_items (crew_id, owner, title, price) values ((select id from code_holder), '22222222-2222-2222-2222-222222222222', 'x', 1)$$, 'stock partner shop');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.refused($$insert into public.purchases (crew_id, buyer, seller, title, price) values ((select id from code_holder), auth.uid(), '11111111-1111-1111-1111-111111111111', 'Massage', 0)$$, 'insert a purchase directly');
select pg_temp.refused($$select public.buy_item((select id from public.shop_items where title = 'Car'))$$, 'buy without the cash');
select public.buy_item((select id from public.shop_items where title = 'Massage'));
do $$ begin assert (select price from public.purchases) = 2000, 'bought at the shop price'; end $$;
select pg_temp.refused($$select public.buy_item((select id from public.shop_items where title = 'Massage'))$$, 'spend the same cash twice');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$select public.redeem_purchase((select id from public.purchases))$$, 'seller cashes in the voucher');
select pg_temp.untouched($$delete from public.shop_items where owner <> auth.uid()$$, 'delete partner shop item');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.untouched($$update public.purchases set price = 0$$, 'rewrite a price');
select public.redeem_purchase((select id from public.purchases));
do $$ begin assert (select status from public.purchases) = 'redeemed', 'voucher cashed in'; end $$;

-- ── daily challenges: same three as the app, fixed rewards, once each ──
do $$ begin
  assert public.daily_challenge_xp('11111111-1111-1111-1111-111111111111', '2026-12-15', 'question') = 40
     and public.daily_challenge_xp('11111111-1111-1111-1111-111111111111', '2026-12-15', 'plan') = 40
     and public.daily_challenge_xp('11111111-1111-1111-1111-111111111111', '2026-12-15', 'selfie') = 35
     and public.daily_challenge_xp('11111111-1111-1111-1111-111111111111', '2026-12-15', 'water') is null
     and public.daily_challenge_xp('22222222-2222-2222-2222-222222222222', '2026-12-16', 'stretch') = 35
     and public.daily_challenge_xp('22222222-2222-2222-2222-222222222222', '2026-12-16', 'thanks') = 35
     and public.daily_challenge_xp('9f3c1a2b-77de-4c1e-a0b2-5e6f7a8b9c0d', '2027-01-01', 'phone-free') = 50
     and public.daily_challenge_xp('9f3c1a2b-77de-4c1e-a0b2-5e6f7a8b9c0d', '2027-01-01', 'note') = 50
     and public.daily_challenge_xp('11111111-1111-1111-1111-111111111111', '2026-02-28', 'song') = 30, 'server picks the same challenges as src/game/daily.ts';
end $$;
create temp table today_key as
  select k from unnest(array['voice-note','selfie','water','compliment','walk','note','cook','phone-free','song','memory','chore',
    'stretch','plan','thanks','hug','new-thing','photo-walk','gif','bed','question','dance']) k
  where public.daily_challenge_xp(auth.uid(), (now() at time zone 'UTC')::date, k) is not null limit 1;
select public.complete_daily((now() at time zone 'UTC')::date, (select k from today_key));
select public.complete_daily((now() at time zone 'UTC')::date, (select k from today_key));
do $$ begin assert (select count(*) from public.daily_completions) = 1 and (select cash from public.daily_completions) = 50, 'counted once, $50'; end $$;
select pg_temp.refused($$select public.complete_daily((now() at time zone 'UTC')::date, 'not-a-challenge')$$, 'made-up challenge');
select pg_temp.refused($$select public.complete_daily('2026-01-01', 'water')$$, 'a day long gone');
select pg_temp.refused($$insert into public.daily_completions (crew_id, user_id, day, challenge_key, xp, cash) values ((select id from code_holder), auth.uid(), '2026-12-15', 'zz', 200, 500)$$, 'insert a daily directly');

-- ── crews: one crew per player, and a full crew's code is dead ──
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$select public.create_crew('Second home', null)$$, 'a player in a crew starts another');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.refused($$select public.join_crew((select invite_code from code_holder))$$, 'a player in a crew joins again');
reset role;
do $$ begin
  assert (select invite_code from public.crews where id = (select id from code_holder)) <> (select invite_code from code_holder),
    'the code changes once the crew is full, so an old code lets nobody in later';
  assert (select length(invite_code) from public.crews where id = (select id from code_holder)) = 8, 'eight-character codes';
end $$;
set role authenticated;

-- ── achievements can't be bought with rows you write now and delete later ──
create or replace function pg_temp.key_for(u uuid, d date) returns text language sql as $$
  select k from unnest(array['voice-note','selfie','water','compliment','walk','note','cook','phone-free','song','memory','chore',
    'stretch','plan','thanks','hug','new-thing','photo-walk','gif','bed','question','dance']) k
  where public.daily_challenge_xp(u, d, k) is not null limit 1 $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
insert into public.money_entries (crew_id, user_id, day, kind, amount)
  select (select id from code_holder), auth.uid(), date '2000-01-01' + g, 'spent', 1 from generate_series(0, 24) g;
insert into public.missions (crew_id, created_by, assignee, category, title)
  select (select id from code_holder), auth.uid(), '11111111-1111-1111-1111-111111111111', 'date', 'Spam ' || g from generate_series(1, 12) g;
select public.complete_daily((now() at time zone 'UTC')::date + o, pg_temp.key_for(auth.uid(), (now() at time zone 'UTC')::date + o))
  from generate_series(-1, 1) o;
reset role;
set request.jwt.claim.sub = '';
do $$ begin
  assert not public.achievement_reached('22222222-2222-2222-2222-222222222222', 'money', 'America/New_York'),
    '25 back-dated money entries typed in today are one day of logging, not 25';
  assert not public.achievement_reached('22222222-2222-2222-2222-222222222222', 'sent', 'America/New_York'),
    'missions nobody accepted do not count as sent';
  assert not public.achievement_reached('22222222-2222-2222-2222-222222222222', 'streak3', 'Pacific/Kiritimati'),
    'three dailies claimed in one sitting are not a three-day streak, whatever the time zone';
end $$;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
delete from public.missions where title like 'Spam %';
delete from public.money_entries where day < '2001-01-01';

-- ── objectives: two phones ticking at once both count ──
reset role;
set request.jwt.claim.sub = '';
insert into public.missions (crew_id, created_by, assignee, category, title, status, accepted_at, objectives)
  values ((select id from code_holder), '22222222-2222-2222-2222-222222222222', null, 'heist', 'Two-phone heist', 'active', now(),
          '[{"id":"o1","text":"One","done":false},{"id":"o2","text":"Two","done":false}]');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.tick_objective((select id from public.missions where title = 'Two-phone heist'), 'o1', true);
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.tick_objective((select id from public.missions where title = 'Two-phone heist'), 'o2', true);
do $$ begin assert (select objectives from public.missions where title = 'Two-phone heist')
  = '[{"id":"o1","text":"One","done":true},{"id":"o2","text":"Two","done":true}]'::jsonb, 'both ticks kept'; end $$;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select pg_temp.refused($$select public.tick_objective((select id from public.missions where title = 'Two-phone heist'), 'o1', false)$$, 'outsider ticks');

-- ── safehouse: bought with mission cash, conditions and prices on the server ──
reset role;
select set_config('vv.trusted', 'on', false);
insert into public.missions (crew_id, created_by, assignee, category, title, status, difficulty, xp_reward, cash_reward, completed_at)
  values ((select id from code_holder), :S, :A, 'errand', 'Payday', 'completed', 5, 300, 2000, now());
-- Sam spends everything
insert into public.purchases (crew_id, item_id, buyer, seller, title, price)
  values ((select id from code_holder), null, :S, :A, 'Drain', public.cash_balance(:S));
select set_config('vv.trusted', '', false);
create temp table cash_before as select public.cash_balance(:A) as a;
grant select on cash_before to authenticated;
do $$ begin assert (select a from cash_before) >= 1200, 'Alex has cash for the test'; end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.buy_room_item('couch_thrift');
do $$ begin assert (select count(*) from public.room_items where item_key = 'couch_thrift' and placed and price = 600 and bought_by = auth.uid()) = 1, 'couch delivered and placed'; end $$;
select pg_temp.refused($$select public.buy_room_item('couch_thrift')$$, 'buy the same thing twice');
select pg_temp.refused($$select public.buy_room_item('mattress')$$, 'buy a starter piece');
select pg_temp.refused($$select public.buy_room_item('spaceship')$$, 'buy something not in the catalog');
select pg_temp.refused($$select public.buy_room_item('arcade')$$, 'buy before reaching level 10');
select pg_temp.refused($$select public.buy_room_item('safe_gold')$$, 'buy before saving $25,000');
select public.buy_room_item('piggy');  -- the couple has $12,500 saved
select public.buy_room_item('plant_cactus');
select public.buy_room_item('plant_monstera');
do $$ begin assert (select string_agg(item_key || ':' || placed, ',' order by item_key) from public.room_items where item_key like 'plant%')
  = 'plant_cactus:false,plant_monstera:true', 'a new plant takes the spot, the old one is put away'; end $$;
select pg_temp.refused($$insert into public.room_items (crew_id, item_key, bought_by, price) values ((select id from code_holder), 'tv_big', auth.uid(), 0)$$, 'insert a free TV');
select pg_temp.refused($$update public.room_items set price = 0$$, 'make a purchase free');
select pg_temp.refused($$delete from public.room_items$$, 'delete a purchase');
select public.place_room_item('couch_thrift', false);
do $$ begin assert not (select placed from public.room_items where item_key = 'couch_thrift'), 'put away'; end $$;
select pg_temp.refused($$select public.place_room_item('tv_big', true)$$, 'place something not bought');
reset role;
do $$ begin assert public.cash_balance('11111111-1111-1111-1111-111111111111') = (select a from cash_before) - 600 - 200 - 150 - 250, 'the room is paid from Alex''s cash'; end $$;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.room_items) = 4, 'Sam sees the room'; end $$;
select public.place_room_item('couch_thrift', true);  -- it's a shared room
do $$ begin assert (select placed from public.room_items where item_key = 'couch_thrift'), 'Sam puts the couch back'; end $$;
select pg_temp.refused($$select public.buy_room_item('rug_neon')$$, 'buy without cash');
reset role;
do $$ begin assert public.cash_balance('22222222-2222-2222-2222-222222222222') = 0, 'refused buy cost nothing'; end $$;
set role authenticated;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select pg_temp.refused($$select public.buy_room_item('rug_neon')$$, 'buy without a crew');

-- ── arcade: turns, order and hidden fleets are kept by the server ──
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
create temp table sea_ids (id uuid);
grant all on sea_ids to authenticated;
insert into sea_ids select public.game_invite('sea');
select pg_temp.refused($$select public.game_invite('sea')$$, 'a second Sea Battle while one is on');
select pg_temp.refused($$select public.game_invite('chess')$$, 'a game that doesn''t exist');
select pg_temp.refused($$insert into public.game_matches (crew_id, game, created_by) values (public.my_crew(), 'pool', auth.uid())$$, 'insert a game directly');
select pg_temp.refused($$update public.game_matches set winner = auth.uid()$$, 'declare yourself the winner');
select pg_temp.refused($$select public.sea_place((select id from sea_ids), '[{"r":0,"c":0,"len":5,"dir":"h"},{"r":0,"c":2,"len":4,"dir":"v"},{"r":5,"c":0,"len":3,"dir":"h"},{"r":6,"c":0,"len":3,"dir":"h"},{"r":8,"c":0,"len":2,"dir":"h"}]')$$, 'overlapping ships');
select pg_temp.refused($$select public.sea_place((select id from sea_ids), '[{"r":0,"c":6,"len":5,"dir":"h"},{"r":2,"c":0,"len":4,"dir":"v"},{"r":5,"c":5,"len":3,"dir":"h"},{"r":6,"c":5,"len":3,"dir":"h"},{"r":8,"c":5,"len":2,"dir":"h"}]')$$, 'a ship off the board');
select pg_temp.refused($$select public.sea_place((select id from sea_ids), '[{"r":0,"c":0,"len":5,"dir":"h"},{"r":2,"c":0,"len":5,"dir":"v"},{"r":5,"c":5,"len":3,"dir":"h"},{"r":6,"c":5,"len":3,"dir":"h"},{"r":8,"c":5,"len":2,"dir":"h"}]')$$, 'two carriers');
select pg_temp.refused($$select public.sea_place((select id from sea_ids), '[{"r":0.5,"c":0,"len":5,"dir":"h"},{"r":2,"c":0,"len":4,"dir":"v"},{"r":5,"c":5,"len":3,"dir":"h"},{"r":6,"c":5,"len":3,"dir":"h"},{"r":8,"c":5,"len":2,"dir":"h"}]')$$, 'half a row');
select pg_temp.refused($$select public.sea_place((select id from sea_ids), '[{"r":0,"c":0,"len":5,"dir":"h"}]')$$, 'one ship');
-- the challenger may place while waiting for an answer
select public.sea_place((select id from sea_ids), '[{"r":0,"c":0,"len":5,"dir":"h"},{"r":1,"c":0,"len":4,"dir":"h"},{"r":2,"c":0,"len":3,"dir":"h"},{"r":3,"c":0,"len":3,"dir":"h"},{"r":4,"c":0,"len":2,"dir":"h"}]');
select pg_temp.refused($$select public.sea_fire((select id from sea_ids), 50)$$, 'fire before the game starts');

set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.game_matches) + (select count(*) from public.game_secrets) = 0, 'outsider sees no games'; end $$;
select pg_temp.refused($$select public.game_answer((select id from sea_ids), true)$$, 'outsider accepts');

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$select public.sea_place((select id from sea_ids), '[{"r":5,"c":0,"len":5,"dir":"h"},{"r":6,"c":0,"len":4,"dir":"h"},{"r":7,"c":0,"len":3,"dir":"h"},{"r":8,"c":0,"len":3,"dir":"h"},{"r":9,"c":0,"len":2,"dir":"h"}]')$$, 'place before accepting');
select public.game_answer((select id from sea_ids), true);
do $$ begin assert (select status from public.game_matches where id = (select id from sea_ids)) = 'setup', 'waiting for the fleets'; end $$;
do $$ begin assert (select count(*) from public.game_secrets) = 0, 'the other fleet is hidden'; end $$;
select public.sea_place((select id from sea_ids), '[{"r":5,"c":0,"len":5,"dir":"h"},{"r":6,"c":0,"len":4,"dir":"h"},{"r":7,"c":0,"len":3,"dir":"h"},{"r":8,"c":0,"len":3,"dir":"h"},{"r":9,"c":0,"len":2,"dir":"h"}]');
select pg_temp.refused($$select public.sea_place((select id from sea_ids), '[{"r":5,"c":0,"len":5,"dir":"h"},{"r":6,"c":0,"len":4,"dir":"h"},{"r":7,"c":0,"len":3,"dir":"h"},{"r":8,"c":0,"len":3,"dir":"h"},{"r":9,"c":0,"len":2,"dir":"h"}]')$$, 'move the fleet after placing');
do $$ begin assert (select status = 'active' and turn = '22222222-2222-2222-2222-222222222222' from public.game_matches where id = (select id from sea_ids)), 'both fleets out: the challenger fires first'; end $$;
do $$ begin assert (select count(*) from public.game_secrets) = 1 and (select player from public.game_secrets) = auth.uid(), 'only my own fleet'; end $$;
select pg_temp.refused($$select public.sea_fire((select id from sea_ids), 0)$$, 'fire out of turn');

-- the rules of a turn: a hit or a sunk ship fires again; only a miss (or the last ship) ends the turn
create or replace function pg_temp.sea_turn() returns uuid language sql as $$ select turn from public.game_matches where id = (select id from sea_ids) $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (public.sea_fire((select id from sea_ids), 99))->>'hit' = 'false', 'water'; end $$;
do $$ begin assert pg_temp.sea_turn() = '11111111-1111-1111-1111-111111111111', 'a miss passes the turn'; end $$;
select pg_temp.refused($$select public.sea_fire((select id from sea_ids), 50)$$, 'fire again after a miss');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (public.sea_fire((select id from sea_ids), 0))->>'hit' = 'true', 'a hit'; end $$;
do $$ begin assert pg_temp.sea_turn() = '11111111-1111-1111-1111-111111111111', 'a hit fires again'; end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.refused($$select public.sea_fire((select id from sea_ids), 50)$$, 'the other player fires during a streak');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
declare r jsonb; c int;
begin
  foreach c in array array[1, 2, 3] loop
    r := public.sea_fire((select id from sea_ids), c);
    assert r->>'hit' = 'true' and pg_temp.sea_turn() = auth.uid(), 'still firing after hitting ' || c;
  end loop;
  r := public.sea_fire((select id from sea_ids), 4);
  assert jsonb_array_length(r->'sunk') = 5, 'carrier sunk';
  assert pg_temp.sea_turn() = auth.uid(), 'sinking a ship fires again';
  r := public.sea_fire((select id from sea_ids), 10);
  assert r->>'hit' = 'true' and pg_temp.sea_turn() = auth.uid(), 'a hit on another ship fires again';
  r := public.sea_fire((select id from sea_ids), 98);
  assert r->>'hit' = 'false' and pg_temp.sea_turn() = '22222222-2222-2222-2222-222222222222', 'the miss ends the streak';
end $$;
select pg_temp.refused($$select public.sea_fire((select id from sea_ids), 11)$$, 'fire after missing');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.refused($$select public.sea_fire((select id from sea_ids), 99)$$, 'the same cell again');
select pg_temp.refused($$select public.sea_fire((select id from sea_ids), 100)$$, 'off the map');
do $$ begin assert pg_temp.sea_turn() = auth.uid(), 'a refused shot keeps the turn'; end $$;
-- the challenger sinks the whole fleet in one streak, ships revealed as they go
do $$
declare cells int[] := array[50,51,52,53,54, 60,61,62,63, 70,71,72, 80,81,82, 90,91]; r jsonb; i int;
begin
  for i in 1 .. array_length(cells, 1) loop
    r := public.sea_fire((select id from sea_ids), cells[i]);
    assert r->>'hit' = 'true', 'hit ' || cells[i];
    if cells[i] = 54 then assert jsonb_array_length(r->'sunk') = 5, 'carrier sunk and revealed'; end if;
    if i < array_length(cells, 1) then assert pg_temp.sea_turn() = auth.uid(), 'the streak goes on at ' || cells[i]; end if;
  end loop;
end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select status = 'done' and winner = '22222222-2222-2222-2222-222222222222' and turn is null from public.game_matches where id = (select id from sea_ids)), 'last ship sunk: game over'; end $$;
do $$ begin assert (select count(*) from public.game_secrets) = 2, 'after the game both fleets are shown'; end $$;
select pg_temp.refused($$select public.sea_fire((select id from sea_ids), 33)$$, 'fire after the end');

-- pool and Skyline: the phone works out the shot, the server keeps turns and order
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
truncate sea_ids;
insert into sea_ids select public.game_invite('pool', '{"balls": []}');
select pg_temp.refused($$select public.game_move((select id from sea_ids), 0, '{}', '{}', '11111111-1111-1111-1111-111111111111')$$, 'move before an answer');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.game_answer((select id from sea_ids), true);
select pg_temp.refused($$select public.game_move((select id from sea_ids), 0, '{}', '{}', auth.uid())$$, 'move out of turn');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.refused($$select public.game_move((select id from sea_ids), 3, '{}', '{}', auth.uid())$$, 'move on an old table');
select pg_temp.refused($$select public.game_move((select id from sea_ids), 0, '{}', '{}', '33333333-3333-3333-3333-333333333333')$$, 'hand the turn to an outsider');
select pg_temp.refused($$select public.sea_fire((select id from sea_ids), 1)$$, 'fire in a pool game');
select public.game_move((select id from sea_ids), 0, '{"shot": 1}', '{"balls": [1]}', '11111111-1111-1111-1111-111111111111');
do $$ begin assert (select seq = 1 and turn = '11111111-1111-1111-1111-111111111111' and state = '{"balls": [1]}' from public.game_matches where id = (select id from sea_ids)), 'shot taken, turn passes'; end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.game_leave((select id from sea_ids));
do $$ begin assert (select status = 'done' and winner = '22222222-2222-2222-2222-222222222222' from public.game_matches where id = (select id from sea_ids)), 'resigning hands the win over'; end $$;
select public.game_leave(public.game_invite('skyline'));
do $$ begin assert (select status from public.game_matches where game = 'skyline' and mode = 'duel') = 'declined', 'a cancelled invite'; end $$;
select public.game_solo('skyline', 42);
select pg_temp.refused($$select public.game_solo('skyline', 999999)$$, 'an impossible score');
select pg_temp.refused($$select public.game_solo('sea', 3)$$, 'solo Sea Battle');

-- ── invite codes: ten wrong guesses an hour, then a wait ──
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$ begin
  for i in 1..10 loop assert (public.join_crew('WRONG' || i)).id is null, 'wrong code ' || i; end loop;
end $$;
select pg_temp.refused($$select public.join_crew('WRONG11')$$, 'the eleventh guess');
do $$ begin
  begin perform public.join_crew('WRONG12'); exception when others then assert sqlerrm like '%Too many tries%', 'says why: ' || sqlerrm; return; end;
  raise exception 'NOT REFUSED: twelfth guess';
end $$;
reset role;
do $$ begin assert (select count(*) from public.join_attempts) = 11, 'ten guesses here, one by the intruder; refused ones not counted'; end $$;
set role authenticated;
select pg_temp.refused($$select * from public.join_attempts$$, 'read the guess log') ;

-- ── the outsider: sees nothing, can touch nothing ──
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.missions) + (select count(*) from public.places) + (select count(*) from public.gifts)
  + (select count(*) from public.savings_snapshots) + (select count(*) from public.money_entries) + (select count(*) from public.purchases)
  + (select count(*) from public.shop_items) + (select count(*) from public.daily_completions) + (select count(*) from public.mission_secrets)
  + (select count(*) from public.gift_secrets) + (select count(*) from storage.objects) + (select count(*) from public.room_items) + (select count(*) from public.game_matches) + (select count(*) from public.game_secrets) + (select count(*) from public.events) = 0, 'outsider sees none'; end $$;
select pg_temp.refused($$insert into public.places (crew_id, user_id, name, kind, lat, lng) values ((select id from code_holder), auth.uid(), 'x', 'work', 1, 1)$$, 'outsider writes a place');
select pg_temp.refused($$select public.buy_item((select id from shop_items limit 1))$$, 'outsider buys');
select pg_temp.refused($$select public.reveal_mission('00000000-0000-0000-0000-000000000000')$$, 'outsider reveals');
reset role;
set request.jwt.claim.sub = '';
set role anon;
select pg_temp.refused($$select public.join_crew('ABCDEF')$$, 'anonymous calls a function');
select pg_temp.refused($$select public.buy_room_item('rug_neon')$$, 'anonymous buys for a room');
select pg_temp.refused($$select public.game_invite('sea')$$, 'anonymous starts a game');
select pg_temp.refused($$select * from public.game_secrets$$, 'anonymous reads fleets');
select pg_temp.refused($$select * from public.missions$$, 'anonymous reads');
select pg_temp.refused($$select * from public.events$$, 'anonymous reads the calendar');
reset role;
-- ── privacy: deletes reach only the couple they belong to ──
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.places (crew_id, user_id, name, kind, lat, lng) values ((select id from code_holder), auth.uid(), 'Tombstone test', 'work', 40.7, -74.0);
create temp table gone_place as select id from public.places where name = 'Tombstone test';
grant select on gone_place to authenticated;
delete from public.places where name = 'Tombstone test';
do $$ begin assert (select count(*) from public.deleted_rows where tbl = 'places' and row_id = (select id::text from gone_place)) = 1, 'our couple hears about the delete'; end $$;
select pg_temp.refused($$insert into public.deleted_rows (crew_id, tbl, row_id) values ((select id from code_holder), 'places', 'x')$$, 'a phone forges a delete');
select pg_temp.refused($$update public.deleted_rows set row_id = 'x'$$, 'a phone edits a delete note');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.deleted_rows) = 0, 'another couple hears nothing'; end $$;

-- ── privacy: how precisely each person shares where they are ──
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
reset role;
do $$ begin assert (select location_level from public.profiles where id = '44444444-4444-4444-4444-444444444444') = 'city', 'city only by default'; end $$;
do $$ begin assert (select not location_chosen and not share_location from public.profiles where id = '44444444-4444-4444-4444-444444444444'), 'off until the person chooses'; end $$;
set role authenticated;
update public.profiles set location_level = 'city' where id = auth.uid();
update public.profiles set lat = 40.74113, lng = -73.98972 where id = auth.uid();
do $$ begin assert (select lat is null and lng is null from public.profiles where id = auth.uid()), 'city level keeps no coordinates'; end $$;
update public.profiles set location_level = 'approx', lat = 40.74113, lng = -73.98972 where id = auth.uid();
do $$ begin assert (select lat = 40.74 and lng = -73.98 and share_location from public.profiles where id = auth.uid()), 'approx is rounded by the server too'; end $$;
update public.profiles set location_level = 'precise', lat = 40.74113, lng = -73.98972 where id = auth.uid();
do $$ begin assert (select lat = 40.74113 from public.profiles where id = auth.uid()), 'precise kept as is'; end $$;
update public.profiles set location_level = 'city' where id = auth.uid();
do $$ begin assert (select lat is null and location_at is null and not share_location from public.profiles where id = auth.uid()), 'back to city wipes the last point'; end $$;
-- an old app version only knows the share switch
update public.profiles set share_location = true where id = auth.uid();
do $$ begin assert (select location_level from public.profiles where id = auth.uid()) = 'precise', 'old switch on = precise'; end $$;
update public.profiles set share_location = false where id = auth.uid();
do $$ begin assert (select location_level from public.profiles where id = auth.uid()) = 'city', 'old switch off = city'; end $$;
select pg_temp.refused($$update public.profiles set location_level = 'everywhere' where id = auth.uid()$$, 'an unknown level');

-- ── privacy: city and time zone ──
update public.profiles set city = 'Kyiv', city_lat = 50.4501234, city_lng = 30.5234567, time_zone = 'Europe/Kyiv' where id = auth.uid();
do $$ begin assert (select city_lat = 50.45 and city_lng = 30.52 from public.profiles where id = auth.uid()), 'city point rounded to ~1 km'; end $$;
update public.profiles set time_zone = 'America/Argentina/Buenos_Aires' where id = auth.uid();
update public.profiles set time_zone = 'Etc/GMT+5' where id = auth.uid();
select pg_temp.refused($$update public.profiles set time_zone = 'not a zone; drop' where id = auth.uid()$$, 'a junk time zone');
select pg_temp.refused($$update public.profiles set city = repeat('x', 81) where id = auth.uid()$$, 'a very long city');

-- ── privacy: the couple's way of life ──
update public.crews set mode = 'long_distance' where id = (select id from code_holder);
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
update public.crews set mode = 'hybrid' where id = (select id from code_holder);
do $$ begin assert (select mode from public.crews where id = (select id from code_holder)) = 'hybrid', 'either partner changes the mode'; end $$;
select pg_temp.refused($$update public.crews set mode = 'complicated' where id = (select id from code_holder)$$, 'an unknown mode');
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select pg_temp.untouched($$update public.crews set mode = 'together' where id = (select id from code_holder)$$, 'another couple sets our mode');

-- ── privacy: reminder log is server-only ──
select pg_temp.refused($$select * from public.reminder_log$$, 'a phone reads the reminder log');
reset role;
insert into public.reminder_log (user_id, kind, day) values ('11111111-1111-1111-1111-111111111111', 'daily', '2026-12-16');
do $$ declare n int; begin
  insert into public.reminder_log (user_id, kind, day) values ('11111111-1111-1111-1111-111111111111', 'daily', '2026-12-16') on conflict do nothing;
  get diagnostics n = row_count; assert n = 0, 'the same reminder twice is skipped';
end $$;

-- ── finance 2.0: categories, budgets, bills, goals ──
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
create temp table fin_before as select count(*) as n, coalesce(sum(amount), 0) as total from public.money_entries;
do $$ begin assert not exists (select 1 from public.money_entries where scope <> 'personal'), 'old entries stay personal'; end $$;
insert into public.money_entries (crew_id, user_id, day, kind, amount, category, scope) values ((select id from code_holder), auth.uid(), '2026-12-10', 'spent', 80, 'groceries', 'shared');
select pg_temp.refused($$insert into public.money_entries (crew_id, user_id, day, kind, amount, scope) values ((select id from code_holder), auth.uid(), '2026-12-10', 'spent', 1, 'ours')$$, 'unknown scope');
-- "only me": a personal entry the partner's app never receives
insert into public.money_entries (crew_id, user_id, day, kind, amount, category, note, private) values ((select id from code_holder), auth.uid(), '2026-12-11', 'spent', 42, 'fun', 'Surprise for Sam', true);
insert into public.money_entries (crew_id, user_id, day, kind, amount, category, note) values ((select id from code_holder), auth.uid(), '2026-12-11', 'spent', 7, 'food', 'Coffee to hide later');
select pg_temp.refused($$insert into public.money_entries (crew_id, user_id, day, kind, amount, scope, private) values ((select id from code_holder), auth.uid(), '2026-12-10', 'spent', 1, 'shared', true)$$, 'shared money kept to oneself');
do $$ begin assert (select count(*) from public.money_entries where note in ('Surprise for Sam', 'Coffee to hide later')) = 2, 'I see my own entries, hidden or not'; end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert not exists (select 1 from public.money_entries where note = 'Surprise for Sam'), 'the partner never reads an only-me entry'; end $$;
do $$ begin assert exists (select 1 from public.money_entries where note = 'Coffee to hide later'), 'the partner reads a visible one'; end $$;
select pg_temp.untouched($$update public.money_entries set private = false where note = 'Surprise for Sam'$$, 'the partner reveals my entry');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update public.money_entries set private = true where note = 'Coffee to hide later';
reset role;
do $$ begin assert exists (select 1 from public.deleted_rows where tbl = 'money_entries' and row_id = (select id::text from public.money_entries where note = 'Coffee to hide later')), 'hiding leaves a note so the partner''s app looks again'; end $$;
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert not exists (select 1 from public.money_entries where note = 'Coffee to hide later'), 'hidden later: gone for the partner'; end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
delete from public.money_entries where note in ('Surprise for Sam', 'Coffee to hide later');
-- own categories: either of us adds and renames, nobody deletes, labels stay unique
insert into public.money_categories (crew_id, user_id, kind, label, icon) values ((select id from code_holder), auth.uid(), 'spent', 'Cat food', 'heart');
select pg_temp.refused($$insert into public.money_categories (crew_id, user_id, kind, label) values ((select id from code_holder), auth.uid(), 'spent', ' cat FOOD ')$$, 'same label twice');
select pg_temp.refused($$insert into public.money_categories (crew_id, user_id, kind, label) values ((select id from code_holder), auth.uid(), 'spent', '')$$, 'empty label');
-- budgets: shared and my own
insert into public.budgets (crew_id, user_id, owner, category, amount) values ((select id from code_holder), auth.uid(), null, 'groceries', 600);
insert into public.budgets (crew_id, user_id, owner, category, amount) values ((select id from code_holder), auth.uid(), auth.uid(), null, 900);
select pg_temp.refused($$insert into public.budgets (crew_id, user_id, owner, category, amount) values ((select id from code_holder), auth.uid(), null, 'groceries', 700)$$, 'second shared groceries budget');
select pg_temp.refused($$insert into public.budgets (crew_id, user_id, owner, category, amount) values ((select id from code_holder), auth.uid(), '22222222-2222-2222-2222-222222222222', null, 100)$$, 'a budget for my partner');
select pg_temp.refused($$insert into public.budgets (crew_id, user_id, owner, category, amount) values ((select id from code_holder), auth.uid(), null, 'fun', 0)$$, 'zero budget');
-- bills: rent on the 31st, shared; a gym membership of my own
insert into public.recurring (crew_id, user_id, owner, kind, name, amount, category, cadence, first_due) values
  ((select id from code_holder), auth.uid(), null, 'spent', 'Rent', 2400, 'rent', 'monthly', '2027-01-31'),
  ((select id from code_holder), auth.uid(), auth.uid(), 'spent', 'Gym', 45, 'fun', 'monthly', '2027-01-05');
select pg_temp.refused($$insert into public.recurring (crew_id, user_id, owner, kind, name, amount, cadence, first_due, paid_through) values ((select id from code_holder), auth.uid(), null, 'spent', 'x', 1, 'monthly', '2027-01-01', '2027-06-01')$$, 'set paid_through by hand');
select pg_temp.refused($$update public.recurring set paid_through = '2030-01-01' where name = 'Rent'$$, 'move paid_through by hand');
select pg_temp.refused($$insert into public.recurring (crew_id, user_id, owner, kind, name, amount, cadence, first_due) values ((select id from code_holder), auth.uid(), null, 'spent', 'x', 1, 'daily', '2027-01-01')$$, 'unknown cadence');
do $$ begin assert public.recurring_due('2027-01-31', 'monthly', 1) = '2027-02-28' and public.recurring_due('2027-01-31', 'monthly', 2) = '2027-03-31'
  and public.recurring_due('2027-01-05', 'weekly', 2) = '2027-01-19' and public.recurring_due('2028-02-29', 'yearly', 1) = '2029-02-28', 'due dates'; end $$;
-- pay January (a bit more than planned), cannot pay it twice, cannot jump March over February
select public.settle_recurring((select id from public.recurring where name = 'Rent'), '2027-01-31', 2410.5, '2027-01-30', '');
do $$ begin assert (select count(*) from public.money_entries where recurring_id is not null and due_day = '2027-01-31' and amount = 2410.50
  and scope = 'shared' and kind = 'spent' and category = 'rent' and note = 'Rent' and day = '2027-01-30' and user_id = auth.uid()) = 1, 'rent paid as a real shared entry'; end $$;
select pg_temp.refused($$select public.settle_recurring((select id from public.recurring where name = 'Rent'), '2027-01-31', 2400)$$, 'pay the same due date twice');
select pg_temp.refused($$select public.settle_recurring((select id from public.recurring where name = 'Rent'), '2027-03-31', 2400)$$, 'jump over February');
select pg_temp.refused($$insert into public.money_entries (crew_id, user_id, day, kind, amount, recurring_id, due_day) values ((select id from code_holder), auth.uid(), '2027-01-31', 'spent', 1, (select id from public.recurring where name = 'Rent'), '2027-01-31')$$, 'a second entry for a settled due date');
-- Sam skips February of the shared rent, then pays March
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select public.settle_recurring((select id from public.recurring where name = 'Rent'), '2027-02-28')) is null, 'skip makes no entry'; end $$;
do $$ begin assert (select paid_through from public.recurring where name = 'Rent') = '2027-02-28', 'February closed'; end $$;
select public.settle_recurring((select id from public.recurring where name = 'Rent'), '2027-03-31', 2400, '2027-03-31', 'March rent');
do $$ begin assert (select user_id from public.money_entries where due_day = '2027-03-31') = auth.uid(), 'Sam paid March'; end $$;
-- moving the schedule restarts it from the new date, never reopening a paid one
update public.recurring set first_due = '2027-04-15' where name = 'Rent';
do $$ begin assert (select paid_through from public.recurring where name = 'Rent') = '2027-04-14', 'rescheduled from Apr 15'; end $$;
update public.recurring set first_due = '2027-03-01' where name = 'Rent';
do $$ begin assert (select paid_through from public.recurring where name = 'Rent') = '2027-03-31', 'March stays paid after moving back'; end $$;
update public.recurring set amount = 2500 where name = 'Rent';
do $$ begin assert (select paid_through from public.recurring where name = 'Rent') = '2027-03-31', 'a new amount keeps the schedule'; end $$;
-- but never Alex's own gym, and never Alex's own budget
select pg_temp.refused($$select public.settle_recurring((select id from public.recurring where name = 'Gym'), '2027-01-05', 45)$$, 'settle partner''s own bill');
select pg_temp.untouched($$update public.budgets set amount = 1 where owner is not null$$, 'edit partner''s own budget');
select pg_temp.untouched($$delete from public.recurring where name = 'Gym'$$, 'delete partner''s own bill');
update public.budgets set amount = 650 where owner is null and category = 'groceries';
do $$ begin assert (select amount from public.budgets where owner is null) = 650, 'Sam edits the shared budget'; end $$;
update public.money_categories set label = 'Pet food' where label = 'Cat food';
select pg_temp.untouched($$delete from public.money_categories$$, 'categories are archived, not deleted');
-- goals: shared, put money aside; my own goal stays mine
insert into public.savings_goals (crew_id, user_id, owner, title, target, target_day) values ((select id from code_holder), auth.uid(), null, 'Japan', 8000, '2027-10-01');
insert into public.goal_moves (crew_id, goal_id, user_id, day, amount) values ((select id from code_holder), (select id from public.savings_goals where title = 'Japan'), auth.uid(), '2026-12-01', 500);
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.goal_moves (crew_id, goal_id, user_id, day, amount) values ((select id from code_holder), (select id from public.savings_goals where title = 'Japan'), auth.uid(), '2026-12-15', 300);
insert into public.savings_goals (crew_id, user_id, owner, title, target, tracks) values ((select id from code_holder), auth.uid(), auth.uid(), 'New laptop', 2000, 'account');
select pg_temp.refused($$insert into public.savings_goals (crew_id, user_id, title, target, tracks) values ((select id from code_holder), auth.uid(), 'x', 10, 'stocks')$$, 'unknown way to track');
select pg_temp.refused($$insert into public.goal_moves (crew_id, goal_id, user_id, day, amount) values ((select id from code_holder), (select id from public.savings_goals where title = 'Japan'), auth.uid(), '2026-12-15', 0)$$, 'zero move');
select pg_temp.untouched($$update public.goal_moves set amount = 1 where user_id <> auth.uid()$$, 'edit partner''s move');
do $$ begin assert (select sum(amount) from public.goal_moves) = 800, 'both put money aside'; end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.refused($$insert into public.goal_moves (crew_id, goal_id, user_id, day, amount) values ((select id from code_holder), (select id from public.savings_goals where title = 'New laptop'), auth.uid(), '2026-12-15', 10)$$, 'put money into partner''s own goal');
select pg_temp.untouched($$update public.savings_goals set target = 1 where owner is not null$$, 'edit partner''s own goal');
-- outsiders see and settle nothing
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.budgets) + (select count(*) from public.recurring) + (select count(*) from public.savings_goals)
  + (select count(*) from public.goal_moves) + (select count(*) from public.money_categories) = 0, 'intruder sees no finances'; end $$;
select pg_temp.refused($$select public.settle_recurring((select id from public.recurring limit 1), '2027-04-30', 1)$$, 'intruder settles a bill');
reset role;
select pg_temp.refused($$select public.settle_recurring('00000000-0000-0000-0000-000000000000', '2027-04-30', 1)$$, 'no bill');
do $$ begin assert (select count(*) from public.money_entries where recurring_id is null and due_day is null) >= (select n from fin_before), 'old entries untouched'; end $$;
set role authenticated;

-- ── shared life planner: to-dos, chores, lists ──
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.task_lists (crew_id, created_by, title, kind) values ((select id from code_holder), auth.uid(), 'Groceries', 'grocery');
insert into public.tasks (crew_id, created_by, list_id, title) values
  ((select id from code_holder), auth.uid(), (select id from public.task_lists where title = 'Groceries'), 'Oat milk'),
  ((select id from code_holder), auth.uid(), (select id from public.task_lists where title = 'Groceries'), 'Eggs');
insert into public.tasks (crew_id, created_by, title, assignee, due_day, remind) values
  ((select id from code_holder), auth.uid(), 'Call the landlord', :S, '2027-01-04', true);
insert into public.tasks (crew_id, created_by, title, due_day, repeat) values
  ((select id from code_holder), auth.uid(), 'Pay the cleaner', '2027-01-31', 'monthly'),
  ((select id from code_holder), auth.uid(), 'Laundry', '2027-01-02', 'weekly');
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, title) values ((select id from code_holder), '22222222-2222-2222-2222-222222222222', 'x')$$, 'a to-do in the partner''s name');
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, title) values ((select id from code_holder), auth.uid(), '  ')$$, 'an empty to-do');
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, title, repeat) values ((select id from code_holder), auth.uid(), 'x', 'weekly')$$, 'a chore with no date');
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, title, at_time) values ((select id from code_holder), auth.uid(), 'x', '09:00')$$, 'a time with no date');
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, title, due_day, repeat) values ((select id from code_holder), auth.uid(), 'x', '2027-01-01', 'hourly')$$, 'unknown repeat');
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, title, assignee) values ((select id from code_holder), auth.uid(), 'x', '33333333-3333-3333-3333-333333333333')$$, 'an outsider takes it on');
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, list_id, title, due_day) values ((select id from code_holder), auth.uid(), (select id from public.task_lists where title = 'Groceries'), 'x', '2027-01-01')$$, 'a list item with a date');
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, title, last_done_by) values ((select id from code_holder), auth.uid(), 'x', auth.uid())$$, 'write who ticked it off');
select pg_temp.refused($$update public.tasks set repeat_anchor = '2020-01-01' where title = 'Laundry'$$, 'move the anchor by hand');
do $$ begin assert (select repeat_anchor from public.tasks where title = 'Pay the cleaner') = '2027-01-31', 'repeats count from the date set'; end $$;
-- the partner ticks a list item; the server writes who and when
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.tasks) = 5 and (select count(*) from public.task_lists) = 1, 'the partner sees the whole plan'; end $$;
update public.tasks set done_at = '2000-01-01' where title = 'Eggs';
do $$ begin assert (select done_by = auth.uid() and done_at > now() - interval '1 minute' from public.tasks where title = 'Eggs'), 'ticked off now, by Sam'; end $$;
select pg_temp.refused($$update public.tasks set done_at = now() where title = 'Laundry'$$, 'a chore is ticked off with complete_task');
-- chores: weekly, early, late, and two phones at once
do $$ begin assert public.complete_task((select id from public.tasks where title = 'Laundry'), '2027-01-02', current_date) is not null, 'done'; end $$;
do $$ begin assert (select due_day from public.tasks where title = 'Laundry') = (select '2027-01-02'::date + 7 * (greatest(0, (greatest('2027-01-02'::date, current_date) - '2027-01-02'::date) / 7) + 1)), 'laundry moves to the next week after today or its date';
  assert (select last_done_by = auth.uid() and last_done_on = current_date and repeat_anchor = '2027-01-02' from public.tasks where title = 'Laundry'), 'noted who did it; the anchor stays'; end $$;
select pg_temp.refused($$select public.complete_task((select id from public.tasks where title = 'Laundry'), '2027-01-02', current_date)$$, 'the second phone ticks the same date');
select pg_temp.refused($$select public.complete_task((select id from public.tasks where title = 'Call the landlord'), '2027-01-04', current_date)$$, 'complete_task on a one-off to-do');
select pg_temp.refused($$select public.complete_task((select id from public.tasks where title = 'Pay the cleaner'), '2027-01-31', current_date + 30)$$, 'a phone a month ahead');
-- months clamp and come back: Jan 31, Feb 28, Mar 31
do $$ begin assert public.task_due('2027-01-31', 'monthly', 1) = '2027-02-28' and public.task_due('2027-01-31', 'monthly', 2) = '2027-03-31'
  and public.task_due('2027-01-02', 'weekly', 2) = '2027-01-16' and public.task_due('2027-01-02', 'daily', 3) = '2027-01-05', 'repeat dates'; end $$;
-- editing the date restarts the repeats from it
update public.tasks set due_day = '2027-02-15' where title = 'Pay the cleaner';
do $$ begin assert (select repeat_anchor from public.tasks where title = 'Pay the cleaner') = '2027-02-15', 'a new date is the new anchor'; end $$;
update public.tasks set repeat = 'none' where title = 'Pay the cleaner';
do $$ begin assert (select repeat_anchor is null from public.tasks where title = 'Pay the cleaner'), 'no repeat, no anchor'; end $$;
-- a to-do becomes a mission: one row pointing at it, only this couple's
insert into public.missions (crew_id, created_by, assignee, category, title) values ((select id from code_holder), auth.uid(), :A, 'errand', 'Operation Landlord');
update public.tasks set mission_id = (select id from public.missions where title = 'Operation Landlord') where title = 'Call the landlord';
select pg_temp.refused($$update public.tasks set mission_id = (select id from public.missions where title = 'Operation Landlord') where title = 'Laundry'$$, 'two to-dos on one mission');
-- another couple sees and changes nothing, and cannot point at our things
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ begin assert (select count(*) from public.tasks) + (select count(*) from public.task_lists) = 0, 'another couple sees no plan'; end $$;
select pg_temp.untouched($$update public.tasks set title = 'x'$$, 'another couple edits our to-dos');
select pg_temp.untouched($$delete from public.task_lists$$, 'another couple deletes our lists');
select pg_temp.refused($$select public.complete_task((select id from public.tasks limit 1), '2027-01-02', current_date)$$, 'another couple ticks our chore');
insert into public.task_lists (crew_id, created_by, title) values ((select id from other_crew), auth.uid(), 'Theirs');
reset role;
insert into public.missions (crew_id, created_by, assignee, category, title) values ((select id from other_crew), '55555555-5555-5555-5555-555555555555', null, 'heist', 'Their job');
create temp table theirs as select (select id from public.task_lists where title = 'Theirs') as list, (select id from public.missions where title = 'Their job') as mission;
grant select on theirs to authenticated;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, list_id, title) values ((select id from code_holder), auth.uid(), (select list from theirs), 'x')$$, 'an item on another couple''s list');
select pg_temp.refused($$update public.tasks set mission_id = (select mission from theirs) where title = 'Laundry'$$, 'a mission of another couple');
-- deleting a list takes its items; deleting the mission keeps the to-do
delete from public.task_lists where title = 'Groceries';
do $$ begin assert (select count(*) from public.tasks where list_id is not null) = 0 and (select count(*) from public.tasks) = 3, 'list gone with its items, to-dos stay'; end $$;
reset role;
delete from public.missions where title = 'Operation Landlord';
do $$ begin assert (select mission_id is null from public.tasks where title = 'Call the landlord'), 'the to-do outlives its mission'; end $$;
set role authenticated;

-- ── future together: shared goals, milestones are to-dos, money is a shared savings goal ──
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.savings_goals (crew_id, user_id, owner, title, target) values ((select id from code_holder), auth.uid(), null, 'Deposit', 15000);
insert into public.future_goals (crew_id, created_by, title, note, icon, target_day, savings_goal_id)
  values ((select id from code_holder), auth.uid(), 'Our own place', 'Two bedrooms, near the park', 'home', '2028-06-01', (select id from public.savings_goals where title = 'Deposit'));
insert into public.tasks (crew_id, created_by, title, assignee, due_day, goal_id) values
  ((select id from code_holder), auth.uid(), 'Get pre-approved', :A, '2027-09-01', (select id from public.future_goals where title = 'Our own place')),
  ((select id from code_holder), auth.uid(), 'Pick three neighbourhoods', :S, null, (select id from public.future_goals where title = 'Our own place'));
select pg_temp.refused($$insert into public.future_goals (crew_id, created_by, title) values ((select id from code_holder), '22222222-2222-2222-2222-222222222222', 'x')$$, 'a goal in the partner''s name');
select pg_temp.refused($$insert into public.future_goals (crew_id, created_by, title) values ((select id from code_holder), auth.uid(), '')$$, 'an empty goal');
select pg_temp.refused($$insert into public.future_goals (crew_id, created_by, title, savings_goal_id) values ((select id from code_holder), auth.uid(), 'x', (select id from public.savings_goals where title = 'Deposit'))$$, 'one savings goal for two goals');
select pg_temp.refused($$insert into public.future_goals (crew_id, created_by, title, savings_goal_id) values ((select id from code_holder), auth.uid(), 'x', (select id from public.savings_goals where title = 'New laptop'))$$, 'someone''s own savings goal as the money part');
select pg_temp.refused($$insert into public.future_goals (crew_id, created_by, title, icon) values ((select id from code_holder), auth.uid(), 'x', '<script>')$$, 'an icon that is not a name');
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, list_id, title, goal_id) values ((select id from code_holder), auth.uid(), null, 'x', '00000000-0000-0000-0000-000000000000')$$, 'a milestone of no goal');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
update public.future_goals set target_day = '2028-09-01' where title = 'Our own place';
do $$ begin assert (select target_day from public.future_goals where title = 'Our own place') = '2028-09-01', 'the partner moves the date'; end $$;
update public.tasks set done_at = now() where title = 'Pick three neighbourhoods';
do $$ begin assert (select count(*) from public.tasks where goal_id is not null and done_at is not null) = 1, 'a milestone is a to-do she ticks off'; end $$;
-- another couple sees nothing and cannot attach to it
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ begin assert (select count(*) from public.future_goals) = 0, 'another couple sees no goals'; end $$;
select pg_temp.untouched($$update public.future_goals set title = 'x'$$, 'another couple edits our goal');
reset role;
create temp table our_goal as select id from public.future_goals where title = 'Our own place';
grant select on our_goal to authenticated;
set role authenticated;
select pg_temp.refused($$insert into public.tasks (crew_id, created_by, title, goal_id) values ((select id from other_crew), auth.uid(), 'x', (select id from our_goal))$$, 'a milestone on another couple''s goal');
-- deleting the goal keeps its milestones as to-dos and the savings goal with its money
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
delete from public.future_goals where title = 'Our own place';
do $$ begin assert (select count(*) from public.tasks where title in ('Get pre-approved', 'Pick three neighbourhoods') and goal_id is null) = 2
  and (select count(*) from public.savings_goals where title = 'Deposit') = 1, 'milestones and savings outlive the goal'; end $$;

-- ── decision center: options with costs, private answers shown only when both are in, the final call ──
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.decisions (crew_id, created_by, title, note, due_day) values ((select id from code_holder), auth.uid(), 'Where to live', 'The lease ends in June', '2027-04-01');
insert into public.decision_options (crew_id, decision_id, created_by, title, cost) values
  ((select id from code_holder), (select id from public.decisions where title = 'Where to live'), auth.uid(), 'Stay in Brooklyn', 3300),
  ((select id from code_holder), (select id from public.decisions where title = 'Where to live'), auth.uid(), 'Move to Queens', 2600);
create temp table dc as select (select id from public.decisions where title = 'Where to live') as d,
  (select id from public.decision_options where title = 'Stay in Brooklyn') as bk, (select id from public.decision_options where title = 'Move to Queens') as qn;
select pg_temp.refused($$insert into public.decisions (crew_id, created_by, title) values ((select id from code_holder), '22222222-2222-2222-2222-222222222222', 'x')$$, 'a decision in the partner''s name');
select pg_temp.refused($$insert into public.decisions (crew_id, created_by, title) values ((select id from code_holder), auth.uid(), ' ')$$, 'a decision without a title');
select pg_temp.refused($$insert into public.decision_options (crew_id, decision_id, created_by, title, cost) values ((select id from code_holder), (select d from dc), auth.uid(), 'x', -1)$$, 'a negative cost');
select pg_temp.refused($$update public.decisions set answered = array[auth.uid()] where id = (select d from dc)$$, 'write who has answered');
-- Alex answers: a draft first, then sends it (the server stamps when)
insert into public.decision_answers (crew_id, decision_id, user_id, scores, priorities, concerns, compromise)
  values ((select id from code_holder), (select d from dc), auth.uid(), jsonb_build_object((select bk from dc)::text, 5, (select qn from dc)::text, 2), 'A short commute', 'Moving costs', 'Queens if it has a yard');
select pg_temp.refused($$update public.decision_answers set scores = jsonb_build_object((select bk from dc)::text, 6) where user_id = auth.uid()$$, 'a score of 6');
select pg_temp.refused($$update public.decision_answers set scores = jsonb_build_object((select bk from dc)::text, 'love') where user_id = auth.uid()$$, 'a score that is not a number');
select pg_temp.refused($$insert into public.decision_answers (crew_id, decision_id, user_id) values ((select id from code_holder), (select d from dc), '22222222-2222-2222-2222-222222222222')$$, 'an answer in the partner''s name');
do $$ begin assert (select cardinality(answered) from public.decisions where title = 'Where to live') = 0, 'a draft is not an answer'; end $$;
update public.decision_answers set submitted_at = '2000-01-01' where user_id = auth.uid();
do $$ begin assert (select submitted_at > now() - interval '1 minute' from public.decision_answers where user_id = auth.uid()), 'sent now, whatever the phone says';
  assert (select answered = array[auth.uid()] from public.decisions where title = 'Where to live'), 'the decision notes who has answered'; end $$;
-- before Sam answers: Sam sees that Alex has answered, not what
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.decision_answers) = 0, 'the partner cannot read an answer before sending theirs';
  assert (select cardinality(answered) = 1 from public.decisions where title = 'Where to live'), '…but sees that it was sent';
  assert not public.decision_revealed((select d from dc)), 'not revealed yet'; end $$;
select pg_temp.untouched($$update public.decision_answers set priorities = 'x'$$, 'the partner edits my answer');
select pg_temp.untouched($$delete from public.decision_answers$$, 'the partner deletes my answer');
insert into public.decision_options (crew_id, decision_id, created_by, title, cost) values ((select id from code_holder), (select d from dc), auth.uid(), 'Rent in Jersey City', 2400);
insert into public.decision_answers (crew_id, decision_id, user_id, scores, max_cost)
  values ((select id from code_holder), (select d from dc), auth.uid(), jsonb_build_object((select bk from dc)::text, 3, (select qn from dc)::text, 4), 3000);
do $$ begin assert (select count(*) from public.decision_answers) = 1 and not public.decision_revealed((select d from dc)), 'Sam''s draft reveals nothing'; end $$;
update public.decision_answers set submitted_at = now() where user_id = auth.uid();
do $$ begin assert public.decision_revealed((select d from dc)) and (select count(*) from public.decision_answers) = 2, 'both in: both answers are visible'; end $$;
-- once both are in, the answers stay as they are
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select count(*) from public.decision_answers) = 2, 'Alex sees both too'; end $$;
select pg_temp.refused($$update public.decision_answers set priorities = 'changed my mind' where user_id = auth.uid()$$, 'changing an answer after both are in');
select pg_temp.untouched($$delete from public.decision_answers where user_id = auth.uid()$$, 'taking an answer back after both are in');
-- the final call: one of this decision's options, stamped with who and when
insert into public.decisions (crew_id, created_by, title) values ((select id from code_holder), auth.uid(), 'Name the dog');
insert into public.decision_options (crew_id, decision_id, created_by, title) values ((select id from code_holder), (select id from public.decisions where title = 'Name the dog'), auth.uid(), 'Biscuit');
select pg_temp.refused($$update public.decisions set final_option_id = (select id from public.decision_options where title = 'Biscuit') where title = 'Where to live'$$, 'an option of another decision');
update public.decisions set final_option_id = (select qn from dc), final_note = 'Cheaper, and closer to Sam''s work', decided_at = '2000-01-01' where title = 'Where to live';
do $$ begin assert (select decided_by = auth.uid() and decided_at > now() - interval '1 minute' and final_option_id = (select qn from dc) from public.decisions where title = 'Where to live'), 'decided now, by Alex'; end $$;
-- before both are in, an answer can change; a score for an option deleted since is dropped
insert into public.decision_answers (crew_id, decision_id, user_id, scores)
  values ((select id from code_holder), (select id from public.decisions where title = 'Name the dog'), auth.uid(), jsonb_build_object((select id from public.decision_options where title = 'Biscuit')::text, 4));
delete from public.decision_options where title = 'Biscuit';
update public.decision_answers set priorities = 'Something short' where decision_id = (select id from public.decisions where title = 'Name the dog');
do $$ begin assert (select scores = '{}'::jsonb and priorities = 'Something short' from public.decision_answers where decision_id = (select id from public.decisions where title = 'Name the dog')), 'an answer changes before both are in; old scores go'; end $$;
delete from public.decision_answers where decision_id = (select id from public.decisions where title = 'Name the dog');
do $$ begin assert (select count(*) from public.decision_answers where decision_id = (select id from public.decisions where title = 'Name the dog')) = 0, 'and can be taken back'; end $$;
-- another couple sees nothing and cannot add to ours
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$ begin assert (select count(*) from public.decisions) + (select count(*) from public.decision_options) + (select count(*) from public.decision_answers) = 0, 'another couple sees no decisions'; end $$;
select pg_temp.untouched($$update public.decisions set title = 'x'$$, 'another couple edits our decision');
select pg_temp.refused($$insert into public.decision_options (crew_id, decision_id, created_by, title) values ((select id from other_crew), (select d from dc), auth.uid(), 'x')$$, 'an option on another couple''s decision');
select pg_temp.refused($$insert into public.decision_answers (crew_id, decision_id, user_id) values ((select id from other_crew), (select d from dc), auth.uid())$$, 'an answer on another couple''s decision');
do $$ begin assert not public.decision_revealed((select d from dc)), 'another couple learns nothing from revealed()'; end $$;
-- deleting a decision takes its options and answers
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
delete from public.decisions where title = 'Where to live';
reset role;
do $$ begin assert (select count(*) from public.decision_options where decision_id = (select d from dc)) + (select count(*) from public.decision_answers where decision_id = (select d from dc)) = 0, 'options and answers go with it'; end $$;
set role authenticated;

-- ── memories: the couple's own timeline entries, photos only from the couple's folder, the Safehouse frame ──
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
create temp table mp as select (select id from code_holder)::text || '/11111111-1111-1111-1111-111111111111/aaaaaaaa-0000-4000-8000-000000000001.jpg' as a,
  (select id from code_holder)::text || '/22222222-2222-2222-2222-222222222222/bbbbbbbb-0000-4000-8000-000000000002.jpg' as b;
grant select on mp to authenticated;
insert into public.memories (crew_id, created_by, title, note, day, end_day, kind, photos, place_name, lat, lng)
  values ((select id from code_holder), auth.uid(), '  Coney Island  ', 'The Cyclone, twice', '2026-07-04', '2026-07-05', 'fun',
          array[(select a from mp), (select b from mp), (select a from mp)], ' Luna Park ', 40.5755, -73.9707);
do $$ begin assert (select title = 'Coney Island' and place_name = 'Luna Park' and cardinality(photos) = 2 and photos[1] = (select a from mp)
  from public.memories), 'tidied: trimmed text, each photo once, in the order added'; end $$;
select pg_temp.refused($$insert into public.memories (crew_id, created_by, title, day) values ((select id from code_holder), '22222222-2222-2222-2222-222222222222', 'x', '2026-01-01')$$, 'a memory in the partner''s name');
select pg_temp.refused($$insert into public.memories (crew_id, created_by, title, day) values ((select id from code_holder), auth.uid(), '   ', '2026-01-01')$$, 'a memory without a title');
select pg_temp.refused($$insert into public.memories (crew_id, created_by, title, day, end_day) values ((select id from code_holder), auth.uid(), 'x', '2026-01-02', '2026-01-01')$$, 'ending before it starts');
select pg_temp.refused($$insert into public.memories (crew_id, created_by, title, day, kind) values ((select id from code_holder), auth.uid(), 'x', '2026-01-01', 'secret')$$, 'an unknown kind');
select pg_temp.refused($$insert into public.memories (crew_id, created_by, title, day, lat) values ((select id from code_holder), auth.uid(), 'x', '2026-01-01', 40.7)$$, 'half a pin');
select pg_temp.refused($$insert into public.memories (crew_id, created_by, title, day, photos) values ((select id from code_holder), auth.uid(), 'x', '2026-01-01', array['00000000-0000-0000-0000-000000000000/11111111-1111-1111-1111-111111111111/aaaaaaaa-0000-4000-8000-000000000001.jpg'])$$, 'a photo of another couple');
select pg_temp.refused($$insert into public.memories (crew_id, created_by, title, day, photos) values ((select id from code_holder), auth.uid(), 'x', '2026-01-01', array[(select id from code_holder)::text || '/../x.jpg'])$$, 'a path that walks out of the folder');
select pg_temp.refused($$insert into public.memories (crew_id, created_by, title, day, photos) values ((select id from code_holder), auth.uid(), 'x', '2026-01-01', array(select (select id from code_holder)::text || '/11111111-1111-1111-1111-111111111111/' || gen_random_uuid() || '.jpg' from generate_series(1, 9)))$$, 'more than 8 photos');
select pg_temp.refused($$update public.memories set created_by = '22222222-2222-2222-2222-222222222222'$$, 'change who added it');
select pg_temp.refused($$update public.memories set crew_id = gen_random_uuid()$$, 'move it to another couple');
-- the partner may add to it and tidy it; it is the couple's memory
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
update public.memories set note = 'The Cyclone, three times', updated_at = '2000-01-01' where title = 'Coney Island';
do $$ begin assert (select note = 'The Cyclone, three times' and updated_at > now() - interval '1 minute' and created_by = '11111111-1111-1111-1111-111111111111' from public.memories where title = 'Coney Island'), 'the partner edits; who added it stays'; end $$;
-- the frame: only a photo of the couple's own folder
update public.crews set frame_photo = (select b from mp) where id = (select id from code_holder);
do $$ begin assert (select frame_photo = (select b from mp) from public.crews where id = (select id from code_holder)), 'framed'; end $$;
select pg_temp.refused($$update public.crews set frame_photo = 'elsewhere/x.jpg' where id = (select id from code_holder)$$, 'a frame photo from outside the couple');
-- an outsider sees and changes nothing
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.memories) = 0, 'an outsider reads no memories'; end $$;
select pg_temp.untouched($$update public.memories set title = 'mine now'$$, 'an outsider edits a memory');
select pg_temp.untouched($$delete from public.memories$$, 'an outsider deletes a memory');
select pg_temp.refused($$insert into public.memories (crew_id, created_by, title, day) values ((select id from code_holder), auth.uid(), 'x', '2026-01-01')$$, 'an outsider adds a memory');
-- either of the two may delete it
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
delete from public.memories where title = 'Coney Island';
do $$ begin assert (select count(*) from public.memories) = 0, 'deleted'; end $$;
update public.crews set frame_photo = null where id = (select id from code_holder);

-- ── together: couple achievements open safehouse items; nobody can ask the server directly ──
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$select public.crew_achievement_reached((select id from code_holder), 'scrapbook')$$, 'a client calls crew_achievement_reached');
select pg_temp.refused($$select public.buy_room_item('album_shelf')$$, 'buy the album shelf before 10 memories');
reset role;
do $$ begin assert (select count(*) from public.room_catalog() where need like 'us:%') = 3, 'three items open with shared goals'; end $$;
do $$ begin assert not public.room_item_open((select id from code_holder), 'us:scrapbook'), 'no memories, no album shelf'; end $$;
insert into public.memories (crew_id, created_by, title, day)
  select (select id from code_holder), '22222222-2222-2222-2222-222222222222', 'Memory ' || i, '2026-01-01' from generate_series(1, 9) i;
do $$ begin assert not public.room_item_open((select id from code_holder), 'us:scrapbook'), '9 memories are not 10'; end $$;
insert into public.memories (crew_id, created_by, title, day) values ((select id from code_holder), '11111111-1111-1111-1111-111111111111', 'Memory 10', '2026-01-01');
do $$ begin assert public.room_item_open((select id from code_holder), 'us:scrapbook'), '10 memories by either of you open it'; end $$;
do $$ begin assert not public.crew_achievement_reached((select id from other_crew), 'scrapbook'), 'another couple does not share our memories'; end $$;
do $$ begin assert not public.crew_achievement_reached((select id from code_holder), 'nonsense'), 'an unknown one is never reached'; end $$;
do $$ begin assert public.crew_achievement_reached((select id from code_holder), 'agreed') = ((select count(*) from public.decisions where crew_id = (select id from code_holder) and decided_at is not null) >= 3), 'decisions count once made'; end $$;
do $$ begin assert public.crew_achievement_reached((select id from code_holder), 'dream') = exists (select 1 from public.future_goals where crew_id = (select id from code_holder) and done_at is not null), 'a reached future goal counts'; end $$;
delete from public.memories where title like 'Memory %';
set role authenticated;

-- ── notifications: the activity feed is written by the server, for the partner only, never about private things ──
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.events (crew_id, created_by, title, day) values ((select id from code_holder), auth.uid(), 'Act dinner', current_date + 30);
do $$ begin assert (select count(*) from public.activity where kind = 'plan.added') = 0, 'my own plan is not in my feed'; end $$;
update public.events set title = 'Act dinner 2' where title = 'Act dinner';
update public.events set note = 'bring wine' where title = 'Act dinner 2';
update public.events set note = 'bring two' where title = 'Act dinner 2';
-- private money and my own savings account make nothing
insert into public.money_entries (crew_id, user_id, kind, amount, category, scope, private, day)
  values ((select id from code_holder), auth.uid(), 'spent', 42, 'other', 'personal', true, current_date);
insert into public.savings_snapshots (crew_id, user_id, owner, day, balance) values ((select id from code_holder), auth.uid(), auth.uid(), current_date, 999);
insert into public.savings_goals (crew_id, user_id, owner, title, target) values ((select id from code_holder), auth.uid(), auth.uid(), 'Act my own', 100);
insert into public.recurring (crew_id, user_id, owner, kind, name, amount, cadence, first_due) values ((select id from code_holder), auth.uid(), auth.uid(), 'spent', 'Act my gym', 30, 'monthly', current_date);
-- shared savings: 7800, then 8200
insert into public.savings_snapshots (crew_id, user_id, owner, day, balance) values ((select id from code_holder), auth.uid(), null, current_date - 2, 7800);
insert into public.savings_snapshots (crew_id, user_id, owner, day, balance) values ((select id from code_holder), auth.uid(), null, current_date - 1, 8200);
-- a plan for tomorrow, then cancelled
insert into public.events (crew_id, created_by, title, day) values ((select id from code_holder), auth.uid(), 'Act tomorrow', (now() at time zone 'America/New_York')::date + 1);
delete from public.events where title = 'Act tomorrow';
select pg_temp.refused($$select public.activity_add((select id from code_holder), '22222222-2222-2222-2222-222222222222', auth.uid(), 'plan.added', 'plans', 'regular', 'events', null, '{}', null)$$, 'a client writes a feed line');
-- an invitation; only my partner can be invited
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day, invitee) values ((select id from code_holder), auth.uid(), 'Act me', current_date + 5, auth.uid())$$, 'inviting myself');
select pg_temp.refused($$insert into public.events (crew_id, created_by, title, day, invitee) values ((select id from code_holder), auth.uid(), 'Act out', current_date + 5, '33333333-3333-3333-3333-333333333333')$$, 'inviting someone outside the couple');
insert into public.events (crew_id, created_by, title, day, invitee, invite) values ((select id from code_holder), auth.uid(), 'Act date', current_date + 5, '22222222-2222-2222-2222-222222222222', 'yes');
do $$ begin assert (select invite from public.events where title = 'Act date') = 'pending', 'a new invitation is always pending'; end $$;
select pg_temp.refused($$update public.events set invite = 'yes' where title = 'Act date'$$, 'answering my own invitation');

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.activity where kind = 'plan.added' and data->>'title' = 'Act dinner') = 1, 'Sam sees the new plan'; end $$;
do $$ begin assert (select count from public.activity where kind = 'plan.edited' and data->>'title' = 'Act dinner 2') = 3, 'three edits are one line'; end $$;
do $$ begin assert (select level from public.activity where kind = 'plan.edited' and data->>'title' = 'Act dinner 2') = 'minor', 'edits are minor'; end $$;
do $$ begin assert not exists (select 1 from public.activity where ref_table = 'money_entries' or data->>'title' in ('Act my own', 'Act my gym') or data->>'balance' = '999.00'), 'private money and my own things make no line'; end $$;
do $$ begin assert (select count(*) from public.activity where kind = 'savings.updated' and data->>'balance' in ('7800.00', '8200.00')) = 1, 'two shared savings updates within minutes are one line'; end $$;
do $$ begin assert (select (data->>'delta')::numeric from public.activity where kind = 'savings.updated' and data->>'balance' = '8200.00') = 400, 'the change since last time'; end $$;
do $$ begin assert (select count from public.activity where kind = 'savings.updated' and data->>'balance' = '8200.00') >= 2, 'the new balance'; end $$;
do $$ begin assert (select level from public.activity where kind = 'plan.cancelled' and data->>'title' = 'Act tomorrow') = 'important', 'tomorrow''s plan cancelled is important'; end $$;
do $$ begin assert (select level from public.activity where kind = 'date.invited' and data->>'title' = 'Act date') = 'important', 'Sam is invited'; end $$;
select pg_temp.refused($$insert into public.activity (crew_id, recipient, actor, kind, category, level) values ((select id from code_holder), auth.uid(), auth.uid(), 'plan.added', 'plans', 'regular')$$, 'a client inserts a feed line');
select pg_temp.refused($$update public.activity set kind = 'date.yes' where kind = 'plan.added'$$, 'a client rewrites a feed line');
update public.activity set read_at = now() where kind = 'plan.added' and data->>'title' = 'Act dinner';
do $$ begin assert (select read_at is not null from public.activity where kind = 'plan.added' and data->>'title' = 'Act dinner'), 'Sam marks it read'; end $$;
select pg_temp.refused($$delete from public.activity$$, 'a client deletes feed lines');
-- answer: once, by the invitee
update public.events set invite = 'no', invite_note = 'work trip' where title = 'Act date';
do $$ begin assert (select answered_at is not null from public.events where title = 'Act date'), 'the answer is stamped'; end $$;
select pg_temp.refused($$update public.events set invite = 'yes' where title = 'Act date'$$, 'answering twice');
-- settings: mine only
insert into public.notification_prefs (user_id, off, preview) values (auth.uid(), '{money}', 'hidden');
select pg_temp.refused($$insert into public.notification_prefs (user_id) values ('11111111-1111-1111-1111-111111111111')$$, 'writing the partner''s settings');
select pg_temp.refused($$update public.notification_prefs set off = '{nonsense}'$$, 'an unknown category');

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select count(*) from public.notification_prefs) = 0, 'Alex cannot read Sam''s settings'; end $$;
do $$ begin assert (select data->>'note' from public.activity where kind = 'date.no' and data->>'title' = 'Act date') = 'work trip', 'Alex hears the answer and why'; end $$;
do $$ begin assert (select count(*) from public.activity where recipient <> auth.uid()) = 0, 'Alex sees only his own feed'; end $$;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.activity) = 0, 'another couple sees no feed'; end $$;
reset role;
select public.activity_dispatch((select id from public.activity limit 1));  -- no pg_net here: does nothing, fails nothing
set role service_role;  -- what the cron and the push endpoint do with the admin key
do $$ begin assert (select count(*) from public.activity) > 0, 'the server reads the feed'; end $$;
insert into public.reminder_log (user_id, kind, day) values ('11111111-1111-1111-1111-111111111111', 'act-test', current_date);
delete from public.reminder_log where kind = 'act-test';
select public.activity_prune();
reset role;
delete from public.events where title like 'Act %';
delete from public.savings_snapshots where balance in (7800, 8200, 999);
delete from public.savings_goals where title = 'Act my own';
delete from public.recurring where name = 'Act my gym';
delete from public.money_entries where amount = 42 and private;
delete from public.notification_prefs;
set role authenticated;

-- ── chat: only the two of you; your own messages are yours to change; one feed line per burst ──
reset role;
create temp table ch as select (select id from code_holder) as c,
  '11111111-1111-1111-1111-111111111111'::uuid as a, '22222222-2222-2222-2222-222222222222'::uuid as b;
grant select on ch to authenticated;
create temp table chx (k text primary key, v uuid);
grant select, insert on chx to authenticated;
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
insert into chx select 'ocrew', id from public.create_crew('Other Pair', '2025-05-05');
insert into public.places (crew_id, user_id, name, lat, lng) select v, auth.uid(), 'CH their place', 1, 1 from chx where k = 'ocrew';
insert into chx select 'oplace', id from public.places where name = 'CH their place';
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.chat_messages (crew_id, sender, body, client_id) select c, a, 'CH dinner at Carbone?', 'cccccccc-0000-4000-8000-000000000001' from ch;
insert into chx select 'm1', id from public.chat_messages where body = 'CH dinner at Carbone?';
insert into public.chat_messages (crew_id, sender, body) select c, a, 'CH 2' from ch;
insert into public.chat_messages (crew_id, sender, body) select c, a, 'CH 3' from ch;
select pg_temp.refused($$insert into public.chat_messages (crew_id, sender, body, client_id) select c, a, 'CH again', 'cccccccc-0000-4000-8000-000000000001' from ch$$, 'the same message sent twice');
do $$ begin assert (select count(*) from public.chat_messages where client_id = 'cccccccc-0000-4000-8000-000000000001') = 1, 'a resend is one message'; end $$;
select pg_temp.refused($$insert into public.chat_messages (crew_id, sender, body) select c, b, 'CH as Sam' from ch$$, 'writing as my partner');
select pg_temp.refused($$insert into public.chat_messages (crew_id, sender, body) select v, '11111111-1111-1111-1111-111111111111', 'CH there' from chx where k = 'ocrew'$$, 'writing into another couple');
select pg_temp.refused($$insert into public.chat_messages (crew_id, sender, body) select c, a, '   ' from ch$$, 'an empty message');
select pg_temp.refused($$insert into public.chat_messages (crew_id, sender, media, media_kind) select c, a, (select v from chx where k = 'ocrew')::text || '/' || a::text || '/chat/aaaaaaaa-0000-4000-8000-000000000001.jpg', 'photo' from ch$$, 'a photo from another couple''s folder');
insert into public.chat_messages (crew_id, sender, media, media_kind, media_w, media_h)
  select c, a, c::text || '/' || a::text || '/chat/aaaaaaaa-0000-4000-8000-000000000002.gif', 'gif', 320, 240 from ch;
select pg_temp.refused($$insert into public.chat_messages (crew_id, sender, card_type, card_id) select c, a, 'place', v from ch, chx where k = 'oplace'$$, 'a card of another couple''s place');
insert into public.savings_goals (crew_id, user_id, owner, title, target) select c, a, a, 'CH my own', 100 from ch;
insert into public.savings_goals (crew_id, user_id, owner, title, target) select c, a, null, 'CH ours', 100 from ch;
select pg_temp.refused($$insert into public.chat_messages (crew_id, sender, card_type, card_id) select c, a, 'goal', (select id from public.savings_goals where title = 'CH my own') from ch$$, 'a card of my own private goal');
insert into public.chat_messages (crew_id, sender, body, card_type, card_id) select c, a, 'CH our goal', 'goal', (select id from public.savings_goals where title = 'CH ours') from ch;
select pg_temp.refused($$insert into public.chat_messages (crew_id, sender, body, system) select c, a, 'CH fake', 'date.yes' from ch$$, 'a client sets system');
-- edits: my own, the text only
update public.chat_messages set body = 'CH 2 edited' where body = 'CH 2';
do $$ begin assert (select edited_at is not null from public.chat_messages where body = 'CH 2 edited'), 'an edit is marked'; end $$;
select pg_temp.refused($$update public.chat_messages set card_id = gen_random_uuid() where body = 'CH 2 edited'$$, 'changing a card');
select pg_temp.refused($$update public.chat_messages set created_at = now() - interval '1 day' where body = 'CH 2 edited'$$, 'changing the time');
update public.chat_messages set deleted_at = now() where body = 'CH 3';
do $$ begin assert (select count(*) from public.chat_messages where body = 'CH 3') = 0
  and (select count(*) from public.chat_messages, ch where crew_id = c and deleted_at is not null and body = '' and media is null) = 1, 'deleting clears it for both'; end $$;
select pg_temp.refused($$update public.chat_messages set body = 'back' where deleted_at is not null$$, 'editing a deleted message');
select pg_temp.refused($$update public.chat_messages set deleted_at = null where deleted_at is not null$$, 'undeleting');

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.chat_messages where body like 'CH %') >= 3, 'Sam reads the chat'; end $$;
do $$ begin assert public.chat_unread() = 5, 'five unread for Sam (the deleted one does not count)'; end $$;
select pg_temp.untouched($$update public.chat_messages set body = 'mine now' where body = 'CH 2 edited'$$, 'editing my partner''s message');
select pg_temp.refused($$insert into public.chat_messages (crew_id, sender, body, reply_to) select c, b, 'CH reply out', gen_random_uuid() from ch$$, 'replying to a message that is not ours');
insert into public.chat_messages (crew_id, sender, body, reply_to) select c, b, 'CH yes!', v from ch, chx where k = 'm1';
insert into public.chat_reactions (message_id, user_id, emoji) select v, auth.uid(), '❤️' from chx where k = 'm1';
insert into public.chat_reactions (message_id, user_id, emoji) select v, auth.uid(), '🔥' from chx where k = 'm1'
  on conflict (message_id, user_id) do update set emoji = excluded.emoji;
do $$ begin assert (select count(*) || emoji from public.chat_reactions where user_id = auth.uid() group by emoji) = '1🔥', 'one reaction each, the last one counts'; end $$;
select pg_temp.refused($$insert into public.chat_reactions (message_id, user_id, emoji) select id, auth.uid(), '💩' from public.chat_messages where body = 'CH 2 edited'$$, 'a reaction outside the six');
select pg_temp.refused($$insert into public.chat_reactions (message_id, user_id, emoji) select id, '11111111-1111-1111-1111-111111111111', '👍' from public.chat_messages where body = 'CH 2 edited'$$, 'reacting as my partner');
do $$ begin assert (select count from public.activity where kind = 'chat.message' and recipient = auth.uid()) = 5, 'one feed line for the burst (count 5)'; end $$;
do $$ begin assert (select level from public.activity where kind = 'chat.message' and recipient = auth.uid()) = 'important', 'a message is important'; end $$;
do $$ begin assert (select count(*) from public.chat_search('carb')) = 1, 'search finds the message'; end $$;
do $$ begin assert (select count(*) from public.chat_search('%')) = 0, 'a % is just a character'; end $$;
select public.chat_mark_read(now() + interval '1 day');
do $$ begin assert (select last_read_at <= now() from public.chat_reads where user_id = auth.uid()), 'read marks never run ahead of now'; end $$;
select public.chat_mark_read('2000-01-01');
do $$ begin assert (select last_read_at > '2001-01-01' from public.chat_reads where user_id = auth.uid()), 'read marks never go back'; end $$;
do $$ begin assert public.chat_unread() = 0, 'nothing unread after reading'; end $$;
do $$ begin assert (select read_at is not null from public.activity where kind = 'chat.message' and recipient = auth.uid()), 'reading the chat reads its feed line'; end $$;
select public.chat_active();
do $$ begin assert (select active_until > now() from public.chat_reads where user_id = auth.uid()), 'the chat is open'; end $$;
select pg_temp.refused($$insert into public.chat_reads (user_id, crew_id) select b, c from ch$$, 'writing read marks directly');
-- typing: only on our own couple's channel
set realtime.topic = 'nope';
select pg_temp.refused($$insert into realtime.messages (topic, payload) values ('nope', '{}')$$, 'typing into another channel');
select set_config('realtime.topic', 'chat:' || (select c from ch)::text, false);
insert into realtime.messages (topic, payload) values (current_setting('realtime.topic'), '{"typing":true}');
do $$ begin assert (select count(*) from realtime.messages) = 1, 'we hear each other typing'; end $$;

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select count from public.activity where kind = 'chat.message' and recipient = auth.uid()) = 1, 'Alex hears Sam''s reply'; end $$;
do $$ begin assert (select level from public.activity where kind = 'chat.reacted' and recipient = auth.uid()) = 'minor', 'a reaction is a minor line'; end $$;
do $$ begin assert (select count(*) from public.chat_messages where sender = auth.uid() and body = 'CH 2 edited') = 1
  and not exists (select 1 from public.activity where recipient = auth.uid() and kind = 'chat.message' and actor = auth.uid()), 'no line about my own messages'; end $$;
-- a date invitation shows up in the chat, and so does the answer
insert into public.events (crew_id, created_by, title, day, invitee) select c, a, 'CH date', current_date + 9, b from ch;
do $$ begin assert (select sender = a and card_type = 'plan' from public.chat_messages, ch where system = 'date.invited'
  and card_id = (select id from public.events where title = 'CH date')), 'the invitation is in the chat'; end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
update public.events set invite = 'no', invite_note = 'CH work' where title = 'CH date';
do $$ begin assert (select sender = b and body = 'CH work' and reply_to = (select id from public.chat_messages where system = 'date.invited' and card_id = e.id)
  from public.chat_messages, ch, public.events e where system = 'date.no' and card_id = e.id and e.title = 'CH date'), 'the answer replies to it, with the reason'; end $$;
do $$ begin assert (select count(*) from public.activity where kind = 'chat.message' and data->>'card_type' = 'plan') = 0, 'automatic date messages make no chat line'; end $$;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.chat_messages) = 0 and (select count(*) from public.chat_reactions) = 0
  and (select count(*) from public.chat_reads) = 0 and (select count(*) from public.chat_search('CH')) = 0, 'another couple sees nothing'; end $$;
do $$ begin assert public.chat_unread() = 0, 'and has nothing unread'; end $$;
set role anon;
select pg_temp.refused($$select count(*) from public.chat_messages$$, 'anonymous reads the chat');
reset role;
set role service_role;
do $$ begin assert (select count(*) from public.chat_messages) > 0, 'the server reads the chat (push)'; end $$;
reset role;
delete from realtime.messages;
delete from public.chat_messages where body like 'CH %' or system is not null or media like '%/chat/%';
delete from public.events where title = 'CH date';
delete from public.savings_goals where title like 'CH %';
delete from public.activity where category = 'chat';
delete from public.chat_reads;
delete from public.crews where id = (select v from chx where k = 'ocrew');
reset realtime.topic;
set role authenticated;

-- ── V: four separate spaces; only the server writes V's lines; the shared talk needs both; the server holds the limits ──
reset role;
create temp table vx (k text primary key, v uuid);
grant select, insert on vx to authenticated;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.v_settings (user_id, enabled, consent_at) values (auth.uid(), true, now());
insert into public.v_threads (kind, owner) values ('personal', auth.uid());
insert into vx select 'a_thread', id from public.v_threads where owner = auth.uid();
insert into public.v_messages (thread_id, role, author, body) select v, 'user', auth.uid(), 'VX secret: a surprise for Sam on Friday' from vx where k = 'a_thread';
select pg_temp.refused($$insert into public.v_messages (thread_id, role, author, body) select v, 'v', auth.uid(), 'VX fake V' from vx where k = 'a_thread'$$, 'a person writes as V');
select pg_temp.refused($$insert into public.v_messages (thread_id, role, author, body) select v, 'user', '22222222-2222-2222-2222-222222222222', 'VX as Sam' from vx where k = 'a_thread'$$, 'writing as my partner');
select pg_temp.refused($$insert into public.v_messages (thread_id, role, author, body, card) select v, 'user', auth.uid(), 'VX', '{"type":"reminder"}' from vx where k = 'a_thread'$$, 'a person makes a V card');
select pg_temp.refused($$insert into public.v_messages (thread_id, role, author, body) select v, 'user', auth.uid(), repeat('x', 2001) from vx where k = 'a_thread'$$, 'a message over 2000 characters');
select pg_temp.refused($$update public.v_messages set body = 'VX changed' where body like 'VX secret%'$$, 'changing history');
select pg_temp.refused($$insert into public.v_threads (kind, owner) values ('personal', '22222222-2222-2222-2222-222222222222')$$, 'a talk in my partner''s name');
select pg_temp.refused($$insert into public.v_threads (kind, crew_id) values ('shared', public.my_crew())$$, 'a shared talk before anyone agreed');
insert into public.v_shared_consent (crew_id, user_id) values (public.my_crew(), auth.uid());
select pg_temp.refused($$insert into public.v_threads (kind, crew_id) values ('shared', public.my_crew())$$, 'a shared talk when only one of us agreed');
select pg_temp.refused($$insert into public.v_shared_consent (crew_id, user_id) values (public.my_crew(), '22222222-2222-2222-2222-222222222222')$$, 'agreeing for my partner');

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.v_threads) = 0, 'my partner does not see my talk with V, or that it exists'; end $$;
do $$ begin assert (select count(*) from public.v_messages) = 0, 'nor any of its messages'; end $$;
do $$ begin assert (select count(*) from public.v_settings) = 0, 'nor my V settings'; end $$;
select pg_temp.refused($$insert into public.v_messages (thread_id, role, author, body) select v, 'user', auth.uid(), 'VX sneak' from vx where k = 'a_thread'$$, 'writing into my partner''s talk');
select pg_temp.untouched($$update public.v_threads set title = 'VX hacked' where id = (select v from vx where k = 'a_thread')$$, 'renaming my partner''s talk');
select pg_temp.untouched($$delete from public.v_threads where id = (select v from vx where k = 'a_thread')$$, 'deleting my partner''s talk');
select pg_temp.untouched($$delete from public.v_shared_consent where user_id = '11111111-1111-1111-1111-111111111111'$$, 'taking back my partner''s consent');
insert into public.v_shared_consent (crew_id, user_id) values (public.my_crew(), auth.uid());
do $$ begin assert public.v_shared_on(public.my_crew()), 'both agreed: V may take part'; end $$;
insert into public.v_threads (kind, crew_id) values ('shared', public.my_crew());
insert into vx select 's_thread', id from public.v_threads where kind = 'shared';
insert into public.v_messages (thread_id, role, author, body) select v, 'user', auth.uid(), 'VX just us: pizza tonight?' from vx where k = 's_thread';
insert into public.v_messages (thread_id, role, author, body, to_v) select v, 'user', auth.uid(), 'VX @V ideas for Friday?', true from vx where k = 's_thread';
insert into public.v_reminders (user_id, text, due_at) values (auth.uid(), 'VX buy flowers', now() + interval '1 day');
select pg_temp.refused($$insert into public.v_reminders (user_id, text, due_at) values ('11111111-1111-1111-1111-111111111111', 'VX for Alex', now() + interval '1 day')$$, 'a reminder for my partner');
select pg_temp.refused($$insert into public.v_reminders (user_id, thread_id, text, due_at) select auth.uid(), v, 'VX', now() + interval '1 day' from vx where k = 'a_thread'$$, 'a reminder tied to my partner''s talk');
select pg_temp.refused($$insert into public.v_reminders (user_id, text, due_at) values (auth.uid(), 'VX long ago', now() - interval '1 day')$$, 'a reminder in the past');

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select title from public.v_threads where id = (select v from vx where k = 'a_thread')) = '', 'my talk is still mine and as it was'; end $$;
do $$ begin assert (select count(*) from public.v_messages where thread_id = (select v from vx where k = 's_thread')) = 2, 'both of us see the shared talk'; end $$;
do $$ begin assert (select count(*) from public.v_reminders) = 0, 'my partner''s reminders are not mine to see'; end $$;
do $$ begin assert (select count(*) from public.v_threads) = 2, 'I see my own talk and the shared one'; end $$;
insert into public.v_crew (crew_id, look) values (public.my_crew(), '{"name":"Vee"}');
do $$ begin assert (select updated_by from public.v_crew) = auth.uid(), 'the shared look says who changed it'; end $$;
delete from public.v_shared_consent where user_id = auth.uid();
do $$ begin assert not public.v_shared_on(public.my_crew()), 'one of us switched V off in the shared talk'; end $$;
select pg_temp.refused($$insert into public.v_messages (thread_id, role, author, body, to_v) select v, 'user', auth.uid(), 'VX @V?', true from vx where k = 's_thread'$$, 'calling V after one of us switched it off');
insert into public.v_messages (thread_id, role, author, body, to_v) select v, 'user', auth.uid(), 'VX we still talk to each other', false from vx where k = 's_thread';
update public.v_threads set closed_at = now() where id = (select v from vx where k = 'a_thread');
select pg_temp.refused($$insert into public.v_messages (thread_id, role, author, body) select v, 'user', auth.uid(), 'VX into a closed talk' from vx where k = 'a_thread'$$, 'writing into a closed talk');

set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.v_threads) = 0 and (select count(*) from public.v_messages) = 0
  and (select count(*) from public.v_reminders) = 0 and (select count(*) from public.v_shared_consent) = 0
  and (select count(*) from public.v_crew) = 0 and (select count(*) from public.v_usage) = 0, 'someone outside the couple sees nothing of V'; end $$;
select pg_temp.refused($$insert into public.v_messages (thread_id, role, author, body) select v, 'user', auth.uid(), 'VX outsider' from vx where k = 's_thread'$$, 'an outsider writes into our shared talk');
select pg_temp.refused($$select public.v_reserve(gen_random_uuid(), auth.uid(), 1, 1000000000, 1000, 1000)$$, 'a person touches the budget');
select pg_temp.refused($$select public.v_prune()$$, 'a person runs the clean-up');
set role anon;
select pg_temp.refused($$select count(*) from public.v_messages$$, 'anonymous reads V talks');
reset role;

-- the server: the month's limit holds even with requests in flight; the per-person day limit
create temp table vk as select id from code_holder;
grant select on vk to service_role;
set role service_role;
do $$ declare k uuid := (select id from vk); begin
  assert public.v_reserve(k, '11111111-1111-1111-1111-111111111111', 3000000, 5000000, 60, 6) = 'ok', 'a request that fits';
  assert public.v_reserve(k, '22222222-2222-2222-2222-222222222222', 3000000, 5000000, 60, 6) = 'budget', 'one that could pass the month''s limit while another is held';
  perform public.v_settle(k, 3000000, 2000);
  assert (select spent_micro from public.v_usage where crew_key = k) = 2000, 'the real cost is counted';
  assert public.v_reserve(k, '22222222-2222-2222-2222-222222222222', 3000000, 5000000, 60, 6) = 'ok', 'after settling, room again';
  assert public.v_reserve(k, '22222222-2222-2222-2222-222222222222', 1, 5000000, 2, 60) = 'ok', 'the second request of the day';
  assert public.v_reserve(k, '22222222-2222-2222-2222-222222222222', 1, 5000000, 2, 60) = 'day', 'the day''s requests for one person';
  assert public.v_reserve(k, '11111111-1111-1111-1111-111111111111', 1, 5000000, 60, 1) = 'minute', 'requests per minute';
end $$;
reset role;

-- a reminder card V proposed to Sam in the shared talk: only Sam can confirm it, once
insert into public.v_messages (thread_id, role, author, body, card) select v, 'v', null, 'VX card',
  jsonb_build_object('type', 'reminder', 'for', '22222222-2222-2222-2222-222222222222', 'text', 'VX flowers', 'due_at', now() + interval '2 days', 'local', 'x')
  from vx where k = 's_thread';
insert into vx select 'card', id from public.v_messages where body = 'VX card';
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.refused($$insert into public.v_reminders (user_id, thread_id, message_id, text, due_at) select auth.uid(), (select v from vx where k = 's_thread'), v, 'VX taken', now() + interval '2 days' from vx where k = 'card'$$, 'confirming a card V proposed to my partner');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.refused($$insert into public.v_reminders (user_id, thread_id, message_id, text, due_at) select auth.uid(), null, v, 'VX elsewhere', now() + interval '2 days' from vx where k = 'card'$$, 'a card used outside its talk');
insert into public.v_reminders (user_id, thread_id, message_id, text, due_at) select auth.uid(), (select v from vx where k = 's_thread'), v, 'VX flowers', now() + interval '2 days' from vx where k = 'card';
select pg_temp.refused($$insert into public.v_reminders (user_id, thread_id, message_id, text, due_at) select auth.uid(), (select v from vx where k = 's_thread'), v, 'VX twice', now() + interval '2 days' from vx where k = 'card'$$, 'confirming the same card twice');
reset role;
-- clean-up after the days each chose
insert into public.v_messages (thread_id, role, author, body, created_at) select v, 'user', '11111111-1111-1111-1111-111111111111', 'VX 40 days old', now() - interval '40 days' from vx where k = 'a_thread';
insert into public.v_messages (thread_id, role, author, body, created_at) select v, 'user', '11111111-1111-1111-1111-111111111111', 'VX 10 days old', now() - interval '10 days' from vx where k = 'a_thread';
insert into public.v_messages (thread_id, role, author, body, created_at) select v, 'user', '22222222-2222-2222-2222-222222222222', 'VX shared 40 days old', now() - interval '40 days' from vx where k = 's_thread';
insert into public.v_reminders (user_id, text, due_at, sent_at) values ('22222222-2222-2222-2222-222222222222', 'VX delivered long ago', now() - interval '40 days', now() - interval '40 days');
select public.v_prune();
do $$ begin assert not exists (select 1 from public.v_messages where body in ('VX 40 days old', 'VX shared 40 days old')), 'old messages go after 30 days by default'; end $$;
do $$ begin assert exists (select 1 from public.v_messages where body = 'VX 10 days old'), 'newer ones stay'; end $$;
do $$ begin assert not exists (select 1 from public.v_reminders where text = 'VX delivered long ago'), 'old delivered reminders go'; end $$;
update public.v_settings set history_days = 7 where user_id = '11111111-1111-1111-1111-111111111111';
select public.v_prune();
do $$ begin assert not exists (select 1 from public.v_messages where body = 'VX 10 days old'), 'my own shorter choice is kept'; end $$;
do $$ begin assert exists (select 1 from public.v_messages where body = 'VX we still talk to each other'), 'today''s messages stay'; end $$;
-- deleting my talk deletes its messages for real
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
delete from public.v_threads where id = (select v from vx where k = 'a_thread');
reset role;
do $$ begin assert not exists (select 1 from public.v_messages where body like 'VX secret%'), 'a deleted talk leaves nothing behind'; end $$;
delete from public.v_threads; delete from public.v_reminders; delete from public.v_shared_consent; delete from public.v_crew;
delete from public.v_settings; delete from public.v_usage; delete from public.v_rate;
set role authenticated;

-- ── privacy: leaving — your own things go; what you share stays with your partner if you choose so ──
reset role;
create temp table lv as select (select id from code_holder) as c,
  '11111111-1111-1111-1111-111111111111'::uuid as a, '22222222-2222-2222-2222-222222222222'::uuid as b;
grant select on lv to authenticated;
select set_config('vv.trusted', 'on', false);  -- fixtures, written as the server would
insert into public.missions (crew_id, created_by, assignee, category, title, status, completed_at)
  select c, a, b, 'romance', 'LV sent to Sam', 'completed', now() from lv;
insert into public.missions (crew_id, created_by, assignee, category, title, status, completed_at, proof_path, proof_note, place_name, lat, lng)
  select c, b, a, 'date', 'LV done by Alex', 'completed', '2026-11-05 18:00+00', c::text || '/' || a::text || '/aaaaaaaa-1111-4000-8000-000000000001.jpg',
         'Best night', 'Coney Island', 40.57, -73.97 from lv;
insert into public.missions (crew_id, created_by, assignee, category, title, status) select c, b, a, 'errand', 'LV open for Alex', 'active' from lv;
insert into public.events (crew_id, created_by, title, day) select c, a, 'LV dinner', '2027-01-10' from lv;
insert into public.memories (crew_id, created_by, title, day) select c, a, 'LV memory', '2026-10-01' from lv;
insert into public.room_items (crew_id, item_key, bought_by, price) select c, 'tree_fig', a, 900 from lv;
insert into public.money_entries (crew_id, user_id, day, kind, amount, scope, note) select c, a, '2026-12-12', 'spent', 60, 'shared', 'LV shared' from lv;
insert into public.money_entries (crew_id, user_id, day, kind, amount, note, private) select c, a, '2026-12-12', 'spent', 5, 'LV mine', true from lv;
insert into public.savings_goals (crew_id, user_id, owner, title, target) select c, a, null, 'LV trip', 3000 from lv;
insert into public.goal_moves (crew_id, goal_id, user_id, day, amount) select c, (select id from public.savings_goals where title = 'LV trip'), a, '2026-12-12', 250 from lv;
insert into public.savings_goals (crew_id, user_id, owner, title, target) select c, a, a, 'LV own goal', 100 from lv;
insert into public.chat_messages (crew_id, sender, body, media, media_kind) select c, a, 'LV chat from Alex', c::text || '/' || a::text || '/chat/bbbbbbbb-0000-4000-8000-000000000001.jpg', 'photo' from lv;
insert into public.chat_messages (crew_id, sender, body, reply_to) select c, b, 'LV chat from Sam', (select id from public.chat_messages where body = 'LV chat from Alex') from lv;
select set_config('vv.trusted', '', false);
insert into storage.objects (bucket_id, name, owner) select 'photos', c::text || '/' || a::text || '/chat/bbbbbbbb-0000-4000-8000-000000000001.jpg', a from lv;
insert into storage.objects (bucket_id, name, owner) select 'photos', c::text || '/' || a::text || '/aaaaaaaa-1111-4000-8000-000000000001.jpg', a from lv;
insert into storage.objects (bucket_id, name, owner) select 'photos', c::text || '/' || a::text || '/delete-me.jpg', a from lv;
-- the couple's rule decides which of my photos go, not the argument (older phones still send it)
select set_config('vv.trusted', 'on', false);
update public.crews set after_breakup = 'leaves' where id = (select c from lv);
select set_config('vv.trusted', '', false);
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select count(*) from public.my_photo_paths(true) p where p like '%delete-me.jpg' or p like '%aaaaaaaa-1111%') = 2, 'each takes their own: all my photos are listed for removal, whatever the phone asks'; end $$;
do $$ begin assert exists (select 1 from public.my_photo_paths() p where p like '%/chat/bbbbbbbb%'), 'each takes their own: my chat photo goes'; end $$;
reset role;
select set_config('vv.trusted', 'on', false);
update public.crews set after_breakup = 'stays' where id = (select c from lv);
select set_config('vv.trusted', '', false);
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert exists (select 1 from public.my_photo_paths() p where p like '%delete-me.jpg')
  and not exists (select 1 from public.my_photo_paths() p where p like '%aaaaaaaa-1111%'), 'what we shared stays: a photo in what stays is not removed'; end $$;
do $$ begin assert not exists (select 1 from public.my_photo_paths() p where p like '%/chat/bbbbbbbb%'), 'what we shared stays: my chat photo stays'; end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.my_photo_paths() p where p like '%delete-me.jpg') = 0, 'not my partner''s photos'; end $$;
reset role;
create temp table sam_before as select
  (select count(*) from public.money_entries where user_id = b) as money,
  (select count(*) from public.places where user_id = b) as places,
  (select count(*) from public.savings_snapshots where user_id = b) as savings,
  (select count(*) from public.money_entries where user_id = a and scope = 'shared') as alex_shared,
  public.cash_balance(b) as cash from lv;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select public.delete_my_account(true);
reset role;
do $$ begin assert not exists (select 1 from auth.users where id = '11111111-1111-1111-1111-111111111111'), 'my account is gone'; end $$;
do $$ begin assert not exists (select 1 from public.profiles where id = '11111111-1111-1111-1111-111111111111'), 'my profile is gone'; end $$;
do $$ begin assert not exists (select 1 from public.money_entries where note = 'LV mine') and not exists (select 1 from public.savings_goals where title = 'LV own goal'), 'my own money and goals are gone'; end $$;
do $$ begin assert (select created_by = b from public.missions, lv where title = 'LV sent to Sam'), 'a mission I sent stays with my partner, in their name'; end $$;
do $$ begin assert not exists (select 1 from public.missions where title in ('LV done by Alex', 'LV open for Alex')), 'missions that were mine to do leave with me'; end $$;
do $$ begin assert (select created_by = b and day = '2026-11-05' and kind = 'date' and note = 'Best night' and place_name = 'Coney Island' and lat = 40.57
  and photos = array[c::text || '/' || a::text || '/aaaaaaaa-1111-4000-8000-000000000001.jpg'] from public.memories, lv where title = 'LV done by Alex'),
  'a mission I completed stays as my partner''s memory, with its photo and place'; end $$;
do $$ begin assert (select created_by = b from public.events, lv where title = 'LV dinner') and (select created_by = b from public.memories, lv where title = 'LV memory'), 'plans and memories stay'; end $$;
do $$ begin assert (select bought_by = b and price = 0 from public.room_items, lv where item_key = 'tree_fig' and crew_id = c), 'furniture stays, at no cost to my partner'; end $$;
do $$ begin assert (select sender is null from public.chat_messages where body = 'LV chat from Alex')
  and (select reply_to is not null from public.chat_messages where body = 'LV chat from Sam'), 'my messages stay for my partner, without my name'; end $$;
do $$ begin assert (select public.cash_balance(b) >= cash from sam_before, lv), 'my partner''s mission cash does not drop'; end $$;
do $$ begin assert (select user_id = b from public.money_entries, lv where note = 'LV shared'), 'shared money stays the couple''s'; end $$;
do $$ begin assert (select g.user_id = b and (select sum(amount) from public.goal_moves m where m.goal_id = g.id and m.user_id = b) = 250
  from public.savings_goals g, lv where g.title = 'LV trip'), 'a shared goal keeps what I put in'; end $$;
do $$ begin assert (select (select count(*) from public.money_entries where user_id = b) = money + alex_shared
  and (select count(*) from public.places where user_id = b) = places
  and (select count(*) from public.savings_snapshots where user_id = b) >= savings from sam_before, lv), 'my partner keeps everything of theirs, plus what we shared'; end $$;
do $$ begin assert exists (select 1 from public.crews where id = (select id from code_holder)), 'the couple stays with my partner'; end $$;
do $$ begin assert exists (select 1 from public.profiles where id = '22222222-2222-2222-2222-222222222222' and crew_id = (select id from code_holder)), 'partner still in it'; end $$;
set role anon;
select pg_temp.refused($$select public.delete_my_account()$$, 'anonymous deletes an account');
select pg_temp.refused($$select public.delete_my_account(true)$$, 'anonymous deletes an account, keeping');

-- a couple that chose "each takes their own": what I took part in goes for both of us, my partner's own stays
reset role;
insert into auth.users values ('66666666-6666-6666-6666-666666666666', '{"name":"Kim"}'), ('77777777-7777-7777-7777-777777777777', '{"name":"Lee"}');
set role authenticated;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
create temp table kc as select invite_code, id from public.create_crew('Two of Us', '2025-01-01', null, 'leaves');
set request.jwt.claim.sub = '77777777-7777-7777-7777-777777777777';
select public.join_crew((select invite_code from kc));
reset role;
select set_config('vv.trusted', 'on', false);
insert into public.missions (crew_id, created_by, assignee, category, title, status) values
  ((select id from kc), '66666666-6666-6666-6666-666666666666', '77777777-7777-7777-7777-777777777777', 'date', 'KC from Kim', 'active'),
  ((select id from kc), '77777777-7777-7777-7777-777777777777', '77777777-7777-7777-7777-777777777777', 'errand', 'KC Lee own', 'active');
insert into public.memories (crew_id, created_by, title, day) values
  ((select id from kc), '66666666-6666-6666-6666-666666666666', 'KC Kim memory', '2026-01-01'),
  ((select id from kc), '77777777-7777-7777-7777-777777777777', 'KC Lee memory', '2026-01-01');
insert into public.money_entries (crew_id, user_id, day, kind, amount, scope, note) values
  ((select id from kc), '66666666-6666-6666-6666-666666666666', '2026-12-12', 'spent', 60, 'shared', 'KC shared');
insert into public.chat_messages (crew_id, sender, body) values ((select id from kc), '66666666-6666-6666-6666-666666666666', 'KC chat from Kim');
insert into public.chat_messages (crew_id, sender, body, reply_to) values ((select id from kc), '77777777-7777-7777-7777-777777777777', 'KC chat from Lee',
  (select id from public.chat_messages where body = 'KC chat from Kim'));
select set_config('vv.trusted', '', false);
set role authenticated;
set request.jwt.claim.sub = '66666666-6666-6666-6666-666666666666';
select public.delete_my_account();
reset role;
do $$ begin assert not exists (select 1 from public.missions where title = 'KC from Kim') and not exists (select 1 from public.memories where title = 'KC Kim memory')
  and not exists (select 1 from public.money_entries where note = 'KC shared'), 'everything I took part in is gone for both'; end $$;
do $$ begin assert exists (select 1 from public.missions where title = 'KC Lee own') and exists (select 1 from public.memories where title = 'KC Lee memory'), 'my partner''s own things stay'; end $$;
do $$ begin assert not exists (select 1 from public.chat_messages where body = 'KC chat from Kim')
  and (select reply_to is null from public.chat_messages where body = 'KC chat from Lee'), 'my messages go, my partner''s stay'; end $$;
do $$ begin assert exists (select 1 from public.crews where id = (select id from kc)), 'the couple stays with my partner'; end $$;
set role authenticated;
set request.jwt.claim.sub = '77777777-7777-7777-7777-777777777777';
select public.delete_my_account(true);  -- alone: nothing to keep for anyone
reset role;
do $$ begin assert not exists (select 1 from public.crews where id = (select id from kc)), 'the last one out closes the couple, keeping or not'; end $$;

set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.delete_my_account();
reset role;
do $$ begin assert not exists (select 1 from public.crews where id = (select id from code_holder)), 'the last one out closes the couple'; end $$;
do $$ begin assert exists (select 1 from auth.users where id = '33333333-3333-3333-3333-333333333333'), 'nobody else touched'; end $$;
do $$ begin assert (select count(*) from pg_publication_tables where pubname = 'supabase_realtime') = 33, 'realtime tables'; end $$;
do $$ begin assert (select not pubdelete and pubinsert and pubupdate from pg_publication where pubname = 'supabase_realtime'), 'realtime never broadcasts deletes'; end $$;
select 'ALL SQL TESTS PASSED' as result;
