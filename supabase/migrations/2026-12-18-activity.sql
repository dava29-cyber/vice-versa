-- ───────────────────────── notifications: the activity feed ─────────────────────────
-- What your partner did in your shared life, one row per thing, written only by the server (triggers below).
-- Private things never make a row: money kept "only me", personal savings accounts, personal goals and bills,
-- secret missions. A row that is still unread and less than 10 minutes old takes repeats (count + 1), so three
-- edits of one plan are one line. Push goes out from /api/activity, called by the database (pg_net) when set up.
begin;

create table if not exists public.activity (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  -- whoever leaves takes their lines with them
  actor uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind ~ '^[a-z]+\.[a-z]+$'),
  category text not null check (category in ('plans', 'money', 'life', 'memories', 'play', 'chat')),
  level text not null check (level in ('important', 'regular', 'minor')),
  ref_table text not null default '',
  ref_id uuid,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  group_key text,
  count int not null default 1 check (count >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists activity_recipient_idx on public.activity(recipient, updated_at desc);
create index if not exists activity_group_idx on public.activity(recipient, group_key) where read_at is null and group_key is not null;
alter table public.activity enable row level security;
revoke all on public.activity from anon, authenticated;
grant select, update on public.activity to authenticated;
drop policy if exists activity_read on public.activity;
create policy activity_read on public.activity for select using (recipient = auth.uid());
drop policy if exists activity_mark on public.activity;
create policy activity_mark on public.activity for update using (recipient = auth.uid()) with check (recipient = auth.uid());

-- a phone may only mark a line read (or unread); the rest is the server's
create or replace function public.activity_guard() returns trigger language plpgsql as $$
begin
  if public.vv_trusted() then return new; end if;
  if (new.id, new.crew_id, new.recipient, new.actor, new.kind, new.category, new.level, new.ref_table, new.ref_id,
      new.data, new.group_key, new.count, new.created_at, new.updated_at)
     is distinct from
     (old.id, old.crew_id, old.recipient, old.actor, old.kind, old.category, old.level, old.ref_table, old.ref_id,
      old.data, old.group_key, old.count, old.created_at, old.updated_at) then
    raise exception 'Only read marks change here' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists activity_guard on public.activity;
create trigger activity_guard before update on public.activity for each row execute function public.activity_guard();

-- Each person's own settings: categories off, quiet hours in their time zone, what the lock screen shows.
create table if not exists public.notification_prefs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  off text[] not null default '{}' check (off <@ array['plans', 'money', 'life', 'memories', 'play', 'chat']),
  quiet boolean not null default true,
  quiet_from smallint not null default 23 check (quiet_from between 0 and 23),
  quiet_to smallint not null default 8 check (quiet_to between 0 and 23),
  quiet_important boolean not null default false,
  preview text not null default 'safe' check (preview in ('full', 'safe', 'hidden')),
  updated_at timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
revoke all on public.notification_prefs from anon;
grant select, insert, update, delete on public.notification_prefs to authenticated;
drop policy if exists notification_prefs_own on public.notification_prefs;
create policy notification_prefs_own on public.notification_prefs for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── date invitations: a plan can ask the partner "are you in?" ──
alter table public.events add column if not exists invitee uuid references public.profiles(id) on delete set null;
alter table public.events add column if not exists invite text;
alter table public.events add column if not exists invite_note text not null default '';
alter table public.events add column if not exists answered_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'events_invite_state') then
    alter table public.events add constraint events_invite_state
      check ((invite is null and invitee is null) or (invite in ('pending', 'yes', 'no') and invitee is not null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'events_invite_note_len') then
    alter table public.events add constraint events_invite_note_len check (char_length(invite_note) <= 140);
  end if;
end $$;

create or replace function public.events_invite_guard() returns trigger language plpgsql as $$
declare me uuid := auth.uid();
begin
  if public.vv_trusted() then return new; end if;
  if tg_op = 'INSERT' then
    if new.invitee is not null then
      if new.invitee = new.created_by or not exists (
        select 1 from public.profiles where id = new.invitee and crew_id = new.crew_id) then
        raise exception 'Only your partner can be invited' using errcode = '42501';
      end if;
      new.invite := 'pending';
    else
      new.invite := null;
    end if;
    new.invite_note := ''; new.answered_at := null;
    return new;
  end if;
  -- update
  if new.invitee is distinct from old.invitee or new.invite is distinct from old.invite
     or new.invite_note is distinct from old.invite_note or new.answered_at is distinct from old.answered_at then
    if old.invite = 'pending' and new.invite in ('yes', 'no') and new.invitee = old.invitee and me = old.invitee then
      new.answered_at := now();
    elsif old.invite = 'pending' and new.invite is null and new.invitee is null and me = old.created_by then
      new.invite_note := ''; new.answered_at := null;
    elsif old.invite is null and new.invite is null and new.invitee is null then
      null;  -- nothing about the invite really changed
    else
      raise exception 'Only the invited partner answers, once' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists events_invite_guard on public.events;
create trigger events_invite_guard before insert or update on public.events
  for each row execute function public.events_invite_guard();

-- ── writing a line ──
create or replace function public.activity_partner(c uuid, who uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from profiles where crew_id = c and id <> who order by id limit 1
$$;

-- "today" and "tomorrow" as the person who gets the line sees them
create or replace function public.activity_soon(recipient uuid, d date) returns boolean
language sql stable security definer set search_path = public as $$
  select d between (now() at time zone coalesce((select time_zone from profiles where id = recipient), 'America/New_York'))::date
               and (now() at time zone coalesce((select time_zone from profiles where id = recipient), 'America/New_York'))::date + 1
$$;

create or replace function public.activity_add(c uuid, recipient uuid, actor uuid, k text, cat text, lvl text,
  tbl text, ref uuid, d jsonb, gkey text) returns void
language plpgsql security definer set search_path = public as $$
declare hit uuid; was text := coalesce(current_setting('vv.trusted', true), '');
begin
  if recipient is null or actor is null or recipient = actor then return; end if;
  -- the couple or one of the two is being deleted right now (leaving, closing): nobody is left to tell
  if not exists (select 1 from crews where id = c)
     or not exists (select 1 from profiles where id = recipient and crew_id = c)
     or not exists (select 1 from profiles where id = actor) then
    return;
  end if;
  if gkey is not null then
    select id into hit from activity
     where activity.recipient = activity_add.recipient and group_key = gkey and read_at is null
       and updated_at > now() - interval '10 minutes'
     order by updated_at desc limit 1;
    if hit is not null then
      perform set_config('vv.trusted', 'on', true);
      update activity set count = count + 1, data = d, kind = k, level = lvl, updated_at = now() where id = hit;
      perform set_config('vv.trusted', was, true);
      return;
    end if;
  end if;
  insert into activity (crew_id, recipient, actor, kind, category, level, ref_table, ref_id, data, group_key)
  values (c, recipient, actor, k, cat, lvl, tbl, ref, coalesce(d, '{}'), gkey);
end $$;

-- push: the database calls /api/activity when pg_net and the two Vault secrets are there; otherwise nothing
create or replace function public.activity_dispatch(line uuid) returns void
language plpgsql security definer set search_path = public as $$
declare url text; secret text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net')
     or not exists (select 1 from pg_namespace where nspname = 'vault') then
    return;
  end if;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'vv_activity_url'$q$ into url;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'vv_activity_secret'$q$ into secret;
  if url is null or secret is null then return; end if;
  execute $q$select net.http_post(url := $1, body := $2, headers := $3)$q$
    using url, jsonb_build_object('id', line), jsonb_build_object('Content-Type', 'application/json', 'x-vv-secret', secret);
exception when others then
  -- a push that cannot leave never blocks the change itself
  raise warning 'activity push not sent: %', sqlerrm;
end $$;

create or replace function public.activity_push() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.level <> 'minor' and new.read_at is null
     and (tg_op = 'INSERT' or new.count is distinct from old.count) then
    perform public.activity_dispatch(new.id);
  end if;
  return null;
end $$;
drop trigger if exists activity_push on public.activity;
create trigger activity_push after insert or update on public.activity for each row execute function public.activity_push();

create or replace function public.activity_prune() returns void
language sql security definer set search_path = public as $$
  delete from activity where updated_at < now() - interval '90 days'
$$;

revoke execute on function public.activity_partner(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.activity_soon(uuid, date) from public, anon, authenticated;
revoke execute on function public.activity_add(uuid, uuid, uuid, text, text, text, text, uuid, jsonb, text) from public, anon, authenticated;
revoke execute on function public.activity_dispatch(uuid) from public, anon, authenticated;
revoke execute on function public.activity_prune() from public, anon, authenticated;

-- ── what makes a line ──
create or replace function public.activity_from_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.events := coalesce(new, old);
  actor uuid := coalesce(auth.uid(), r.created_by);
  them uuid := activity_partner(r.crew_id, actor);
  d jsonb := jsonb_build_object('title', r.title, 'day', r.day, 'at_time', r.at_time);
begin
  if tg_op = 'INSERT' then
    if new.invite = 'pending' then
      perform activity_add(r.crew_id, new.invitee, actor, 'date.invited', 'plans', 'important', 'events', r.id, d, null);
    else
      perform activity_add(r.crew_id, them, actor, 'plan.added', 'plans', 'regular', 'events', r.id, d, null);
    end if;
  elsif tg_op = 'DELETE' then
    perform activity_add(r.crew_id, them, actor, 'plan.cancelled', 'plans',
      case when activity_soon(them, old.day) then 'important' else 'regular' end, 'events', r.id, d, null);
  else
    if old.invite = 'pending' and new.invite in ('yes', 'no') then
      perform activity_add(r.crew_id, new.created_by, actor, 'date.' || new.invite, 'plans', 'important', 'events', r.id,
        d || jsonb_build_object('note', new.invite_note), null);
    end if;
    if (new.day, new.at_time) is distinct from (old.day, old.at_time) then
      if activity_soon(them, old.day) or activity_soon(them, new.day) then
        perform activity_add(r.crew_id, them, actor, 'plan.moved', 'plans', 'important', 'events', r.id,
          d || jsonb_build_object('from_day', old.day, 'from_time', old.at_time), null);
      else
        perform activity_add(r.crew_id, them, actor, 'plan.moved', 'plans', 'regular', 'events', r.id,
          d || jsonb_build_object('from_day', old.day, 'from_time', old.at_time), 'plan:' || r.id);
      end if;
    elsif (new.title, new.note, new.place_id) is distinct from (old.title, old.note, old.place_id) then
      perform activity_add(r.crew_id, them, actor, 'plan.edited', 'plans', 'minor', 'events', r.id, d, 'plan:' || r.id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists activity_events on public.events;
create trigger activity_events after insert or update or delete on public.events
  for each row execute function public.activity_from_events();

create or replace function public.activity_from_savings() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.user_id); prev numeric;
begin
  if new.owner is not null then return null; end if;   -- someone's own account stays theirs
  if tg_op = 'UPDATE' and new.balance = old.balance then return null; end if;
  select balance into prev from savings_snapshots
   where crew_id = new.crew_id and owner is null and id <> new.id and (day, created_at) < (new.day, new.created_at)
   order by day desc, created_at desc limit 1;
  perform activity_add(new.crew_id, activity_partner(new.crew_id, actor), actor, 'savings.updated', 'money', 'regular',
    'savings_snapshots', new.id, jsonb_build_object('balance', new.balance, 'delta', new.balance - prev), 'savings');
  return null;
end $$;
drop trigger if exists activity_savings on public.savings_snapshots;
create trigger activity_savings after insert or update on public.savings_snapshots
  for each row execute function public.activity_from_savings();

create or replace function public.activity_from_goals() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.user_id); them uuid;
begin
  if new.owner is not null then return null; end if;
  them := activity_partner(new.crew_id, actor);
  if tg_op = 'INSERT' then
    perform activity_add(new.crew_id, them, actor, 'goal.added', 'money', 'regular', 'savings_goals', new.id,
      jsonb_build_object('title', new.title, 'target', new.target), null);
  elsif new.done_at is not null and old.done_at is null then
    perform activity_add(new.crew_id, them, actor, 'goal.done', 'money', 'regular', 'savings_goals', new.id,
      jsonb_build_object('title', new.title, 'target', new.target), null);
  end if;
  return null;
end $$;
drop trigger if exists activity_goals on public.savings_goals;
create trigger activity_goals after insert or update on public.savings_goals
  for each row execute function public.activity_from_goals();

create or replace function public.activity_from_goal_moves() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.user_id); g public.savings_goals;
begin
  select * into g from savings_goals where id = new.goal_id;
  if g.id is null or g.owner is not null then return null; end if;
  perform activity_add(new.crew_id, activity_partner(new.crew_id, actor), actor, 'goal.moved', 'money', 'regular',
    'savings_goals', g.id, jsonb_build_object('title', g.title, 'amount', new.amount), 'goal:' || g.id);
  return null;
end $$;
drop trigger if exists activity_goal_moves on public.goal_moves;
create trigger activity_goal_moves after insert on public.goal_moves
  for each row execute function public.activity_from_goal_moves();

create or replace function public.activity_from_recurring() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.user_id);
begin
  if new.owner is not null then return null; end if;
  perform activity_add(new.crew_id, activity_partner(new.crew_id, actor), actor, 'bill.added', 'money', 'regular',
    'recurring', new.id, jsonb_build_object('title', new.name, 'amount', new.amount, 'kind', new.kind), null);
  return null;
end $$;
drop trigger if exists activity_recurring on public.recurring;
create trigger activity_recurring after insert on public.recurring
  for each row execute function public.activity_from_recurring();

create or replace function public.activity_from_futures() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.created_by); them uuid := activity_partner(new.crew_id, actor);
        d jsonb := jsonb_build_object('title', new.title);
begin
  if tg_op = 'INSERT' then
    perform activity_add(new.crew_id, them, actor, 'future.added', 'life', 'regular', 'future_goals', new.id, d, null);
  elsif new.done_at is not null and old.done_at is null then
    perform activity_add(new.crew_id, them, actor, 'future.done', 'life', 'regular', 'future_goals', new.id, d, null);
  elsif (to_jsonb(new) - 'updated_at' - 'created_by') is distinct from (to_jsonb(old) - 'updated_at' - 'created_by') then
    perform activity_add(new.crew_id, them, actor, 'future.edited', 'life', 'minor', 'future_goals', new.id, d, 'future:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists activity_futures on public.future_goals;
create trigger activity_futures after insert or update on public.future_goals
  for each row execute function public.activity_from_futures();

create or replace function public.activity_from_decisions() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.created_by); them uuid := activity_partner(new.crew_id, actor);
        d jsonb := jsonb_build_object('title', new.title);
begin
  if tg_op = 'INSERT' then
    perform activity_add(new.crew_id, them, actor, 'decision.added', 'life', 'regular', 'decisions', new.id, d, null);
  elsif new.decided_at is not null and old.decided_at is null then
    perform activity_add(new.crew_id, them, actor, 'decision.made', 'life', 'regular', 'decisions', new.id, d, null);
  elsif actor = any(new.answered) and not actor = any(old.answered) then
    -- the second answer opens both: "answers are in" instead of "your turn"
    perform activity_add(new.crew_id, them, actor,
      case when cardinality(new.answered) >= 2 then 'decision.revealed' else 'decision.answered' end,
      'life', 'regular', 'decisions', new.id, d, null);
  end if;
  return null;
end $$;
drop trigger if exists activity_decisions on public.decisions;
create trigger activity_decisions after insert or update on public.decisions
  for each row execute function public.activity_from_decisions();

create or replace function public.activity_from_tasks() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.created_by); d jsonb := jsonb_build_object('title', new.title);
begin
  if new.assignee is not null and new.assignee <> actor
     and (tg_op = 'INSERT' or new.assignee is distinct from old.assignee) then
    perform activity_add(new.crew_id, new.assignee, actor, 'task.assigned', 'life', 'regular', 'tasks', new.id, d, null);
  end if;
  if tg_op = 'UPDATE' and new.done_at is not null and old.done_at is null and new.created_by <> actor then
    perform activity_add(new.crew_id, new.created_by, actor, 'task.done', 'life', 'minor', 'tasks', new.id, d, null);
  end if;
  return null;
end $$;
drop trigger if exists activity_tasks on public.tasks;
create trigger activity_tasks after insert or update on public.tasks
  for each row execute function public.activity_from_tasks();

create or replace function public.activity_from_memories() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.created_by); them uuid := activity_partner(new.crew_id, actor);
        d jsonb := jsonb_build_object('title', new.title, 'day', new.day);
begin
  if tg_op = 'INSERT' then
    perform activity_add(new.crew_id, them, actor, 'memory.added', 'memories', 'regular', 'memories', new.id, d, null);
  elsif (to_jsonb(new) - 'updated_at' - 'created_by') is distinct from (to_jsonb(old) - 'updated_at' - 'created_by') then
    perform activity_add(new.crew_id, them, actor, 'memory.edited', 'memories', 'minor', 'memories', new.id, d, 'memory:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists activity_memories on public.memories;
create trigger activity_memories after insert or update on public.memories
  for each row execute function public.activity_from_memories();

create or replace function public.activity_from_room() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.bought_by);
begin
  perform activity_add(new.crew_id, activity_partner(new.crew_id, actor), actor, 'safehouse.added', 'play', 'regular',
    'room_items', new.id, jsonb_build_object('item', new.item_key), null);
  return null;
end $$;
drop trigger if exists activity_room on public.room_items;
create trigger activity_room after insert on public.room_items
  for each row execute function public.activity_from_room();

create or replace function public.activity_from_missions() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.created_by);
begin
  if new.assignee is null or new.assignee = actor then return null; end if;
  if new.is_secret and new.unlocked_at is null then return null; end if;  -- a secret stays a secret
  perform activity_add(new.crew_id, new.assignee, actor, 'mission.new', 'play', 'important', 'missions', new.id,
    jsonb_build_object('title', new.title), null);
  return null;
end $$;
drop trigger if exists activity_missions on public.missions;
create trigger activity_missions after insert on public.missions
  for each row execute function public.activity_from_missions();

create or replace function public.activity_from_games() returns trigger
language plpgsql security definer set search_path = public as $$
declare actor uuid := coalesce(auth.uid(), new.created_by);
begin
  if new.mode = 'solo' then return null; end if;
  perform activity_add(new.crew_id, activity_partner(new.crew_id, actor), actor, 'game.invited', 'play', 'regular',
    'game_matches', new.id, jsonb_build_object('game', new.game), null);
  return null;
end $$;
drop trigger if exists activity_games on public.game_matches;
create trigger activity_games after insert on public.game_matches
  for each row execute function public.activity_from_games();

-- the server (cron, push) works with the admin key: it needs these, as Supabase gives tables made in its editor
grant all on public.activity, public.notification_prefs, public.reminder_log, public.deleted_rows to service_role;
grant execute on function public.activity_prune() to service_role;
grant select, usage on sequence public.deleted_rows_id_seq to authenticated, service_role;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'activity') then
    alter publication supabase_realtime add table public.activity;
  end if;
end $$;

commit;
