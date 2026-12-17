-- ───────────────────────── Closed beta: who gets in, what it costs, leaving a couple ─────────────────────────
-- Audit: docs/beta-readiness/REPORT.ru.md (B1, B4, B5, I1, I4, I5, L1, L2). NOT applied to the live database yet.
-- Sign-up needs an invite: a beta code from the owner, or the couple code of a partner who is waiting.
-- New couples stop at a cap. V has a ceiling for everyone together and one per couple.
-- Leaving a couple no longer means deleting the account. What stays with the partner was decided by the two of
-- them (after_breakup); a city someone left takes no one new, so a new partner never sees the old history.
-- Metrics count days and couples, never content.
begin;

-- ── the owner's switches: one row, changed only from the Supabase dashboard (no grants) ──
create table if not exists public.beta_config (
  id boolean primary key default true check (id),
  invite_only boolean not null default true,
  max_couples int not null default 50 check (max_couples >= 0),
  v_cap_all_micro bigint not null default 30000000 check (v_cap_all_micro >= 0),     -- $30 a month, every couple together
  v_cap_couple_micro bigint not null default 1000000 check (v_cap_couple_micro >= 0)  -- $1 a month a couple
);
insert into public.beta_config (id) values (true) on conflict do nothing;
alter table public.beta_config enable row level security;
revoke all on public.beta_config from anon, authenticated;

-- codes the owner hands out; each starts up to max_uses couples
create table if not exists public.beta_codes (
  code text primary key check (code ~ '^[A-Z0-9]{6,16}$'),
  note text not null default '',
  max_uses int not null default 1 check (max_uses >= 1),
  uses int not null default 0 check (uses >= 0),
  created_at timestamptz not null default now()
);
alter table public.beta_codes enable row level security;
revoke all on public.beta_codes from anon, authenticated;

-- ── crews: when the second person came, when someone left, and the rule the two of them chose ──
alter table public.crews add column if not exists paired_at timestamptz;
alter table public.crews add column if not exists left_at timestamptz;
-- if one of us leaves: 'stays' = what we shared stays with the one who stays; 'leaves' = each takes their own
alter table public.crews add column if not exists after_breakup text not null default 'stays';
alter table public.crews add column if not exists after_breakup_proposal text;
alter table public.crews add column if not exists after_breakup_by uuid;  -- no foreign key: a cascade would have to pass the crews guard
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'crews_after_breakup') then
    alter table public.crews add constraint crews_after_breakup check (after_breakup in ('stays', 'leaves')
      and (after_breakup_proposal is null or after_breakup_proposal in ('stays', 'leaves')));
  end if;
end $$;
-- couples that were already two before this: paired since they began
update public.crews k set paired_at = k.created_at
 where paired_at is null and (select count(*) from public.profiles p where p.crew_id = k.id) = 2;

create or replace function public.crews_guard_update() returns trigger
language plpgsql as $$
begin
  if not public.vv_trusted() and (new.id, new.invite_code, new.created_at, new.paired_at, new.left_at,
      new.after_breakup, new.after_breakup_proposal, new.after_breakup_by)
     is distinct from (old.id, old.invite_code, old.created_at, old.paired_at, old.left_at,
      old.after_breakup, old.after_breakup_proposal, old.after_breakup_by) then
    raise exception 'That can''t be changed' using errcode = '42501';
  end if;
  return new;
end $$;

-- a couple code lets someone in only while its city waits for its second person and nobody has left it
create or replace function public.vv_joinable(given text) returns uuid
language sql stable security definer set search_path = public as $$
  select k.id from public.crews k
   where k.invite_code = upper(btrim(given)) and k.left_at is null
     and (select count(*) from public.profiles p where p.crew_id = k.id) = 1
$$;
revoke execute on function public.vv_joinable(text) from public, anon, authenticated;

create or replace function public.vv_beta_code_ok(given text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.beta_codes b where b.code = upper(btrim(coalesce(given, ''))) and b.uses < b.max_uses)
$$;
revoke execute on function public.vv_beta_code_ok(text) from public, anon, authenticated;

-- ── sign-up: a new account needs an invite while the beta is invite-only ──
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg public.beta_config; inv text := upper(btrim(coalesce(new.raw_user_meta_data->>'invite', '')));
begin
  select * into cfg from public.beta_config;
  if coalesce(cfg.invite_only, false) then
    if public.vv_joinable(inv) is null then
      if not public.vv_beta_code_ok(inv) then
        raise exception 'invite_required' using errcode = '42501';
      end if;
      if (select count(*) from public.crews) >= cfg.max_couples then
        raise exception 'beta_full' using errcode = '42501';
      end if;
    end if;
  end if;
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name', ''), 'Player'))
  on conflict (id) do nothing;
  return new;
end $$;

-- ── starting a city: a beta code (given at sign-up, or now), under the cap ──
drop function if exists public.create_crew(text, date);
create or replace function public.create_crew(crew_name text, started date, beta text default null, rule text default 'stays')
returns public.crews
language plpgsql security definer set search_path = public as $$
declare c public.crews; cfg public.beta_config; bcode text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if public.my_crew() is not null then raise exception 'You''re already in a crew' using errcode = '42501'; end if;
  if coalesce(rule, 'stays') not in ('stays', 'leaves') then raise exception 'Bad rule' using errcode = '22023'; end if;
  select * into cfg from public.beta_config;
  if coalesce(cfg.invite_only, false) then
    bcode := upper(btrim(coalesce(nullif(beta, ''), (select u.raw_user_meta_data->>'invite' from auth.users u where u.id = auth.uid()), '')));
    -- the row lock makes two people using the last place take turns
    perform 1 from public.beta_codes b where b.code = bcode and b.uses < b.max_uses for update;
    if not found then raise exception 'invite_required' using errcode = '42501'; end if;
    if (select count(*) from public.crews) >= cfg.max_couples then raise exception 'beta_full' using errcode = '42501'; end if;
    update public.beta_codes b set uses = b.uses + 1 where b.code = bcode;
  end if;
  insert into public.crews (name, invite_code, started_on, after_breakup)
  values (coalesce(nullif(crew_name, ''), 'Our City'), public.new_invite_code(), started, coalesce(rule, 'stays'))
  returning * into c;
  update public.profiles set crew_id = c.id where id = auth.uid();
  return c;
end $$;
revoke execute on function public.create_crew(text, date, text, text) from public, anon;
grant execute on function public.create_crew(text, date, text, text) to authenticated;

-- ── joining: never a city someone left; remember when the couple became two ──
create or replace function public.join_crew(code text)
returns public.crews
language plpgsql security definer set search_path = public as $$
declare c public.crews; members int;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if public.my_crew() is not null then raise exception 'You''re already in a crew' using errcode = '42501'; end if;
  delete from public.join_attempts where at < now() - interval '1 day';
  if (select count(*) from public.join_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many tries with the wrong code. Wait an hour, then try again.' using errcode = '42501';
  end if;
  -- the row lock makes two people joining at the same moment take turns
  select * into c from public.crews where invite_code = upper(trim(code)) for update;
  if c.id is not null then
    select count(*) into members from public.profiles where crew_id = c.id;
  end if;
  -- one answer for "no such code", "full" and "someone left", so guessing can't find live codes
  if c.id is null or members >= 2 or c.left_at is not null then
    insert into public.join_attempts (user_id) values (auth.uid());
    return null;
  end if;
  update public.profiles set crew_id = c.id where id = auth.uid();
  -- full now: retire the code, so it lets nobody in later
  perform set_config('vv.trusted', 'on', true);
  update public.crews set invite_code = public.new_invite_code(), paired_at = now() where id = c.id returning * into c;
  perform set_config('vv.trusted', '', true);
  return c;
end $$;

-- ── the rule for leaving: alone I choose; two of us, one proposes and the other agrees ──
create or replace function public.set_after_breakup(rule text) returns public.crews
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c public.crews; partner uuid;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if rule not in ('stays', 'leaves') then raise exception 'Bad rule' using errcode = '22023'; end if;
  select * into c from public.crews where id = public.my_crew() for update;
  if c.id is null then raise exception 'No crew' using errcode = '42501'; end if;
  select id into partner from public.profiles where crew_id = c.id and id <> me limit 1;
  perform set_config('vv.trusted', 'on', true);
  if partner is null or rule = c.after_breakup
     or (c.after_breakup_proposal = rule and c.after_breakup_by = partner) then
    update public.crews set after_breakup = rule, after_breakup_proposal = null, after_breakup_by = null
     where id = c.id returning * into c;
  else
    update public.crews set after_breakup_proposal = rule, after_breakup_by = me where id = c.id returning * into c;
  end if;
  perform set_config('vv.trusted', '', true);
  return c;
end $$;
revoke execute on function public.set_after_breakup(text) from public, anon;
grant execute on function public.set_after_breakup(text) to authenticated;

-- whether what I made for the two of us stays with my partner when I go: the couple's rule, not my mood that day
create or replace function public.vv_keeps_for_partner(me uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select k.after_breakup = 'stays' from public.profiles p join public.crews k on k.id = p.crew_id
                    where p.id = me and exists (select 1 from public.profiles q where q.crew_id = k.id and q.id <> me)), false)
$$;
revoke execute on function public.vv_keeps_for_partner(uuid) from public, anon, authenticated;

-- my photos to remove before I go (the storage API removes files; the database can't). The argument is kept for
-- older phones and no longer decides: the couple's rule does.
create or replace function public.my_photo_paths(keep_for_partner boolean default false) returns setof text
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid := public.my_crew(); keep boolean := public.vv_keeps_for_partner(auth.uid());
begin
  return query
    select o.name from storage.objects o
    where o.bucket_id = 'photos' and o.owner = me
      and not (keep and (
        exists (select 1 from public.missions m where m.crew_id = c and m.proof_path = o.name
                and (m.assignee is distinct from me or m.status = 'completed'))
        or exists (select 1 from public.memories x where x.crew_id = c and o.name = any (x.photos))
        or exists (select 1 from public.crews k where k.id = c and k.frame_photo = o.name)
        or exists (select 1 from public.chat_messages cm where cm.crew_id = c and cm.media = o.name and cm.deleted_at is null)));
end $$;

-- what I made for the two of us becomes my partner's (keeping for the partner)
create or replace function public.vv_hand_over(me uuid, c uuid, p uuid, tz text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('vv.trusted', 'on', true);
  -- missions I completed: the story stays as my partner's memory, the points leave with me
  insert into public.memories (crew_id, created_by, title, note, day, kind, photos, place_name, lat, lng)
    select c, p, left(btrim(m.title), 80), left(m.proof_note, 1000),
           (coalesce(m.completed_at, m.updated_at) at time zone tz)::date,
           case when m.category in ('romance', 'date') then 'date' when m.category = 'errand' then 'home' else 'fun' end,
           case when m.proof_path is not null and public.vv_crew_photo(c, m.proof_path) then array[m.proof_path] else '{}'::text[] end,
           left(m.place_name, 120),
           case when m.lng is not null then m.lat end, case when m.lat is not null then m.lng end
    from public.missions m
    where m.crew_id = c and m.assignee = me and m.status = 'completed' and length(btrim(m.title)) > 0 and (not m.is_secret or m.unlocked_at is not null);
  update public.missions set created_by = p where crew_id = c and created_by = me and (assignee is null or assignee = p);
  update public.mission_secrets s set created_by = p from public.missions m
    where s.mission_id = m.id and m.crew_id = c and s.created_by = me and m.created_by = p;
  update public.events set created_by = p where crew_id = c and created_by = me;
  update public.task_lists set created_by = p where crew_id = c and created_by = me;
  update public.tasks set created_by = p where crew_id = c and created_by = me;
  update public.future_goals set created_by = p where crew_id = c and created_by = me;
  update public.decisions set created_by = p where crew_id = c and created_by = me;
  update public.decision_options set created_by = p where crew_id = c and created_by = me;
  update public.memories set created_by = p where crew_id = c and created_by = me;
  update public.room_items set bought_by = p, price = 0 where crew_id = c and bought_by = me;
  -- shared money stays the couple's; my own money leaves with me
  update public.money_entries set user_id = p where crew_id = c and user_id = me and scope = 'shared';
  update public.savings_snapshots set user_id = p where crew_id = c and user_id = me and owner is null;
  update public.savings_goals set user_id = p where crew_id = c and user_id = me and owner is null;
  update public.goal_moves g set user_id = p from public.savings_goals s
    where g.goal_id = s.id and s.owner is null and g.crew_id = c and g.user_id = me;
  update public.budgets set user_id = p where crew_id = c and user_id = me and owner is null;
  update public.recurring set user_id = p where crew_id = c and user_id = me and owner is null;
  update public.money_categories set user_id = p where crew_id = c and user_id = me;
  -- the files that stay are my partner's now: I can no longer remove them from outside the couple
  update storage.objects set owner = p where bucket_id = 'photos' and owner = me and name like c::text || '/%';
  perform set_config('vv.trusted', '', true);
end $$;
revoke execute on function public.vv_hand_over(uuid, uuid, uuid, text) from public, anon, authenticated;

-- after someone goes: a city with nobody left goes too; a city with someone left takes no one new
create or replace function public.vv_after_leaving(c uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if c is null then return; end if;
  if not exists (select 1 from public.profiles where crew_id = c) then
    delete from public.crews where id = c;
  else
    perform set_config('vv.trusted', 'on', true);
    update public.crews set left_at = now(), invite_code = public.new_invite_code(),
           after_breakup_proposal = null, after_breakup_by = null where id = c;
    perform set_config('vv.trusted', '', true);
  end if;
end $$;
revoke execute on function public.vv_after_leaving(uuid) from public, anon, authenticated;

create or replace function public.delete_my_account(keep_for_partner boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid; p uuid; tz text; keep boolean;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select crew_id, coalesce(time_zone, 'America/New_York') into c, tz from public.profiles where id = me;
  if c is not null then select id into p from public.profiles where crew_id = c and id <> me limit 1; end if;
  keep := public.vv_keeps_for_partner(me);
  if keep then perform public.vv_hand_over(me, c, p, tz); end if;
  -- the chat: keeping, my messages stay without my name; otherwise they go (chat_leave)
  perform set_config('vv.leaving_keep', case when keep then 'on' else '' end, true);
  delete from auth.users where id = me;
  perform set_config('vv.leaving_keep', '', true);
  perform public.vv_after_leaving(c);
end $$;

-- leaving the couple, keeping my account: the same as deleting it for everything in the couple, then I start
-- again with my name, my language, my phone's notifications and my V's look
create or replace function public.leave_crew() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid; p uuid; tz text; keep boolean;
  prof jsonb; push jsonb; prefs jsonb; vset jsonb;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select crew_id, coalesce(time_zone, 'America/New_York'), to_jsonb(x) into c, tz, prof from public.profiles x where id = me;
  if c is null then raise exception 'No crew' using errcode = '42501'; end if;
  select id into p from public.profiles where crew_id = c and id <> me limit 1;
  keep := public.vv_keeps_for_partner(me);
  if keep then perform public.vv_hand_over(me, c, p, tz); end if;
  select coalesce(jsonb_agg(to_jsonb(s)), '[]') into push from public.push_subscriptions s where s.user_id = me;
  select to_jsonb(n) into prefs from public.notification_prefs n where n.user_id = me;
  select to_jsonb(v) into vset from public.v_settings v where v.user_id = me;
  perform set_config('vv.leaving_keep', case when keep then 'on' else '' end, true);
  delete from public.profiles where id = me;
  perform set_config('vv.leaving_keep', '', true);
  insert into public.profiles select * from jsonb_populate_record(null::public.profiles,
    prof || jsonb_build_object('crew_id', null, 'location_level', 'city', 'lat', null, 'lng', null, 'location_at', null, 'title', ''));  -- a new partner starts from the safest sharing
  insert into public.push_subscriptions select * from jsonb_populate_recordset(null::public.push_subscriptions, push);
  if prefs is not null then insert into public.notification_prefs select * from jsonb_populate_record(null::public.notification_prefs, prefs); end if;
  if vset is not null then insert into public.v_settings select * from jsonb_populate_record(null::public.v_settings, vset); end if;
  perform public.vv_after_leaving(c);
end $$;
revoke execute on function public.leave_crew() from public, anon;
grant execute on function public.leave_crew() to authenticated;

-- ── V: a ceiling for every couple together, and a lower one per couple during the beta ──
create or replace function public.v_reserve(k uuid, uid uuid, micro bigint, cap_micro bigint, per_day int, per_minute int)
returns text language plpgsql security definer set search_path = public as $$
declare
  m date := date_trunc('month', now() at time zone 'UTC')::date;
  d date := (now() at time zone 'UTC')::date;
  mi timestamptz := date_trunc('minute', now());
  u public.v_usage;
  r public.v_rate;
  cfg public.beta_config;
begin
  select * into cfg from public.beta_config;
  -- the whole month's spending: one lock for everyone, so two couples can't both take the last dollar
  perform pg_advisory_xact_lock(hashtext('v_reserve_all'));
  if cfg.id is not null and (select coalesce(sum(spent_micro + reserved_micro), 0) from public.v_usage where month = m) + micro > cfg.v_cap_all_micro then
    return 'budget';
  end if;
  insert into public.v_usage (crew_key, month) values (k, m) on conflict do nothing;
  select * into u from public.v_usage where crew_key = k and month = m for update;
  if u.spent_micro + u.reserved_micro + micro > least(cap_micro, coalesce(cfg.v_cap_couple_micro, cap_micro)) then return 'budget'; end if;
  insert into public.v_rate (user_id, day) values (uid, d) on conflict do nothing;
  select * into r from public.v_rate where user_id = uid and day = d for update;
  if r.requests >= per_day then return 'day'; end if;
  if r.minute = mi and r.minute_requests >= per_minute then return 'minute'; end if;
  update public.v_rate set requests = requests + 1,
    minute_requests = case when minute = mi then minute_requests + 1 else 1 end, minute = mi
    where user_id = uid and day = d;
  update public.v_usage set reserved_micro = reserved_micro + micro, requests = requests + 1 where crew_key = k and month = m;
  return 'ok';
end $$;

-- the shared talk's consent: only for my own couple (the server, without a person, may ask about any)
create or replace function public.v_shared_on(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select count(*) = 2 from public.v_shared_consent s
    join public.profiles p on p.id = s.user_id and p.crew_id = s.crew_id
   where s.crew_id = c and (auth.uid() is null or c = public.my_crew())
$$;

-- ── feedback: words people choose to send, nothing else ──
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  app_version text not null default '' check (char_length(app_version) <= 40),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;

create or replace function public.send_feedback(body text, app_version text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if (select count(*) from public.feedback f where f.user_id = auth.uid() and f.created_at > now() - interval '1 day') >= 10 then
    raise exception 'Thanks! That’s enough for today.' using errcode = '42501';
  end if;
  insert into public.feedback (user_id, body, app_version) values (auth.uid(), btrim(body), left(coalesce(app_version, ''), 40));
end $$;
revoke execute on function public.send_feedback(text, text) from public, anon;
grant execute on function public.send_feedback(text, text) to authenticated;

-- ── metrics: which days a person opened the app, nothing about what they did ──
create table if not exists public.app_days (
  user_id uuid not null references public.profiles(id) on delete cascade,
  crew_id uuid references public.crews(id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
alter table public.app_days enable row level security;
revoke all on public.app_days from anon, authenticated;

create or replace function public.mark_seen() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.app_days (user_id, crew_id, day)
    values (auth.uid(), public.my_crew(), (now() at time zone 'UTC')::date)
    on conflict (user_id, day) do update set crew_id = excluded.crew_id;
  delete from public.app_days where day < (now() at time zone 'UTC')::date - 400;
end $$;
revoke execute on function public.mark_seen() from public, anon;
grant execute on function public.mark_seen() to authenticated;

-- the owner's numbers (Supabase dashboard, SQL editor: select * from beta_metrics). No grants: not reachable from the app.
create or replace view public.beta_metrics with (security_invoker = false) as
with today as (select (now() at time zone 'UTC')::date d)
select
  -- Weekly Active Couples: both of them opened the app in the last 7 days
  (select count(*) from (select a.crew_id from public.app_days a, today
     where a.crew_id is not null and a.day > today.d - 7 group by a.crew_id having count(distinct a.user_id) = 2) w) as wac,
  -- at least one of them did something the other one saw (the activity feed counts kinds, never reads them)
  (select count(distinct x.crew_id) from public.activity x where x.created_at > now() - interval '7 days') as wac_shared,
  (select count(*) from public.crews) as couples,
  (select count(*) from public.crews where paired_at is not null) as couples_paired,
  (select count(*) from public.crews where left_at is not null) as couples_left,
  (select count(*) from public.crews where created_at > now() - interval '7 days') as couples_new_7d,
  (select round(extract(epoch from percentile_cont(0.5) within group (order by paired_at - created_at)) / 60)
     from public.crews where paired_at is not null and created_at > now() - interval '90 days') as median_minutes_to_pair,
  (select round(extract(epoch from percentile_cont(0.5) within group (order by f.first_at - k.paired_at)) / 60)
     from public.crews k join (select crew_id, min(created_at) first_at from public.activity group by crew_id) f on f.crew_id = k.id
     where k.paired_at is not null and f.first_at >= k.paired_at) as median_minutes_to_first_shared,
  (select coalesce(sum(spent_micro), 0) / 1e6 from public.v_usage where month = date_trunc('month', now() at time zone 'UTC')::date) as v_spent_usd_month,
  (select count(*) from public.feedback where created_at > now() - interval '7 days') as feedback_7d;
revoke all on public.beta_metrics from public, anon, authenticated;

-- ── hygiene: the visitor role and signed-in people never needed these table rights ──
do $$ declare t record; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p') loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t.relname);
  end loop;
end $$;
alter default privileges in schema public revoke truncate, trigger, references on tables from anon, authenticated;

commit;
