\set ON_ERROR_STOP on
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
do $$ begin assert (select length(invite_code) from code_holder) = 6, 'six-char code'; end $$;
-- Sam joins
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select public.join_crew((select lower(invite_code) from code_holder));
do $$ begin assert (select count(*) from public.profiles) = 2, 'Sam sees both crew profiles'; end $$;
insert into public.missions (crew_id, created_by, assignee, category, title)
  values ((select id from code_holder), '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'romance', 'Breakfast');
-- Intruder: cannot join a full crew, cannot see anything
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin
  begin perform public.join_crew((select invite_code from code_holder)); raise exception 'should have failed';
  exception when others then assert sqlerrm like '%full%', 'full crew refused: ' || sqlerrm; end;
end $$;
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
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update public.missions set status = 'completed';
do $$ begin assert (select status from public.missions) = 'completed', 'Alex updated mission'; end $$;
insert into storage.objects (bucket_id, name, owner)
  values ('photos', (select id from code_holder)::text || '/11111111-1111-1111-1111-111111111111/p.jpg', auth.uid());
update public.profiles set name = 'Alexis', lat = 25.7, lng = -80.2 where id = auth.uid();
update public.profiles set name = 'Hacked' where id = '22222222-2222-2222-2222-222222222222';
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (auth.uid(), 'https://push/1', 'k', 'a');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select name from public.profiles where id = '22222222-2222-2222-2222-222222222222') = 'Sam', 'cannot edit partner'; end $$;
do $$ begin assert (select count(*) from storage.objects) = 1, 'Sam sees crew photo'; end $$;
do $$ begin assert (select count(*) from public.push_subscriptions) = 0, 'push subs are private'; end $$;
-- money: Sam logs, Alex can read, intruder cannot
insert into public.money_entries (crew_id, user_id, day, kind, amount, category)
  values ((select id from code_holder), auth.uid(), '2026-12-01', 'made', 1250.50, 'salary');
do $$ begin
  begin
    insert into public.money_entries (crew_id, user_id, day, kind, amount) values ((select id from code_holder), auth.uid(), '2026-12-01', 'spent', -5);
    raise exception 'should have failed';
  exception when check_violation then null; end;
end $$;
update public.crews set monthly_goal = 800;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select sum(amount) from public.money_entries) = 1250.50, 'Alex sees crew money'; end $$;
do $$ begin assert (select monthly_goal from public.crews) = 800, 'goal saved'; end $$;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.money_entries) = 0, 'intruder sees no money'; end $$;

-- places, gifts, savings: Alex adds, Sam sees, intruder sees nothing and cannot write
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.places (crew_id, user_id, name, kind, lat, lng)
  values ((select id from code_holder), auth.uid(), 'Office', 'work', 40.74, -73.99);
insert into public.gifts (crew_id, giver, recipient, achievement_id, text, surprise)
  values ((select id from code_holder), auth.uid(), '22222222-2222-2222-2222-222222222222', 'ten', 'Dinner anywhere', true);
insert into public.savings_snapshots (crew_id, user_id, owner, day, balance)
  values ((select id from code_holder), auth.uid(), null, '2026-12-01', 12500.00);
do $$ begin
  begin
    insert into public.gifts (crew_id, giver, recipient, achievement_id, text)
      values ((select id from code_holder), auth.uid(), '22222222-2222-2222-2222-222222222222', 'ten', 'Second');
    raise exception 'should have failed';
  exception when unique_violation then null; end;
end $$;
do $$ begin
  begin
    insert into public.savings_snapshots (crew_id, user_id, day, balance) values ((select id from code_holder), auth.uid(), '2026-12-02', -1);
    raise exception 'should have failed';
  exception when check_violation then null; end;
end $$;
do $$ begin
  begin
    insert into public.places (crew_id, user_id, name, kind, lat, lng) values ((select id from code_holder), auth.uid(), 'x', 'castle', 1, 1);
    raise exception 'should have failed';
  exception when check_violation then null; end;
end $$;
update public.crews set savings_goal = 20000, savings_goal_label = 'Japan trip';
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from public.places) = 1, 'Sam sees crew places'; end $$;
do $$ begin assert (select text from public.gifts) = 'Dinner anywhere', 'Sam sees gift'; end $$;
do $$ begin assert (select balance from public.savings_snapshots) = 12500, 'Sam sees savings'; end $$;
do $$ begin assert (select savings_goal_label from public.crews) = 'Japan trip', 'savings goal saved'; end $$;
update public.gifts set unlocked_at = now();
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (select count(*) from public.places) + (select count(*) from public.gifts) + (select count(*) from public.savings_snapshots) = 0, 'intruder sees none'; end $$;
do $$ begin
  begin
    insert into public.places (crew_id, user_id, name, kind, lat, lng) values ((select id from code_holder), auth.uid(), 'x', 'work', 1, 1);
    raise exception 'should have failed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin assert (select unlocked_at from public.gifts) is not null, 'recipient recorded unlock'; end $$;
do $$ begin assert (select count(*) from pg_publication_tables where pubname = 'supabase_realtime') = 10, 'realtime tables'; end $$;
select 'ALL SQL TESTS PASSED' as result;
