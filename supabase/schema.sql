-- VICE VERSA database schema
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to run again: it only creates what is missing.

-- ───────────────────────── tables ─────────────────────────

create table if not exists public.crews (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Our City',
  invite_code text not null unique,
  started_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  crew_id uuid references public.crews(id) on delete set null,
  name text not null default 'Player',
  title text not null default '',
  color text not null default '#ff2e88',
  avatar_path text,
  share_location boolean not null default false,
  lat double precision,
  lng double precision,
  location_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  assignee uuid references public.profiles(id) on delete cascade, -- null = co-op
  category text not null check (category in ('errand','romance','date','adventure','challenge','heist')),
  title text not null,
  briefing text not null default '',
  difficulty int not null default 2 check (difficulty between 1 and 5),
  xp_reward int not null default 0,
  cash_reward int not null default 0,
  reward_text text not null default '',
  objectives jsonb not null default '[]'::jsonb,
  lat double precision,
  lng double precision,
  place_name text not null default '',
  radius_m int not null default 150,
  deadline timestamptz,
  is_secret boolean not null default false,
  unlock_at timestamptz,
  unlocked_at timestamptz,
  requires_proof boolean not null default false,
  status text not null default 'offered'
    check (status in ('offered','active','review','completed','declined','failed','cancelled')),
  proof_path text,
  proof_note text not null default '',
  submitted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists missions_crew_idx on public.missions(crew_id);

create table if not exists public.shop_items (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  owner uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  price int not null check (price >= 0),
  icon text not null default 'gift',
  created_at timestamptz not null default now()
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  item_id uuid references public.shop_items(id) on delete set null,
  buyer uuid not null references public.profiles(id) on delete cascade,
  seller uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  price int not null,
  status text not null default 'owned' check (status in ('owned','redeemed')),
  created_at timestamptz not null default now(),
  redeemed_at timestamptz
);

create table if not exists public.daily_completions (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  challenge_key text not null,
  xp int not null default 0 check (xp between 0 and 200),
  cash int not null default 0 check (cash between 0 and 500),
  proof_path text,
  created_at timestamptz not null default now(),
  unique (user_id, day, challenge_key)
);

-- Real-life money log: what each of you made and spent, per day.
create table if not exists public.money_entries (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('made','spent')),
  amount numeric(12,2) not null check (amount > 0),
  category text not null default 'other',
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists money_crew_day_idx on public.money_entries(crew_id, day);

-- Added after the first release: monthly savings goal for the crew.
alter table public.crews add column if not exists monthly_goal numeric(12,2);
-- The app language each person picked (en, uk, ru...). Synced to all their devices through realtime; the partner's
-- phone reads it to write pushes in this person's language. A format check, not a fixed list: a new language needs no migration.
alter table public.profiles add column if not exists locale text not null default 'en';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_locale_format') then
    alter table public.profiles add constraint profiles_locale_format check (locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$');
  end if;
end $$;

-- Added later: your own places on the map (work, gym, hobbies...).
create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  kind text not null default 'other' check (kind in ('home','work','gym','hobby','food','other')),
  lat double precision not null,
  lng double precision not null,
  address text not null default '',
  created_at timestamptz not null default now()
);

-- Gifts a partner promises for one of your achievements.
create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  giver uuid not null references public.profiles(id) on delete cascade,
  recipient uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null,
  text text not null,
  surprise boolean not null default false,
  unlocked_at timestamptz,
  redeemed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (crew_id, recipient, achievement_id)
);
-- (first release keyed gifts on recipient + achievement only; per crew is right)
alter table public.gifts drop constraint if exists gifts_recipient_achievement_id_key;

-- Real savings balances, updated whenever you like. owner null = joint account.
create table if not exists public.savings_snapshots (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  owner uuid references public.profiles(id) on delete cascade,
  day date not null,
  balance numeric(12,2) not null check (balance >= 0),
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists savings_crew_idx on public.savings_snapshots(crew_id, day);

alter table public.crews add column if not exists savings_goal numeric(12,2);
alter table public.crews add column if not exists savings_goal_label text not null default '';

-- The real content of a secret mission. Only its author can read it until the mission is revealed.
create table if not exists public.mission_secrets (
  mission_id uuid primary key references public.missions(id) on delete cascade deferrable initially deferred,
  crew_id uuid not null references public.crews(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  briefing text not null default '',
  objectives jsonb not null default '[]'::jsonb,
  place_name text not null default '',
  reward_text text not null default ''
);

-- Added in season 2: the couple's safehouse. One row per thing bought; it stands in the room while `placed`.
create table if not exists public.room_items (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  item_key text not null,
  bought_by uuid not null references public.profiles(id) on delete cascade,
  price int not null check (price >= 0),
  placed boolean not null default true,
  created_at timestamptz not null default now(),
  unique (crew_id, item_key)
);

-- Added for the arcade: games the two of you play against each other, and solo runs for a record.
create table if not exists public.game_matches (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  game text not null check (game in ('sea', 'pool', 'skyline')),
  mode text not null default 'duel' check (mode in ('duel', 'solo')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  opponent uuid references public.profiles(id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'setup', 'active', 'done', 'declined')),
  turn uuid,
  state jsonb not null default '{}'::jsonb,
  last_move jsonb,
  seq int not null default 0,
  winner uuid,
  score int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists game_matches_crew on public.game_matches (crew_id, updated_at desc);

-- Where each player's ships are in Sea Battle. Only their owner reads them until the game is over.
create table if not exists public.game_secrets (
  match_id uuid not null references public.game_matches(id) on delete cascade,
  player uuid not null references public.profiles(id) on delete cascade,
  ships jsonb not null,
  primary key (match_id, player)
);

-- The couple's calendar: plans, trips, birthdays. Both partners add, edit and delete.
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  day date not null,
  at_time text check (at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  yearly boolean not null default false,
  place_id uuid references public.places(id) on delete set null,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists events_crew_day on public.events (crew_id, day);

-- The text of a surprise gift. Only the giver can read it until the gift unlocks.
create table if not exists public.gift_secrets (
  gift_id uuid primary key references public.gifts(id) on delete cascade deferrable initially deferred,
  crew_id uuid not null references public.crews(id) on delete cascade,
  giver uuid not null references public.profiles(id) on delete cascade,
  text text not null
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- ───────────────────────── helpers ─────────────────────────

create or replace function public.my_crew() returns uuid
language sql stable security definer set search_path = public as $$
  select crew_id from public.profiles where id = auth.uid()
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists missions_touch on public.missions;
create trigger missions_touch before update on public.missions
  for each row execute function public.touch_updated_at();
drop trigger if exists events_touch on public.events;
create trigger events_touch before update on public.events
  for each row execute function public.touch_updated_at();

-- New sign-up → profile row (name comes from sign-up metadata).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name', ''), 'Player'))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- A fresh invite code: 8 characters from 32 symbols (40 bits), from the server's secure random source.
create or replace function public.new_invite_code() returns text
language plpgsql volatile set search_path = public as $$
declare code text; b bytea; i int;
begin
  loop
    b := uuid_send(gen_random_uuid());
    code := '';
    -- bytes 6 and 8 carry the uuid's version and variant bits: skip them
    foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
      code := code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.crews where invite_code = code);
  end loop;
  return code;
end $$;

-- Start a new crew and join it. A player belongs to one crew.
create or replace function public.create_crew(crew_name text, started date)
returns public.crews
language plpgsql security definer set search_path = public as $$
declare c public.crews;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if public.my_crew() is not null then raise exception 'You''re already in a crew' using errcode = '42501'; end if;
  insert into public.crews (name, invite_code, started_on)
  values (coalesce(nullif(crew_name, ''), 'Our City'), public.new_invite_code(), started)
  returning * into c;
  update public.profiles set crew_id = c.id where id = auth.uid();
  return c;
end $$;

-- Wrong invite codes, kept for an hour, so nobody can try codes until one works.
-- Only the join function reads and writes it (row level security, no policies).
create table if not exists public.join_attempts (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists join_attempts_user_idx on public.join_attempts(user_id, at);
alter table public.join_attempts enable row level security;

-- Join an existing crew with its invite code. A crew holds two players.
-- A wrong or full code returns nothing rather than an error, so the wrong guess stays counted:
-- ten wrong guesses in an hour and the next try is refused until the hour is up.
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
  -- one answer for "no such code" and "full", so guessing can't find live codes
  if c.id is null or members >= 2 then
    insert into public.join_attempts (user_id) values (auth.uid());
    return null;
  end if;
  update public.profiles set crew_id = c.id where id = auth.uid();
  if members + 1 >= 2 then
    -- full now: retire the code, so it lets nobody in later
    perform set_config('vv.trusted', 'on', true);
    update public.crews set invite_code = public.new_invite_code() where id = c.id returning * into c;
    perform set_config('vv.trusted', '', true);
  end if;
  return c;
end $$;

-- crews that were already full before codes were retired
do $$ begin
  perform set_config('vv.trusted', 'on', true);
  update public.crews cr set invite_code = public.new_invite_code()
    where length(cr.invite_code) < 8 and (select count(*) from public.profiles p where p.crew_id = cr.id) >= 2;
  perform set_config('vv.trusted', '', true);
end $$;

grant execute on function public.my_crew() to authenticated;
grant execute on function public.create_crew(text, date) to authenticated;
grant execute on function public.join_crew(text) to authenticated;

-- New Supabase projects no longer grant table access automatically, so do it explicitly.
-- Row level security below decides which rows each player can actually see and change.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
-- the guess log is the join function's alone
revoke all on public.join_attempts from authenticated, anon;
-- the safehouse changes only through buy_room_item and place_room_item
revoke insert, update, delete on public.room_items from authenticated, anon;

-- ───────────────────────── row level security ─────────────────────────
-- Reading: everything in your crew. Writing: only your own rows, and anything that pays out
-- (missions, purchases, daily challenges, gifts) goes through the server rules further down.

alter table public.crews enable row level security;
alter table public.profiles enable row level security;
alter table public.missions enable row level security;
alter table public.shop_items enable row level security;
alter table public.purchases enable row level security;
alter table public.daily_completions enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.money_entries enable row level security;
alter table public.places enable row level security;
alter table public.gifts enable row level security;
alter table public.savings_snapshots enable row level security;
alter table public.mission_secrets enable row level security;
alter table public.gift_secrets enable row level security;
alter table public.room_items enable row level security;
drop policy if exists room_items_read on public.room_items;
create policy room_items_read on public.room_items for select to authenticated using (crew_id = public.my_crew());

alter table public.game_matches enable row level security;
alter table public.game_secrets enable row level security;
drop policy if exists game_matches_read on public.game_matches;
create policy game_matches_read on public.game_matches for select to authenticated using (crew_id = public.my_crew());
drop policy if exists game_secrets_read on public.game_secrets;
create policy game_secrets_read on public.game_secrets for select to authenticated using (
  player = auth.uid()
  or exists (select 1 from public.game_matches m where m.id = match_id and m.crew_id = public.my_crew() and m.status = 'done'));
alter table public.events enable row level security;
drop policy if exists events_read on public.events;
create policy events_read on public.events for select to authenticated using (crew_id = public.my_crew());
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated with check (
  crew_id = public.my_crew() and created_by = auth.uid()
  and (place_id is null or exists (select 1 from public.places p where p.id = place_id and p.crew_id = public.my_crew())));
drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated using (crew_id = public.my_crew()) with check (
  crew_id = public.my_crew()
  and (place_id is null or exists (select 1 from public.places p where p.id = place_id and p.crew_id = public.my_crew())));
drop policy if exists events_delete on public.events;
create policy events_delete on public.events for delete to authenticated using (crew_id = public.my_crew());
revoke all on public.events from anon;

-- games change only through the game functions below
revoke insert, update, delete on public.game_matches, public.game_secrets from authenticated, anon;

drop policy if exists crews_read on public.crews;
create policy crews_read on public.crews for select to authenticated using (id = public.my_crew());
drop policy if exists crews_update on public.crews;
create policy crews_update on public.crews for update to authenticated
  using (id = public.my_crew()) with check (id = public.my_crew());

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or (crew_id is not null and crew_id = public.my_crew()));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and crew_id is not distinct from public.my_crew());
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid() and crew_id is null);

do $$
declare t text;
begin
  -- the old catch-all policies
  foreach t in array array['missions','shop_items','purchases','daily_completions','money_entries','places','gifts','savings_snapshots'] loop
    execute format('drop policy if exists %1$s_crew on public.%1$s', t);
  end loop;
  -- everyone in the crew reads
  foreach t in array array['missions','shop_items','purchases','daily_completions','money_entries','places','gifts','savings_snapshots'] loop
    execute format('drop policy if exists %1$s_read on public.%1$s', t);
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using (crew_id = public.my_crew())', t);
  end loop;
  -- you write only your own rows
  foreach t in array array['money_entries','places','savings_snapshots'] loop
    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated
      with check (crew_id = public.my_crew() and user_id = auth.uid())', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated
      using (crew_id = public.my_crew() and user_id = auth.uid()) with check (crew_id = public.my_crew() and user_id = auth.uid())', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated
      using (crew_id = public.my_crew() and user_id = auth.uid())', t);
  end loop;
end $$;

-- a savings account belongs to the couple (owner null) or to one of you
drop policy if exists savings_snapshots_insert on public.savings_snapshots;
create policy savings_snapshots_insert on public.savings_snapshots for insert to authenticated
  with check (crew_id = public.my_crew() and user_id = auth.uid()
    and (owner is null or exists (select 1 from public.profiles p where p.id = owner and p.crew_id = public.my_crew())));
drop policy if exists savings_snapshots_update on public.savings_snapshots;
create policy savings_snapshots_update on public.savings_snapshots for update to authenticated
  using (crew_id = public.my_crew() and user_id = auth.uid())
  with check (crew_id = public.my_crew() and user_id = auth.uid()
    and (owner is null or exists (select 1 from public.profiles p where p.id = owner and p.crew_id = public.my_crew())));

drop policy if exists missions_insert on public.missions;
create policy missions_insert on public.missions for insert to authenticated
  with check (crew_id = public.my_crew() and created_by = auth.uid());
drop policy if exists missions_update on public.missions;
create policy missions_update on public.missions for update to authenticated
  using (crew_id = public.my_crew()) with check (crew_id = public.my_crew());
-- only the author deletes, and never a completed mission (its rewards are already earned)
drop policy if exists missions_delete on public.missions;
create policy missions_delete on public.missions for delete to authenticated
  using (crew_id = public.my_crew() and created_by = auth.uid() and status <> 'completed');

drop policy if exists shop_items_insert on public.shop_items;
create policy shop_items_insert on public.shop_items for insert to authenticated
  with check (crew_id = public.my_crew() and owner = auth.uid());
drop policy if exists shop_items_delete on public.shop_items;
create policy shop_items_delete on public.shop_items for delete to authenticated
  using (crew_id = public.my_crew() and owner = auth.uid());
-- purchases, daily_completions and gifts: read-only here; buy_item, complete_daily, set_gift & co. write them.

drop policy if exists mission_secrets_read on public.mission_secrets;
create policy mission_secrets_read on public.mission_secrets for select to authenticated
  using (crew_id = public.my_crew() and created_by = auth.uid());
drop policy if exists gift_secrets_read on public.gift_secrets;
create policy gift_secrets_read on public.gift_secrets for select to authenticated
  using (crew_id = public.my_crew() and giver = auth.uid());

drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────────────────── server rules ─────────────────────────
-- The app is never trusted with anything that pays out or reveals a secret.

-- True for the server itself (service role, SQL editor) and inside the functions below.
create or replace function public.vv_trusted() returns boolean
language sql stable as $$
  select auth.uid() is null or coalesce(current_setting('vv.trusted', true), '') = 'on'
$$;

create or replace function public.mission_xp(d int) returns int language sql immutable as
  $$ select (array[50, 100, 175, 275, 400])[least(5, greatest(1, d))] $$;
create or replace function public.mission_cash(d int) returns int language sql immutable as
  $$ select (array[100, 250, 500, 1000, 2000])[least(5, greatest(1, d))] $$;

create or replace function public.distance_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8
language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

-- New mission: the server fills in the author, the rewards (from difficulty) and a fresh state,
-- and seals the content of a secret mission away from the player it is for.
create or replace function public.missions_guard_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if public.vv_trusted() then return new; end if;
  new.created_by := me;
  if new.assignee is not null and (new.assignee = me
     or not exists (select 1 from profiles where id = new.assignee and crew_id = new.crew_id)) then
    raise exception 'Missions go to your partner' using errcode = '42501';
  end if;
  new.status := 'offered';
  new.accepted_at := null; new.submitted_at := null; new.completed_at := null; new.unlocked_at := null;
  new.submitted_by := null; new.proof_path := null; new.proof_note := '';
  new.xp_reward := public.mission_xp(new.difficulty);
  new.cash_reward := public.mission_cash(new.difficulty);
  new.created_at := now(); new.updated_at := now();
  new.objectives := (select coalesce(jsonb_agg(o || '{"done": false}'::jsonb order by n), '[]'::jsonb)
                     from jsonb_array_elements(coalesce(new.objectives, '[]'::jsonb)) with ordinality as x(o, n));
  if new.is_secret then
    insert into mission_secrets (mission_id, crew_id, created_by, title, briefing, objectives, place_name, reward_text)
    values (new.id, new.crew_id, me, new.title, new.briefing, new.objectives, new.place_name, new.reward_text);
    new.title := 'Classified'; new.briefing := ''; new.objectives := '[]'::jsonb;
    new.place_name := ''; new.reward_text := '';
  end if;
  return new;
end $$;

-- Mission changes: only the moves the game allows, by the right player, with server timestamps.
create or replace function public.missions_guard_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  creator boolean := old.created_by = me;
  participant boolean;
  approver uuid;
  locked boolean := old.is_secret and old.unlocked_at is null and old.created_by <> me;
  want_path text := new.proof_path;
  want_note text := new.proof_note;
  s mission_secrets;
begin
  if public.vv_trusted() then return new; end if;
  if (new.id, new.crew_id, new.created_by, new.assignee, new.category, new.title, new.briefing, new.difficulty,
      new.xp_reward, new.cash_reward, new.reward_text, new.lat, new.lng, new.place_name, new.radius_m, new.deadline,
      new.is_secret, new.unlock_at, new.unlocked_at, new.requires_proof, new.created_at)
     is distinct from
     (old.id, old.crew_id, old.created_by, old.assignee, old.category, old.title, old.briefing, old.difficulty,
      old.xp_reward, old.cash_reward, old.reward_text, old.lat, old.lng, old.place_name, old.radius_m, old.deadline,
      old.is_secret, old.unlock_at, old.unlocked_at, old.requires_proof, old.created_at) then
    raise exception 'A mission can''t be changed after it is sent' using errcode = '42501';
  end if;
  participant := old.assignee = me or (old.assignee is null and exists (select 1 from profiles where id = me and crew_id = old.crew_id));
  approver := case when old.assignee is not null then old.created_by
                   else coalesce((select id from profiles where crew_id = old.crew_id and id is distinct from old.submitted_by limit 1), old.created_by) end;

  -- ticking objectives: the players doing it, while it is active and revealed; wording stays as written
  if new.objectives is distinct from old.objectives then
    if not (participant and old.status = 'active' and new.status = old.status and not locked)
       or (select jsonb_agg(o - 'done' order by n) from jsonb_array_elements(new.objectives) with ordinality as x(o, n))
          is distinct from
          (select jsonb_agg(o - 'done' order by n) from jsonb_array_elements(old.objectives) with ordinality as x(o, n)) then
      raise exception 'Objectives can only be ticked off by the player doing the mission' using errcode = '42501';
    end if;
  end if;

  -- bookkeeping is the server's
  new.accepted_at := old.accepted_at; new.submitted_at := old.submitted_at; new.submitted_by := old.submitted_by;
  new.completed_at := old.completed_at; new.proof_path := old.proof_path; new.proof_note := old.proof_note;

  if new.status is distinct from old.status then
    if old.status = 'offered' and new.status in ('active', 'declined') and participant and not creator then
      if new.status = 'active' then
        new.accepted_at := now();
        -- a secret with no place and no reveal time opens the moment it is accepted
        if old.is_secret and old.lat is null and old.unlock_at is null then
          select * into s from mission_secrets where mission_id = old.id;
          new.unlocked_at := now();
          if s.mission_id is not null then
            new.title := s.title; new.briefing := s.briefing; new.objectives := s.objectives;
            new.place_name := s.place_name; new.reward_text := s.reward_text;
          end if;
        end if;
      end if;
    elsif old.status in ('offered', 'active') and new.status = 'cancelled' and creator then
      null;
    elsif old.status in ('offered', 'active') and new.status = 'failed' and old.deadline is not null and old.deadline < now() then
      null;
    elsif old.status = 'active' and new.status = 'review' and participant and old.requires_proof and not locked
          and want_path is not null then
      new.submitted_by := me; new.submitted_at := now(); new.proof_path := want_path; new.proof_note := coalesce(want_note, '');
    elsif old.status = 'active' and new.status = 'completed' and participant and not old.requires_proof and not locked then
      new.submitted_by := me; new.submitted_at := now(); new.completed_at := now();
      new.proof_path := want_path; new.proof_note := coalesce(want_note, '');
    elsif old.status = 'review' and new.status = 'completed' and me = approver then
      new.completed_at := now();
    elsif old.status = 'review' and new.status = 'active' and me = approver then
      new.submitted_by := null; new.submitted_at := null; new.proof_note := coalesce(want_note, '');
    else
      raise exception 'That move is not available any more' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists missions_guard_insert on public.missions;
create trigger missions_guard_insert before insert on public.missions
  for each row execute function public.missions_guard_insert();
drop trigger if exists missions_guard_update on public.missions;
create trigger missions_guard_update before update on public.missions
  for each row execute function public.missions_guard_update();

-- When you share your location, the server stamps the time it arrived (a phone can't backdate it).
create or replace function public.profiles_stamp_location() returns trigger
language plpgsql set search_path = public as $$
begin
  if public.vv_trusted() then return new; end if;
  if (new.lat, new.lng) is distinct from (old.lat, old.lng) then
    new.location_at := case when new.lat is null then null else now() end;
  else
    new.location_at := old.location_at;
  end if;
  return new;
end $$;
drop trigger if exists profiles_stamp_location on public.profiles;
create trigger profiles_stamp_location before update on public.profiles
  for each row execute function public.profiles_stamp_location();

-- Could the player have got from the last position they shared (within 3 hours) to here?
-- Faster than a plane (300 m/s) is not believed; 2 km of slack covers GPS jitter.
create or replace function public.plausible_move(uid uuid, to_lat float8, to_lng float8) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select public.distance_m(p.lat, p.lng, to_lat, to_lng) <= 2000 + 300 * greatest(extract(epoch from now() - p.location_at), 0)
    from public.profiles p
    where p.id = uid and p.lat is not null and p.location_at > now() - interval '3 hours'
  ), true)
$$;
revoke execute on function public.plausible_move(uuid, float8, float8) from public, anon, authenticated;

-- Reveal a secret mission: when its time has come, when it had no condition, or when the player is at the marker.
create or replace function public.reveal_mission(mission uuid, at_lat float8 default null, at_lng float8 default null)
returns void language plpgsql security definer set search_path = public as $$
declare m missions; s mission_secrets; me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  select * into m from missions where id = mission and crew_id = my_crew() for update;
  if m.id is null then raise exception 'Mission not found'; end if;
  if not m.is_secret or m.unlocked_at is not null then return; end if;
  if not (m.assignee = me or m.assignee is null) then raise exception 'This secret is not for you' using errcode = '42501'; end if;
  if m.status not in ('active', 'review', 'completed') then raise exception 'Accept the mission first'; end if;
  if not ((m.unlock_at is not null and m.unlock_at <= now())
          or (m.lat is null and m.unlock_at is null)
          or (m.lat is not null and at_lat is not null and at_lng is not null
              and public.distance_m(m.lat, m.lng, at_lat, at_lng) <= m.radius_m + 50)) then
    raise exception 'Still classified' using errcode = '42501';
  end if;
  -- a phone can claim any position; at least it has to fit the last one it shared
  if at_lat is not null and not public.plausible_move(me, at_lat, at_lng) then
    raise exception 'Your location jumped too far, too fast. Try again in a minute.' using errcode = '42501';
  end if;
  select * into s from mission_secrets where mission_id = m.id;
  perform set_config('vv.trusted', 'on', true);
  update missions set unlocked_at = now(),
    title = coalesce(s.title, title), briefing = coalesce(s.briefing, briefing), objectives = coalesce(s.objectives, objectives),
    place_name = coalesce(s.place_name, place_name), reward_text = coalesce(s.reward_text, reward_text)
  where id = m.id;
  perform set_config('vv.trusted', '', true);
end $$;

-- What a player has achieved, computed from the shared history (mirrors src/game/stats.ts).
create or replace function public.player_progress(uid uuid, tz text default 'America/New_York') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c uuid; zone text; r jsonb; total_xp bigint; lvl int := 1; streak int := 0; d date; days date[];
begin
  select crew_id into c from profiles where id = uid;
  zone := coalesce((select name from pg_timezone_names where name = tz limit 1), 'America/New_York');
  with mine as (
    select * from missions where crew_id = c and status = 'completed' and (assignee = uid or assignee is null)
  )
  select jsonb_build_object(
    'completed', count(*),
    'errand', count(*) filter (where category = 'errand'), 'romance', count(*) filter (where category = 'romance'),
    'date', count(*) filter (where category = 'date'), 'adventure', count(*) filter (where category = 'adventure'),
    'challenge', count(*) filter (where category = 'challenge'),
    'coop', count(*) filter (where assignee is null), 'secrets', count(*) filter (where is_secret),
    'mission_xp', coalesce(sum(xp_reward), 0),
    'days', coalesce(array_agg(distinct (completed_at at time zone zone)::date) filter (where completed_at is not null), '{}'))
  into r from mine;
  total_xp := (r->>'mission_xp')::bigint
      + 15 * (select count(*) from missions where crew_id = c and status = 'completed' and created_by = uid and assignee is not null)
      + coalesce((select sum(d.xp) from daily_completions d where d.user_id = uid and d.crew_id = c), 0);
  while 50 * lvl * (lvl + 1) <= total_xp loop lvl := lvl + 1; end loop;
  -- a daily counts on the day it was really done (its server timestamp), so claiming three at once is one day
  select array(select jsonb_array_elements_text(r->'days')::date
               union select (created_at at time zone zone)::date from daily_completions where user_id = uid and crew_id = c)
    into days;
  d := (now() at time zone zone)::date;
  if not d = any(days) then d := d - 1; end if;
  while d = any(days) loop streak := streak + 1; d := d - 1; end loop;
  return r - 'days' - 'mission_xp' || jsonb_build_object(
    'xp', total_xp, 'level', lvl, 'streak', streak,
    'proofs', (select count(*) from missions where crew_id = c and status = 'completed' and submitted_by = uid and proof_path is not null),
    'sent', (select count(*) from missions where crew_id = c and created_by = uid and accepted_at is not null),
    'dailies', (select count(*) from daily_completions where crew_id = c and user_id = uid),
    'money_days', (select count(distinct (created_at at time zone zone)::date) from money_entries where crew_id = c and user_id = uid),
    'purchases', (select count(*) from purchases where crew_id = c and buyer = uid));
end $$;

-- The 19 achievements (mirrors src/game/achievements.ts).
create or replace function public.achievement_reached(uid uuid, achievement text, tz text default 'America/New_York') returns boolean
language plpgsql stable security definer set search_path = public as $$
declare p jsonb := public.player_progress(uid, tz);
  n int := case achievement
    when 'first' then (p->>'completed')::int >= 1   when 'ten' then (p->>'completed')::int >= 10
    when 'fifty' then (p->>'completed')::int >= 50  when 'romance' then (p->>'romance')::int >= 5
    when 'date' then (p->>'date')::int >= 5         when 'adventure' then (p->>'adventure')::int >= 5
    when 'challenge' then (p->>'challenge')::int >= 5 when 'errand' then (p->>'errand')::int >= 10
    when 'heist' then (p->>'coop')::int >= 3        when 'secret' then (p->>'secrets')::int >= 1
    when 'proof' then (p->>'proofs')::int >= 10     when 'sent' then (p->>'sent')::int >= 10
    when 'daily' then (p->>'dailies')::int >= 15    when 'streak3' then (p->>'streak')::int >= 3
    when 'streak7' then (p->>'streak')::int >= 7    when 'money' then (p->>'money_days')::int >= 20
    when 'spender' then (p->>'purchases')::int >= 1 when 'level5' then (p->>'level')::int >= 5
    when 'level10' then (p->>'level')::int >= 10    else false end::int;
begin
  return n = 1;
end $$;

-- Gifts --------------------------------------------------------------------------------------
create or replace function public.set_gift(recipient uuid, achievement text, gift_text text, surprise boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid := public.my_crew(); g gifts; gid uuid; clean text := trim(gift_text);
begin
  if me is null or c is null then raise exception 'Not signed in'; end if;
  if set_gift.recipient = me or not exists (select 1 from profiles where id = set_gift.recipient and crew_id = c) then
    raise exception 'Gifts are for your partner' using errcode = '42501';
  end if;
  if set_gift.achievement not in ('first','ten','fifty','romance','date','adventure','challenge','errand','heist','secret',
                         'proof','sent','daily','streak3','streak7','money','spender','level5','level10') then
    raise exception 'Unknown achievement';
  end if;
  if clean = '' or length(clean) > 120 then raise exception 'Describe the gift in up to 120 characters'; end if;
  select * into g from gifts where crew_id = c and gifts.recipient = set_gift.recipient and gifts.achievement_id = set_gift.achievement for update;
  if g.id is not null then
    if g.unlocked_at is not null then raise exception 'This gift is already unlocked. It can''t be changed now.'; end if;
    update gifts set giver = me, text = case when set_gift.surprise then '' else clean end, surprise = set_gift.surprise where id = g.id;
    gid := g.id;
  else
    insert into gifts (crew_id, giver, recipient, achievement_id, text, surprise)
    values (c, me, set_gift.recipient, set_gift.achievement, case when set_gift.surprise then '' else clean end, set_gift.surprise)
    returning id into gid;
  end if;
  if set_gift.surprise then
    insert into gift_secrets (gift_id, crew_id, giver, text) values (gid, c, me, clean)
    on conflict (gift_id) do update set text = excluded.text, giver = excluded.giver;
  else
    delete from gift_secrets where gift_id = gid;
  end if;
  return gid;
end $$;

create or replace function public.delete_gift(gift uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g gifts;
begin
  select * into g from gifts where id = gift and crew_id = public.my_crew() for update;
  if g.id is null then raise exception 'Gift not found'; end if;
  if g.giver <> auth.uid() then raise exception 'Only the giver can remove a gift' using errcode = '42501'; end if;
  if g.unlocked_at is not null then raise exception 'This gift is already unlocked. It can''t be removed now.'; end if;
  delete from gifts where id = g.id;
end $$;

-- The recipient opens a gift once the server agrees the achievement is reached. Returns the gift text.
create or replace function public.unlock_gift(gift uuid, tz text default 'America/New_York') returns text
language plpgsql security definer set search_path = public as $$
declare g gifts; secret text;
begin
  select * into g from gifts where id = gift and crew_id = public.my_crew() for update;
  if g.id is null then raise exception 'Gift not found'; end if;
  if g.recipient <> auth.uid() then raise exception 'This gift is not for you' using errcode = '42501'; end if;
  if g.unlocked_at is not null then return g.text; end if;
  if not public.achievement_reached(g.recipient, g.achievement_id, tz) then
    raise exception 'Unlock the achievement first' using errcode = '42501';
  end if;
  select text into secret from gift_secrets where gift_id = g.id;
  update gifts set unlocked_at = now(), text = coalesce(secret, text) where id = g.id returning text into secret;
  return secret;
end $$;

create or replace function public.redeem_gift(gift uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g gifts;
begin
  select * into g from gifts where id = gift and crew_id = public.my_crew() for update;
  if g.id is null then raise exception 'Gift not found'; end if;
  if g.recipient <> auth.uid() then raise exception 'This gift is not for you' using errcode = '42501'; end if;
  if g.unlocked_at is null then raise exception 'Unlock the achievement first'; end if;
  if g.redeemed_at is not null then return; end if;
  update gifts set redeemed_at = now() where id = g.id;
end $$;

-- Reward Shop -----------------------------------------------------------------------------------
-- Mission cash: what your completed missions and daily challenges paid, minus what you spent.
create or replace function public.cash_balance(uid uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(cash_reward) from missions m join profiles p on p.id = uid and p.crew_id = m.crew_id
                   where m.status = 'completed' and (m.assignee = uid or m.assignee is null)), 0)
       + coalesce((select sum(cash) from daily_completions d join profiles p on p.id = uid and p.crew_id = d.crew_id
                   where d.user_id = uid), 0)
       - coalesce((select sum(price) from purchases b join profiles p on p.id = uid and p.crew_id = b.crew_id
                   where b.buyer = uid), 0)
       - coalesce((select sum(price) from room_items r join profiles p on p.id = uid and p.crew_id = r.crew_id
                   where r.bought_by = uid), 0)
$$;

create or replace function public.buy_item(item uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); i shop_items; pid uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  perform pg_advisory_xact_lock(hashtext('buy:' || me::text));  -- two taps can't both spend the same cash
  select * into i from shop_items where id = item and crew_id = public.my_crew();
  if i.id is null then raise exception 'That reward is no longer in the shop'; end if;
  if i.owner = me then raise exception 'You can''t buy your own reward'; end if;
  if public.cash_balance(me) < i.price then raise exception 'Not enough mission cash yet'; end if;
  insert into purchases (crew_id, item_id, buyer, seller, title, price)
  values (i.crew_id, i.id, me, i.owner, i.title, i.price) returning id into pid;
  return pid;
end $$;

-- ───────────────────────── the safehouse ─────────────────────────
-- What can be bought, where it goes, what it costs and what opens it (mirrors src/game/room.ts).
-- need: 'level:N' (either of you), 'ach:ID' (either of you), 'savings:N' (your total now). Price 0 = starter piece.
create or replace function public.room_catalog() returns table (item_key text, slot text, price int, need text)
language sql immutable as $$
  values
    ('mattress', 'bed', 0, null::text), ('bed_queen', 'bed', 1200, null), ('bed_canopy', 'bed', 4000, 'level:5'),
    ('crate_side', 'nightstand', 120, null), ('nightstand_wood', 'nightstand', 350, null), ('nightstand_neon', 'nightstand', 900, 'level:3'),
    ('poster_movie', 'wall', 350, null), ('map_nyc', 'wall', 800, 'ach:adventure'), ('vision_board', 'wall', 1500, 'us:dream'),
    ('neon_heart', 'wall', 1800, 'ach:romance'),
    ('blinds', 'curtains', 200, null), ('curtains_velvet', 'curtains', 500, null), ('clothes_rack', 'closet', 400, null),
    ('wardrobe', 'closet', 1100, null), ('fish_bowl', 'pet', 150, null), ('cat_bed', 'pet', 1500, 'level:4'),
    ('kitchenette', 'kitchen', 0, null), ('kitchen_marble', 'kitchen', 2600, 'level:4'), ('fridge_mini', 'fridge', 0, null),
    ('fridge_retro', 'fridge', 1100, null), ('fridge_steel', 'fridge', 1800, null), ('kettle', 'coffee', 120, null),
    ('coffee_machine', 'coffee', 450, null), ('espresso_bar', 'coffee', 1300, 'level:3'), ('table_bistro', 'dining', 700, null),
    ('island_bar', 'dining', 2800, 'level:6'), ('herb_pots', 'greenery', 120, null), ('tree_fig', 'greenery', 900, null),
    ('neon_open', 'neon', 450, null), ('neon_vv', 'neon', 1200, 'ach:ten'), ('aquarium', 'aquarium', 2200, 'savings:10000'),
    ('tv_box', 'tv', 0, null), ('tv_crt', 'tv', 500, null), ('tv_big', 'tv', 3500, 'ach:heist'),
    ('couch_thrift', 'sofa', 600, null), ('sofa_velvet', 'sofa', 2500, 'ach:romance'), ('sofa_corner', 'sofa', 3800, 'level:7'),
    ('rug_neon', 'rug', 400, null), ('rug_persian', 'rug', 1500, 'ach:date'), ('table_crate', 'table', 150, null),
    ('table_glass', 'table', 650, null), ('table_chess', 'table', 800, 'us:agreed'), ('bulb', 'light', 0, null), ('lamp_lava', 'light', 300, null),
    ('lamp_arc', 'light', 900, null), ('plant_cactus', 'plant', 150, null), ('plant_monstera', 'plant', 250, null),
    ('plant_palm', 'plant', 650, 'level:3'), ('bookshelf', 'shelf', 700, null), ('shelf_vinyl', 'shelf', 1300, 'level:5'),
    ('album_shelf', 'shelf', 1100, 'us:scrapbook'),
    ('ping_pong', 'games', 1800, null), ('pool_table', 'games', 4500, 'level:6'), ('pinball', 'arcade', 3500, 'level:7'),
    ('arcade', 'arcade', 5000, 'level:10'), ('record_player', 'music', 900, 'ach:streak3'), ('jukebox', 'music', 3000, 'level:8'),
    ('bar_cart', 'bar', 800, null), ('home_bar', 'bar', 2400, 'level:5'), ('piggy', 'safe', 200, 'savings:5000'),
    ('safe_gold', 'safe', 1000, 'savings:25000')
$$;

-- The couple's savings now: the newest balance of each account (as src/game/savings.ts).
create or replace function public.crew_savings_total(c uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(balance), 0) from (
    select distinct on (coalesce(owner::text, 'joint')) balance from savings_snapshots
    where crew_id = c order by coalesce(owner::text, 'joint'), day desc, created_at desc) x
$$;

create or replace function public.room_item_open(c uuid, need text, tz text default 'America/New_York') returns boolean
language plpgsql stable security definer set search_path = public as $$
declare kind text := split_part(coalesce(need, ''), ':', 1); arg text := split_part(coalesce(need, ''), ':', 2);
begin
  if need is null then return true; end if;
  if kind = 'level' then
    return exists (select 1 from profiles p where p.crew_id = c and (public.player_progress(p.id, tz)->>'level')::int >= arg::int);
  elsif kind = 'ach' then
    return exists (select 1 from profiles p where p.crew_id = c and public.achievement_reached(p.id, arg, tz));
  elsif kind = 'savings' then
    return public.crew_savings_total(c) >= arg::numeric;
  elsif kind = 'us' then
    return public.crew_achievement_reached(c, arg);
  end if;
  return false;
end $$;

-- Buy something for the safehouse with your own mission cash. It goes straight into its spot.
create or replace function public.buy_room_item(item text, tz text default 'America/New_York') returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid := public.my_crew(); cat record;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if c is null then raise exception 'Join a crew first' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('buy:' || me::text));  -- same lock as the shop: cash is spent once
  select * into cat from public.room_catalog() k where k.item_key = item;
  if cat.item_key is null then raise exception 'That isn''t in the safehouse catalog'; end if;
  if cat.price = 0 then raise exception 'That one is already in the room'; end if;
  if exists (select 1 from room_items where crew_id = c and item_key = item) then raise exception 'You already have that'; end if;
  if not public.room_item_open(c, cat.need, tz) then raise exception 'That one is still locked' using errcode = '42501'; end if;
  if public.cash_balance(me) < cat.price then raise exception 'Not enough mission cash yet'; end if;
  update room_items r set placed = false from public.room_catalog() k
    where r.crew_id = c and k.item_key = r.item_key and k.slot = cat.slot;
  insert into room_items (crew_id, item_key, bought_by, price) values (c, item, me, cat.price);
end $$;

-- Put a bought thing in its spot (taking whatever stood there away), or put it away.
create or replace function public.place_room_item(item text, place boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := public.my_crew(); s text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from room_items where crew_id = c and item_key = item) then
    raise exception 'That isn''t in your safehouse yet' using errcode = '42501';
  end if;
  if place then
    select slot into s from public.room_catalog() where item_key = item;
    update room_items r set placed = false from public.room_catalog() k
      where r.crew_id = c and k.item_key = r.item_key and k.slot = s and r.item_key <> item;
  end if;
  update room_items set placed = place where crew_id = c and item_key = item;
end $$;
revoke execute on function public.room_item_open(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.crew_savings_total(uuid) from public, anon, authenticated;

create or replace function public.redeem_purchase(purchase uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b purchases;
begin
  select * into b from purchases where id = purchase and crew_id = public.my_crew() for update;
  if b.id is null then raise exception 'Voucher not found'; end if;
  if b.buyer <> auth.uid() then raise exception 'Only its owner can cash in a voucher' using errcode = '42501'; end if;
  if b.status = 'redeemed' then return; end if;
  update purchases set status = 'redeemed', redeemed_at = now() where id = b.id;
end $$;

-- Daily challenges -------------------------------------------------------------------------------
-- Same picker as src/game/daily.ts: FNV-1a over the user id and day, three distinct challenges.
create or replace function public.vv_hash(s text) returns bigint language plpgsql immutable as $$
declare h bigint := 2166136261; i int;
begin
  for i in 1..length(s) loop
    h := h # ascii(substr(s, i, 1));
    h := (h * 16777619) % 4294967296;
  end loop;
  return h;
end $$;

create or replace function public.daily_challenge_xp(uid uuid, d date, challenge text) returns int
language plpgsql immutable as $$
declare
  keys text[] := array['voice-note','selfie','water','compliment','walk','note','cook','phone-free','song','memory','chore',
                       'stretch','plan','thanks','hug','new-thing','photo-walk','gif','bed','question','dance'];
  xps int[] := array[40,35,30,45,40,50,40,50,30,30,50,35,40,35,30,55,35,30,30,40,45];
  picked int[] := '{}'; seed bigint; i int;
begin
  seed := public.vv_hash(uid::text || '|' || to_char(d, 'YYYY-MM-DD'));
  while coalesce(array_length(picked, 1), 0) < 3 loop
    seed := public.vv_hash(seed::text);
    i := (seed % 21)::int + 1;
    if not i = any(picked) then picked := picked || i; end if;
  end loop;
  for i in 1..3 loop
    if keys[picked[i]] = challenge then return xps[picked[i]]; end if;
  end loop;
  return null;  -- not one of today's three
end $$;

create or replace function public.complete_daily(day date, challenge text) returns void
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); c uuid := public.my_crew(); x int;
begin
  if me is null or c is null then raise exception 'Not signed in'; end if;
  -- your local "today" is within a day of the server's, wherever you are
  if complete_daily.day not between (now() at time zone 'UTC')::date - 1 and (now() at time zone 'UTC')::date + 1 then
    raise exception 'Daily challenges count on their own day';
  end if;
  x := public.daily_challenge_xp(me, complete_daily.day, complete_daily.challenge);
  if x is null then raise exception 'That is not one of today''s challenges'; end if;
  insert into daily_completions (crew_id, user_id, day, challenge_key, xp, cash)
  values (c, me, complete_daily.day, complete_daily.challenge, x, 50)
  on conflict (user_id, day, challenge_key) do nothing;
end $$;

-- Tick one objective on the row as it is now (the mission rules still apply: this runs as the player).
create or replace function public.tick_objective(mission uuid, objective text, done boolean) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update missions m set objectives = (
    select coalesce(jsonb_agg(case when o->>'id' = tick_objective.objective then jsonb_set(o, '{done}', to_jsonb(tick_objective.done)) else o end
                              order by n), '[]'::jsonb)
    from jsonb_array_elements(m.objectives) with ordinality t(o, n))
  where m.id = tick_objective.mission;
  if not found then raise exception 'Mission not found'; end if;
end $$;

-- Crews: the invite code is the server's.
create or replace function public.crews_guard_update() returns trigger
language plpgsql as $$
begin
  if not public.vv_trusted() and (new.id, new.invite_code, new.created_at) is distinct from (old.id, old.invite_code, old.created_at) then
    raise exception 'That can''t be changed' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists crews_guard_update on public.crews;
create trigger crews_guard_update before update on public.crews
  for each row execute function public.crews_guard_update();

-- ───────────────────────── arcade ─────────────────────────
-- A duel is offered to the partner, who accepts or declines. Sea Battle then waits for both fleets.
-- Pool and Skyline moves are worked out on the phone (physics, timing) and checked here for turn and order;
-- Sea Battle ships stay on the server and every shot is resolved here.

create or replace function public.game_row(match uuid) returns public.game_matches
language plpgsql security definer set search_path = public as $$
declare m game_matches;
begin
  select * into m from game_matches where id = match and crew_id = public.my_crew() for update;
  if m.id is null then raise exception 'That game isn''t here' using errcode = '42501'; end if;
  if auth.uid() is distinct from m.created_by and auth.uid() is distinct from m.opponent then
    raise exception 'That isn''t your game' using errcode = '42501';
  end if;
  return m;
end $$;

create or replace function public.game_invite(kind text, start jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid := public.my_crew(); opp uuid; id uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if c is null then raise exception 'Join a crew first' using errcode = '42501'; end if;
  if kind not in ('sea', 'pool', 'skyline') then raise exception 'There''s no such game'; end if;
  if start is null or jsonb_typeof(start) <> 'object' or octet_length(start::text) > 20000 then raise exception 'That game can''t start like that'; end if;
  select p.id into opp from profiles p where p.crew_id = c and p.id <> me limit 1;
  if opp is null then raise exception 'Your partner hasn''t joined yet'; end if;
  perform pg_advisory_xact_lock(hashtext('game:' || c::text || kind));
  if exists (select 1 from game_matches where crew_id = c and game = kind and mode = 'duel' and status in ('invited', 'setup', 'active')) then
    raise exception 'You already have a game of that going';
  end if;
  insert into game_matches (crew_id, game, mode, created_by, opponent, status, state)
    values (c, kind, 'duel', me, opp, 'invited',
            case when kind = 'sea' then '{"ready": [], "shots": {}, "sunk": {}}'::jsonb else start end)
    returning game_matches.id into id;
  return id;
end $$;

create or replace function public.game_answer(match uuid, accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m game_matches := public.game_row(match);
begin
  if m.status <> 'invited' or auth.uid() is distinct from m.opponent then raise exception 'There''s nothing to answer'; end if;
  if accept then
    update game_matches set status = case when m.game = 'sea' then 'setup' else 'active' end,
      turn = m.created_by, updated_at = now() where id = m.id;
    -- a fleet the challenger already placed counts
    if m.game = 'sea' then perform public.sea_start(m.id); end if;
  else
    update game_matches set status = 'declined', turn = null, updated_at = now() where id = m.id;
  end if;
end $$;

-- Cancel an invite, or give up a game (the other player wins).
create or replace function public.game_leave(match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m game_matches := public.game_row(match); me uuid := auth.uid();
begin
  if m.status = 'invited' then
    update game_matches set status = 'declined', turn = null, updated_at = now() where id = m.id;
  elsif m.status in ('setup', 'active') then
    update game_matches set status = 'done', turn = null, winner = case when me = m.created_by then m.opponent else m.created_by end,
      last_move = jsonb_build_object('resign', me), seq = seq + 1, updated_at = now() where id = m.id;
  else
    raise exception 'That game is over';
  end if;
end $$;

-- A pool shot or a Skyline block: the phone sends the move, the new table and whose turn is next.
create or replace function public.game_move(match uuid, at_seq int, move jsonb, new_state jsonb, next_turn uuid, won uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare m game_matches := public.game_row(match);
begin
  if m.game not in ('pool', 'skyline') then raise exception 'That game moves another way'; end if;
  if m.status <> 'active' then raise exception 'That game isn''t on'; end if;
  if m.turn is distinct from auth.uid() then raise exception 'It''s not your turn' using errcode = '42501'; end if;
  if m.seq <> at_seq then raise exception 'The game moved on. Have a look first.' using errcode = '40001'; end if;
  if new_state is null or jsonb_typeof(new_state) <> 'object' or octet_length(new_state::text) > 20000
     or octet_length(coalesce(move, 'null'::jsonb)::text) > 4000 then raise exception 'That move doesn''t fit'; end if;
  if next_turn is distinct from m.created_by and next_turn is distinct from m.opponent then raise exception 'Next turn must be one of you'; end if;
  if won is not null and won is distinct from m.created_by and won is distinct from m.opponent then raise exception 'The winner must be one of you'; end if;
  update game_matches set state = new_state, last_move = move, seq = seq + 1,
    turn = case when won is null then next_turn end, winner = won,
    status = case when won is null then 'active' else 'done' end, updated_at = now()
    where id = m.id;
end $$;

-- A solo run (Skyline practice) kept for your record.
create or replace function public.game_solo(kind text, score int) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid := public.my_crew(); id uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if c is null then raise exception 'Join a crew first' using errcode = '42501'; end if;
  if kind <> 'skyline' then raise exception 'That game has no solo mode'; end if;
  if score is null or score < 0 or score > 5000 then raise exception 'That score isn''t possible'; end if;
  insert into game_matches (crew_id, game, mode, created_by, status, score, winner)
    values (c, kind, 'solo', me, 'done', score, me) returning game_matches.id into id;
  return id;
end $$;

-- The cells of a legal fleet (5, 4, 3, 3 and 2 long, on the board, not overlapping), or null.
create or replace function public.sea_cells(ships jsonb) returns int[]
language plpgsql immutable set search_path = public as $$
declare s jsonb; r int; c int; len int; d text; out int[] := '{}'; i int;
begin
  if ships is null or jsonb_typeof(ships) <> 'array' or jsonb_array_length(ships) <> 5 then return null; end if;
  if exists (select 1 from jsonb_array_elements(ships) x where jsonb_typeof(x) <> 'object'
             or jsonb_typeof(x->'r') <> 'number' or jsonb_typeof(x->'c') <> 'number' or jsonb_typeof(x->'len') <> 'number') then return null; end if;
  if (select array_agg((x->>'len')::numeric order by (x->>'len')::numeric desc) from jsonb_array_elements(ships) x) <> array[5, 4, 3, 3, 2]::numeric[] then
    return null;
  end if;
  for s in select * from jsonb_array_elements(ships) loop
    if (s->>'r')::numeric <> trunc((s->>'r')::numeric) or (s->>'c')::numeric <> trunc((s->>'c')::numeric) then return null; end if;
    r := (s->>'r')::numeric; c := (s->>'c')::numeric; len := (s->>'len')::numeric; d := s->>'dir';
    if d is null or d not in ('h', 'v') or r < 0 or c < 0 or r > 9 or c > 9 then return null; end if;
    if (d = 'h' and c + len > 10) or (d = 'v' and r + len > 10) then return null; end if;
    for i in 0 .. len - 1 loop
      out := out || case when d = 'h' then r * 10 + c + i else (r + i) * 10 + c end;
    end loop;
  end loop;
  if (select count(distinct x) from unnest(out) x) <> 17 then return null; end if;
  return out;
end $$;

-- Both fleets in the water and the invite accepted: the challenger fires first.
create or replace function public.sea_start(match uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update game_matches set status = 'active', turn = created_by, updated_at = now()
    where id = match and status = 'setup' and jsonb_array_length(state->'ready') = 2;
end $$;

create or replace function public.sea_place(match uuid, ships jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare m game_matches := public.game_row(match); me uuid := auth.uid();
begin
  if m.game <> 'sea' then raise exception 'There are no ships in that game'; end if;
  if m.status not in ('invited', 'setup') then raise exception 'The fleets are already out'; end if;
  if m.status = 'invited' and me <> m.created_by then raise exception 'Accept the game first'; end if;
  if (m.state->'ready') ? me::text then raise exception 'Your fleet is already in the water'; end if;
  if public.sea_cells(ships) is null then raise exception 'That fleet doesn''t fit: five ships, on the board, not overlapping'; end if;
  insert into game_secrets (match_id, player, ships)
    select m.id, me, jsonb_agg(jsonb_build_object('r', (x->>'r')::int, 'c', (x->>'c')::int, 'len', (x->>'len')::int, 'dir', x->>'dir'))
    from jsonb_array_elements(ships) x;
  update game_matches set state = jsonb_set(state, '{ready}', (state->'ready') || to_jsonb(me::text)), updated_at = now() where id = m.id;
  perform public.sea_start(m.id);
end $$;

-- Fire at a cell of the other fleet. Returns what happened: {by, c, hit, sunk (cells or null)}.
create or replace function public.sea_fire(match uuid, cell int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m game_matches := public.game_row(match); me uuid := auth.uid(); opp uuid; fleet jsonb; s jsonb;
  before int[]; after int[]; cells int[]; hit boolean := false; sunk int[]; all_cells int[]; won boolean; mv jsonb; i int;
begin
  if m.game <> 'sea' then raise exception 'There are no ships in that game'; end if;
  if m.status <> 'active' then raise exception 'That game isn''t on'; end if;
  if m.turn is distinct from me then raise exception 'It''s not your turn' using errcode = '42501'; end if;
  if cell is null or cell < 0 or cell > 99 then raise exception 'That''s off the map'; end if;
  opp := case when me = m.created_by then m.opponent else m.created_by end;
  select array_agg((x->>'c')::int) into before from jsonb_array_elements(coalesce(m.state->'shots'->me::text, '[]'::jsonb)) x;
  before := coalesce(before, '{}');
  if cell = any(before) then raise exception 'You already fired there'; end if;
  after := before || cell;
  select ships into fleet from game_secrets where match_id = m.id and player = opp;
  all_cells := public.sea_cells(fleet);
  for s in select * from jsonb_array_elements(fleet) loop
    cells := '{}';
    for i in 0 .. (s->>'len')::int - 1 loop
      cells := cells || case when s->>'dir' = 'h' then (s->>'r')::int * 10 + (s->>'c')::int + i else ((s->>'r')::int + i) * 10 + (s->>'c')::int end;
    end loop;
    if cell = any(cells) then
      hit := true;
      if cells <@ after then sunk := cells; end if;
    end if;
  end loop;
  won := all_cells <@ after;
  mv := jsonb_build_object('by', me, 'c', cell, 'hit', hit, 'sunk', to_jsonb(sunk));
  update game_matches set
    state = jsonb_set(
      jsonb_set(state, array['shots', me::text],
        coalesce(state->'shots'->me::text, '[]'::jsonb) || jsonb_build_object('c', cell, 'hit', hit, 'sunk', sunk is not null)),
      array['sunk', me::text],
      coalesce(state->'sunk'->me::text, '[]'::jsonb) || case when sunk is null then '[]'::jsonb else jsonb_build_array(to_jsonb(sunk)) end),
    last_move = mv, seq = seq + 1,
    turn = case when won then null else opp end,
    winner = case when won then me end,
    status = case when won then 'done' else 'active' end,
    updated_at = now()
    where id = m.id;
  return mv;
end $$;

-- Functions are callable by signed-in players only (Postgres lets everyone call them by default).
do $$
declare f text;
begin
  foreach f in array array['public.my_crew()', 'public.create_crew(text, date)', 'public.join_crew(text)',
    'public.reveal_mission(uuid, float8, float8)', 'public.set_gift(uuid, text, text, boolean)', 'public.delete_gift(uuid)',
    'public.unlock_gift(uuid, text)', 'public.redeem_gift(uuid)', 'public.buy_item(uuid)', 'public.redeem_purchase(uuid)',
    'public.complete_daily(date, text)', 'public.player_progress(uuid, text)', 'public.achievement_reached(uuid, text, text)',
    'public.cash_balance(uuid)', 'public.tick_objective(uuid, text, boolean)', 'public.new_invite_code()',
    'public.buy_room_item(text, text)', 'public.place_room_item(text, boolean)',
    'public.game_invite(text, jsonb)', 'public.game_answer(uuid, boolean)', 'public.game_leave(uuid)',
    'public.game_move(uuid, int, jsonb, jsonb, uuid, uuid)', 'public.game_solo(text, int)',
    'public.sea_place(uuid, jsonb)', 'public.sea_fire(uuid, int)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- internal helpers: not callable from the app at all
revoke execute on function public.player_progress(uuid, text) from authenticated;
revoke execute on function public.achievement_reached(uuid, text, text) from authenticated;
revoke execute on function public.cash_balance(uuid) from authenticated;
revoke execute on function public.new_invite_code() from authenticated;
revoke execute on function public.game_row(uuid) from public, anon, authenticated;
revoke execute on function public.sea_start(uuid) from public, anon, authenticated;
revoke execute on function public.sea_cells(jsonb) from public, anon, authenticated;

-- ───────────────────────── storage (photos) ─────────────────────────
-- Files live at photos/<crew id>/<user id>/<file>.jpg and only your crew can see them.

insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;
-- photos only: images up to 10 MB (the app sends compressed JPEGs well under that)
update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
  where id = 'photos';

drop policy if exists photos_crew_read on storage.objects;
create policy photos_crew_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_crew()::text);
drop policy if exists photos_crew_write on storage.objects;
create policy photos_crew_write on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_crew()::text
              and (storage.foldername(name))[2] = auth.uid()::text);
drop policy if exists photos_crew_delete on storage.objects;
create policy photos_crew_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and owner = auth.uid());

-- ───────────────────────── realtime ─────────────────────────

do $$
declare t text;
begin
  foreach t in array array['crews','profiles','missions','shop_items','purchases','daily_completions','money_entries','places','gifts','savings_snapshots','room_items','game_matches','events'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ───────────────────────── privacy & security (phase 1) ─────────────────────────
-- Everything here only adds: new columns have defaults, new tables start empty.

-- Deletes reach only the couple they belong to. Supabase sends DELETE events to every listener
-- without checking row rules, so phones no longer listen for them. Instead each delete leaves a
-- short-lived note here, and notes are read under the usual "only our couple" rule.
create table if not exists public.deleted_rows (
  id bigserial primary key,
  crew_id uuid not null, -- no foreign key: a couple being deleted still leaves notes for a moment
  tbl text not null,
  row_id text not null,
  at timestamptz not null default now()
);
create index if not exists deleted_rows_at_idx on public.deleted_rows(at);
alter table public.deleted_rows enable row level security;
drop policy if exists deleted_rows_read on public.deleted_rows;
create policy deleted_rows_read on public.deleted_rows for select to authenticated using (crew_id = public.my_crew());
revoke insert, update, delete, truncate on public.deleted_rows from authenticated, anon;
revoke all on public.deleted_rows from anon;
grant select on public.deleted_rows to authenticated;

create or replace function public.note_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.crew_id is not null then
    insert into public.deleted_rows (crew_id, tbl, row_id) values (old.crew_id, tg_table_name, to_jsonb(old) ->> 'id');
  end if;
  delete from public.deleted_rows where at < now() - interval '1 day';
  return old;
end $$;
revoke execute on function public.note_delete() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['missions','shop_items','purchases','daily_completions','money_entries','profiles','places','gifts','savings_snapshots','room_items','game_matches','events'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_note_delete', t);
    execute format('create trigger %I after delete on public.%I for each row execute function public.note_delete()', t || '_note_delete', t);
  end loop;
end $$;

-- How precisely each person shares where they are:
--   city    (default) nothing from GPS leaves the phone; partner sees only the city picked by hand
--   approx  rounded to a ~2 km grid (the phone rounds; the server rounds again for old app versions)
--   precise the exact last point, only when chosen
-- Only the last point is kept, never a history.
alter table public.profiles add column if not exists location_level text not null default 'city';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_location_level') then
    alter table public.profiles add constraint profiles_location_level check (location_level in ('city', 'approx', 'precise'));
  end if;
end $$;
alter table public.profiles add column if not exists city text not null default '';
alter table public.profiles add column if not exists city_lat double precision;
alter table public.profiles add column if not exists city_lng double precision;
alter table public.profiles add column if not exists time_zone text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_city_len') then
    alter table public.profiles add constraint profiles_city_len check (length(city) <= 80);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_time_zone_format') then
    alter table public.profiles add constraint profiles_time_zone_format check (time_zone is null or (length(time_zone) <= 64 and time_zone ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+)*$'));
  end if;
end $$;

create or replace function public.profiles_location_guard() returns trigger
language plpgsql as $$
begin
  -- an older app version only knows the on/off switch
  if tg_op = 'UPDATE' and new.share_location is distinct from old.share_location
     and new.location_level is not distinct from old.location_level then
    new.location_level := case when new.share_location then 'precise' else 'city' end;
  end if;
  new.share_location := new.location_level <> 'city';
  if new.location_level = 'city' then
    new.lat := null; new.lng := null; new.location_at := null;
  elsif new.location_level = 'approx' and new.lat is not null and new.lng is not null then
    new.lat := (round((new.lat / 0.02)::numeric) * 0.02)::float8;
    new.lng := (round((new.lng / 0.02)::numeric) * 0.02)::float8;
  end if;
  if new.city_lat is not null then new.city_lat := round(new.city_lat::numeric, 2)::float8; end if;
  if new.city_lng is not null then new.city_lng := round(new.city_lng::numeric, 2)::float8; end if;
  return new;
end $$;
drop trigger if exists profiles_location_guard on public.profiles;
create trigger profiles_location_guard before insert or update on public.profiles
  for each row execute function public.profiles_location_guard();
-- Nobody is moved to a more precise level by an update. Whoever shared their spot before is switched
-- off here, and the app asks everyone once: off, approximate or precise (location_chosen).
alter table public.profiles add column if not exists location_chosen boolean not null default false;
update public.profiles set share_location = false where share_location and location_level = 'city' and not location_chosen;

-- The couple's way of life: long distance, together, or both. Either partner can change it.
alter table public.crews add column if not exists mode text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'crews_mode') then
    alter table public.crews add constraint crews_mode check (mode is null or mode in ('long_distance', 'together', 'hybrid'));
  end if;
end $$;

-- Reminders sent, so a cron that fires twice never sends twice. Server only.
create table if not exists public.reminder_log (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, day)
);
alter table public.reminder_log enable row level security;
revoke all on public.reminder_log from authenticated, anon;

-- Delete my account: see "Leaving" at the end (what the partner keeps is asked when you delete).

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'deleted_rows') then
    alter publication supabase_realtime add table public.deleted_rows;
  end if;
end $$;
-- and no DELETE events at all: they skip row rules, and the notes above replace them (old app versions included)
alter publication supabase_realtime set (publish = 'insert, update');

-- ───────────────────────── finance 2.0 ─────────────────────────
-- Budgets, bills and expected income, own categories, several savings goals. Everything here only adds:
-- existing money and savings rows stay exactly as they were.

-- Whose money an entry is: your own, or the couple's shared money. Old entries stay "personal".
alter table public.money_entries add column if not exists scope text not null default 'personal';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'money_entries_scope') then
    alter table public.money_entries add constraint money_entries_scope check (scope in ('personal', 'shared'));
  end if;
end $$;

-- A personal entry can be kept to yourself: "only me". Your partner's app never receives it (the row
-- rule below, not just the screen). Old entries stay visible, as they were. Shared money is never hidden.
alter table public.money_entries add column if not exists private boolean not null default false;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'money_entries_private') then
    alter table public.money_entries add constraint money_entries_private check (not private or scope = 'personal');
  end if;
end $$;
drop policy if exists money_entries_read on public.money_entries;
create policy money_entries_read on public.money_entries for select to authenticated
  using (crew_id = public.my_crew() and (not private or user_id = auth.uid()));
-- Hiding an entry your partner already has: a note makes their app look again, and it is gone.
create or replace function public.money_hidden_note() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.private and not old.private then
    insert into public.deleted_rows (crew_id, tbl, row_id) values (new.crew_id, 'money_entries', new.id::text);
  end if;
  return null;
end $$;
revoke execute on function public.money_hidden_note() from public, anon, authenticated;
drop trigger if exists money_hidden_note on public.money_entries;
create trigger money_hidden_note after update of private on public.money_entries
  for each row execute function public.money_hidden_note();

-- Own categories of the couple. Never deleted, only archived, so old entries keep their name.
create table if not exists public.money_categories (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('made', 'spent')),
  label text not null check (length(btrim(label)) between 1 and 30),
  icon text not null default 'tag' check (length(icon) <= 20),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists money_categories_label_idx on public.money_categories(crew_id, kind, lower(btrim(label))) where not archived;

-- A monthly limit. owner null = shared money, else one person's own; category null = everything.
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  owner uuid references public.profiles(id) on delete cascade,
  category text check (category is null or length(category) between 1 and 64),
  amount numeric(12,2) not null check (amount > 0 and amount < 1000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists budgets_one_idx on public.budgets(crew_id, coalesce(owner::text, 'shared'), coalesce(category, '*'));

-- Bills and expected income that repeat. Due dates: first_due + n steps (a month step keeps the day,
-- or the month's last day: Jan 31, Feb 28, Mar 31). paid_through = the last due date settled.
create table if not exists public.recurring (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  owner uuid references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('made', 'spent')),
  name text not null check (length(btrim(name)) between 1 and 60),
  amount numeric(12,2) not null check (amount > 0 and amount < 1000000000),
  category text not null default 'other' check (length(category) between 1 and 64),
  cadence text not null check (cadence in ('weekly', 'monthly', 'yearly')),
  first_due date not null,
  end_day date check (end_day is null or end_day >= first_due),
  paid_through date,
  remind boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recurring_crew_idx on public.recurring(crew_id);

-- An entry made by settling a bill or an income remembers which due date it settled (once each).
alter table public.money_entries add column if not exists recurring_id uuid references public.recurring(id) on delete set null;
alter table public.money_entries add column if not exists due_day date;
create unique index if not exists money_entries_due_idx on public.money_entries(recurring_id, due_day) where recurring_id is not null;

-- Savings goals. tracks: set_aside = its own "put aside" log (goal_moves); total = all the couple's savings;
-- account = one savings account (the joint one for a shared goal, the owner's for a personal one).
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  owner uuid references public.profiles(id) on delete cascade,
  title text not null default '' check (length(title) <= 60),
  target numeric(12,2) not null check (target > 0 and target < 10000000000),
  target_day date,
  tracks text not null default 'set_aside' check (tracks in ('set_aside', 'total', 'account')),
  note text not null default '' check (length(note) <= 200),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists savings_goals_crew_idx on public.savings_goals(crew_id);

create table if not exists public.goal_moves (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  amount numeric(12,2) not null check (amount <> 0 and abs(amount) < 1000000000),
  note text not null default '' check (length(note) <= 60),
  created_at timestamptz not null default now()
);
create index if not exists goal_moves_goal_idx on public.goal_moves(goal_id);

alter table public.money_categories enable row level security;
alter table public.budgets enable row level security;
alter table public.recurring enable row level security;
alter table public.savings_goals enable row level security;
alter table public.goal_moves enable row level security;
grant select, insert, update, delete on public.money_categories, public.budgets, public.recurring, public.savings_goals, public.goal_moves to authenticated;
grant all on public.money_categories, public.budgets, public.recurring, public.savings_goals, public.goal_moves to service_role;
-- paid_through moves only through settle_recurring, so two phones never settle one due date twice
revoke insert, update on public.recurring from authenticated;
grant insert (crew_id, user_id, owner, kind, name, amount, category, cadence, first_due, end_day, remind) on public.recurring to authenticated;
grant update (owner, kind, name, amount, category, cadence, first_due, end_day, remind, updated_at) on public.recurring to authenticated;

do $$
declare t text;
begin
  -- both of you read everything of the couple
  foreach t in array array['money_categories','budgets','recurring','savings_goals','goal_moves'] loop
    execute format('drop policy if exists %1$s_read on public.%1$s', t);
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using (crew_id = public.my_crew())', t);
  end loop;
  -- shared ones (owner null) either of you writes; personal ones only their owner
  foreach t in array array['budgets','recurring','savings_goals'] loop
    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated
      with check (crew_id = public.my_crew() and user_id = auth.uid() and (owner is null or owner = auth.uid()))', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated
      using (crew_id = public.my_crew() and (owner is null or owner = auth.uid()))
      with check (crew_id = public.my_crew() and (owner is null or owner = auth.uid()))', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated
      using (crew_id = public.my_crew() and (owner is null or owner = auth.uid()))', t);
  end loop;
end $$;

drop policy if exists money_categories_insert on public.money_categories;
create policy money_categories_insert on public.money_categories for insert to authenticated
  with check (crew_id = public.my_crew() and user_id = auth.uid());
drop policy if exists money_categories_update on public.money_categories;
create policy money_categories_update on public.money_categories for update to authenticated
  using (crew_id = public.my_crew()) with check (crew_id = public.my_crew());

-- putting money aside: your own moves, into a shared goal or your own one
drop policy if exists goal_moves_insert on public.goal_moves;
create policy goal_moves_insert on public.goal_moves for insert to authenticated
  with check (crew_id = public.my_crew() and user_id = auth.uid() and exists (
    select 1 from public.savings_goals g where g.id = goal_id and g.crew_id = public.my_crew() and (g.owner is null or g.owner = auth.uid())));
drop policy if exists goal_moves_update on public.goal_moves;
create policy goal_moves_update on public.goal_moves for update to authenticated
  using (crew_id = public.my_crew() and user_id = auth.uid())
  with check (crew_id = public.my_crew() and user_id = auth.uid() and exists (
    select 1 from public.savings_goals g where g.id = goal_id and g.crew_id = public.my_crew() and (g.owner is null or g.owner = auth.uid())));
drop policy if exists goal_moves_delete on public.goal_moves;
create policy goal_moves_delete on public.goal_moves for delete to authenticated
  using (crew_id = public.my_crew() and user_id = auth.uid());

-- an entry can point only at a bill of its own couple
create or replace function public.money_recurring_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.recurring_id is not null and not exists (select 1 from public.recurring r where r.id = new.recurring_id and r.crew_id = new.crew_id) then
    raise exception 'Bill not found' using errcode = '42501';
  end if;
  if new.recurring_id is null then new.due_day := null; end if;
  return new;
end $$;
revoke execute on function public.money_recurring_guard() from public, anon, authenticated;
drop trigger if exists money_recurring_guard on public.money_entries;
create trigger money_recurring_guard before insert or update on public.money_entries
  for each row execute function public.money_recurring_guard();

-- Moving a bill's next date or how often it repeats restarts the schedule from that date;
-- due dates already paid stay settled.
create or replace function public.recurring_reschedule() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.first_due is distinct from old.first_due or new.cadence is distinct from old.cadence then
    new.paid_through := greatest(new.first_due - 1, (select max(due_day) from public.money_entries where recurring_id = new.id));
  end if;
  return new;
end $$;
revoke execute on function public.recurring_reschedule() from public, anon, authenticated;
drop trigger if exists recurring_reschedule on public.recurring;
create trigger recurring_reschedule before update on public.recurring
  for each row execute function public.recurring_reschedule();

-- The n-th due date of a bill (n = 0 is the first). Months and years count from the first due date, never
-- from the previous one, so Jan 31 gives Feb 28 and then Mar 31 again.
create or replace function public.recurring_due(first date, cadence text, n int) returns date
language sql immutable as $$
  select case cadence
    when 'weekly' then first + 7 * n
    when 'monthly' then (first + make_interval(months => n))::date
    when 'yearly' then (first + make_interval(years => n))::date
  end
$$;

-- The next due date not settled yet (null after the last one).
create or replace function public.recurring_next(r public.recurring) returns date
language plpgsql immutable as $$
declare n int := 0; d date;
begin
  loop
    d := public.recurring_due(r.first_due, r.cadence, n);
    exit when r.paid_through is null or d > r.paid_through;
    n := n + 1;
    if n > 10000 then return null; end if;
  end loop;
  if r.end_day is not null and d > r.end_day then return null; end if;
  return d;
end $$;

-- Settle the next due date of a bill or an income: with an amount it logs what really happened
-- (it may differ from the estimate), without one it skips this time. Only the next due date can be
-- settled, so a late one is never jumped over, and two phones never settle it twice.
create or replace function public.settle_recurring(rid uuid, due date, amount numeric default null, paid_on date default null, note text default '')
returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.recurring; nxt date; eid uuid;
begin
  select * into r from public.recurring where id = rid for update;
  if not found or r.crew_id is distinct from public.my_crew() or (r.owner is not null and r.owner <> auth.uid()) then
    raise exception 'Bill not found' using errcode = '42501';
  end if;
  nxt := public.recurring_next(r);
  if nxt is null or due is distinct from nxt then
    raise exception 'This one is already settled, or an earlier date comes first' using errcode = 'P0001';
  end if;
  if amount is not null then
    if amount <= 0 or amount >= 1000000000 then raise exception 'That amount doesn''t fit' using errcode = 'P0001'; end if;
    insert into public.money_entries (crew_id, user_id, day, kind, amount, category, note, scope, recurring_id, due_day)
      values (r.crew_id, auth.uid(), coalesce(paid_on, due), r.kind, round(amount, 2), r.category,
              left(coalesce(nullif(btrim(note), ''), r.name), 60),
              case when r.owner is null then 'shared' else 'personal' end, r.id, due)
      returning id into eid;
  end if;
  update public.recurring set paid_through = due, updated_at = now() where id = r.id;
  return eid;
end $$;
revoke execute on function public.settle_recurring(uuid, date, numeric, date, text) from public, anon;
grant execute on function public.settle_recurring(uuid, date, numeric, date, text) to authenticated;

-- The one savings goal of the first version becomes the first goal of the list, once per couple.
alter table public.crews add column if not exists goals_moved boolean not null default false;
insert into public.savings_goals (crew_id, user_id, owner, title, target, tracks)
  select c.id, (select p.id from public.profiles p where p.crew_id = c.id order by p.created_at limit 1), null,
         left(coalesce(c.savings_goal_label, ''), 60), c.savings_goal, 'total'
  from public.crews c
  where c.savings_goal is not null and c.savings_goal > 0 and not c.goals_moved
    and exists (select 1 from public.profiles p where p.crew_id = c.id);
update public.crews set goals_moved = true where not goals_moved;

do $$
declare t text;
begin
  foreach t in array array['money_categories','budgets','recurring','savings_goals','goal_moves'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
    execute format('drop trigger if exists %I on public.%I', t || '_note_delete', t);
    execute format('create trigger %I after delete on public.%I for each row execute function public.note_delete()', t || '_note_delete', t);
  end loop;
end $$;

-- ───────────────────────── shared life planner ─────────────────────────
-- To-dos, chores that come back, and shopping lists of the couple. Appointments and important dates stay
-- calendar events: nothing here copies them. A to-do can become a mission and stays one row that points at it.

create table if not exists public.task_lists (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 40),
  kind text not null default 'grocery' check (kind in ('grocery', 'shopping', 'other')),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists task_lists_crew_idx on public.task_lists(crew_id);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  -- null: a to-do; otherwise an item of that list
  list_id uuid references public.task_lists(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  note text not null default '' check (char_length(note) <= 300),
  -- who takes care of it; null: either of you
  assignee uuid references public.profiles(id) on delete set null,
  due_day date,
  at_time text check (at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly', 'monthly')),
  -- the date repeats count from (months clamp to the month's end and come back: Jan 31, Feb 28, Mar 31)
  repeat_anchor date,
  remind boolean not null default false,
  done_at timestamptz,
  done_by uuid references public.profiles(id) on delete set null,
  last_done_on date,
  last_done_by uuid references public.profiles(id) on delete set null,
  mission_id uuid unique references public.missions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_time_needs_day check (at_time is null or due_day is not null),
  constraint tasks_repeat_needs_day check (repeat = 'none' or due_day is not null),
  constraint tasks_repeat_not_done check (repeat = 'none' or done_at is null),
  constraint tasks_list_item_plain check (list_id is null or (due_day is null and repeat = 'none' and mission_id is null and not remind))
);
create index if not exists tasks_crew_idx on public.tasks(crew_id);
create index if not exists tasks_list_idx on public.tasks(list_id);

alter table public.task_lists enable row level security;
alter table public.tasks enable row level security;
grant select, insert, update, delete on public.task_lists, public.tasks to authenticated;
grant all on public.task_lists, public.tasks to service_role;
-- who ticked something off, and the date repeats count from, are written by the server
revoke insert, update on public.tasks from authenticated;
grant insert (crew_id, created_by, list_id, title, note, assignee, due_day, at_time, repeat, remind, mission_id) on public.tasks to authenticated;
grant update (list_id, title, note, assignee, due_day, at_time, repeat, remind, done_at, mission_id, updated_at) on public.tasks to authenticated;

-- both of you read and plan everything of the couple; a new row carries its author
do $$
declare t text;
begin
  foreach t in array array['task_lists','tasks'] loop
    execute format('drop policy if exists %1$s_read on public.%1$s', t);
    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using (crew_id = public.my_crew())', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check (crew_id = public.my_crew() and created_by = auth.uid())', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using (crew_id = public.my_crew()) with check (crew_id = public.my_crew())', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated using (crew_id = public.my_crew())', t);
  end loop;
end $$;

-- A to-do points only at its own couple's people, list and mission; the server notes who ticked it off.
create or replace function public.tasks_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.list_id is not null and not exists (select 1 from public.task_lists l where l.id = new.list_id and l.crew_id = new.crew_id) then
    raise exception 'List not found' using errcode = '42501';
  end if;
  if new.mission_id is not null and (tg_op = 'INSERT' or new.mission_id is distinct from old.mission_id)
     and not exists (select 1 from public.missions m where m.id = new.mission_id and m.crew_id = new.crew_id) then
    raise exception 'Mission not found' using errcode = '42501';
  end if;
  if new.assignee is not null and (tg_op = 'INSERT' or new.assignee is distinct from old.assignee)
     and not exists (select 1 from public.profiles p where p.id = new.assignee and p.crew_id = new.crew_id) then
    raise exception 'Only the two of you can take this on' using errcode = '42501';
  end if;
  -- repeats count from the date you set; ticking a chore off (complete_task) moves the date, not the anchor
  if new.repeat = 'none' then
    new.repeat_anchor := null;
  elsif tg_op = 'INSERT' or old.repeat_anchor is null or (coalesce(current_setting('vv.completing', true), '') <> 'on'
        and (new.due_day is distinct from old.due_day or new.repeat is distinct from old.repeat)) then
    new.repeat_anchor := new.due_day;
  else
    new.repeat_anchor := old.repeat_anchor;
  end if;
  if tg_op = 'INSERT' then
    new.done_at := null; new.done_by := null; new.last_done_on := null; new.last_done_by := null;
  elsif new.done_at is not null and old.done_at is null then
    new.done_at := now(); new.done_by := auth.uid();
  elsif new.done_at is null then
    new.done_by := null;
  else
    new.done_at := old.done_at; new.done_by := old.done_by;
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;
revoke execute on function public.tasks_guard() from public, anon, authenticated;
drop trigger if exists tasks_guard on public.tasks;
create trigger tasks_guard before insert or update on public.tasks
  for each row execute function public.tasks_guard();

drop trigger if exists task_lists_touch on public.task_lists;
create trigger task_lists_touch before update on public.task_lists
  for each row execute function public.touch_updated_at();

-- The n-th date of a repeating to-do (n = 0 is the anchor).
create or replace function public.task_due(anchor date, rep text, n int) returns date
language sql immutable as $$
  select case rep
    when 'daily' then anchor + n
    when 'weekly' then anchor + 7 * n
    when 'monthly' then (anchor + make_interval(months => n))::date
  end
$$;

-- Tick off a chore that comes back: it moves to its next date after the later of its date and today.
-- `expect` is the date the phone showed, so two phones never move it twice.
create or replace function public.complete_task(tid uuid, expect date, on_day date)
returns date
language plpgsql security definer set search_path = public as $$
declare t public.tasks; after date; n int; d date;
begin
  select * into t from public.tasks where id = tid for update;
  if not found or t.crew_id is distinct from public.my_crew() then
    raise exception 'To-do not found' using errcode = '42501';
  end if;
  if t.repeat = 'none' or t.due_day is distinct from expect then
    raise exception 'Already ticked off on the other phone' using errcode = 'P0001';
  end if;
  if on_day is null or on_day < current_date - 2 or on_day > current_date + 2 then
    raise exception 'Check the date on your phone' using errcode = 'P0001';
  end if;
  after := greatest(t.due_day, on_day);
  n := case t.repeat
    when 'daily' then greatest(0, after - t.repeat_anchor)
    when 'weekly' then greatest(0, (after - t.repeat_anchor) / 7)
    else greatest(0, ((extract(year from after) - extract(year from t.repeat_anchor)) * 12
                     + extract(month from after) - extract(month from t.repeat_anchor))::int - 1)
  end;
  loop
    d := public.task_due(t.repeat_anchor, t.repeat, n);
    exit when d > after;
    n := n + 1;
  end loop;
  perform set_config('vv.completing', 'on', true);
  update public.tasks set due_day = d, last_done_on = on_day, last_done_by = auth.uid() where id = t.id;
  perform set_config('vv.completing', '', true);
  return d;
end $$;
revoke execute on function public.complete_task(uuid, date, date) from public, anon;
grant execute on function public.complete_task(uuid, date, date) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['task_lists','tasks'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
    execute format('drop trigger if exists %I on public.%I', t || '_note_delete', t);
    execute format('create trigger %I after delete on public.%I for each row execute function public.note_delete()', t || '_note_delete', t);
  end loop;
end $$;

-- ───────────────────────── future together ─────────────────────────
-- The couple's bigger goals: a date, milestones (planner to-dos that point at the goal, with who takes care
-- of each), notes, and the money part, which is one of their shared savings goals rather than a copy of it.
create table if not exists public.future_goals (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  note text not null default '' check (char_length(note) <= 500),
  icon text not null default 'star' check (icon ~ '^[a-z-]{1,20}$'),
  target_day date,
  savings_goal_id uuid unique references public.savings_goals(id) on delete set null,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists future_goals_crew_idx on public.future_goals(crew_id);

alter table public.tasks add column if not exists goal_id uuid references public.future_goals(id) on delete set null;
create index if not exists tasks_goal_idx on public.tasks(goal_id);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_list_item_no_goal') then
    alter table public.tasks add constraint tasks_list_item_no_goal check (list_id is null or goal_id is null);
  end if;
end $$;
grant insert (goal_id) on public.tasks to authenticated;
grant update (goal_id) on public.tasks to authenticated;

alter table public.future_goals enable row level security;
grant select, insert, update, delete on public.future_goals to authenticated;
grant all on public.future_goals to service_role;
drop policy if exists future_goals_read on public.future_goals;
drop policy if exists future_goals_insert on public.future_goals;
drop policy if exists future_goals_update on public.future_goals;
drop policy if exists future_goals_delete on public.future_goals;
create policy future_goals_read on public.future_goals for select to authenticated using (crew_id = public.my_crew());
create policy future_goals_insert on public.future_goals for insert to authenticated with check (crew_id = public.my_crew() and created_by = auth.uid());
create policy future_goals_update on public.future_goals for update to authenticated using (crew_id = public.my_crew()) with check (crew_id = public.my_crew());
create policy future_goals_delete on public.future_goals for delete to authenticated using (crew_id = public.my_crew());

-- The money part is a shared savings goal of the same couple; a milestone points only at its own couple's goal.
create or replace function public.future_goals_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.savings_goal_id is not null and (tg_op = 'INSERT' or new.savings_goal_id is distinct from old.savings_goal_id)
     and not exists (select 1 from public.savings_goals g where g.id = new.savings_goal_id and g.crew_id = new.crew_id and g.owner is null) then
    raise exception 'Pick one of your shared savings goals' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;
revoke execute on function public.future_goals_guard() from public, anon, authenticated;
drop trigger if exists future_goals_guard on public.future_goals;
create trigger future_goals_guard before insert or update on public.future_goals
  for each row execute function public.future_goals_guard();

create or replace function public.tasks_goal_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.goal_id is not null and (tg_op = 'INSERT' or new.goal_id is distinct from old.goal_id)
     and not exists (select 1 from public.future_goals g where g.id = new.goal_id and g.crew_id = new.crew_id) then
    raise exception 'Goal not found' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.tasks_goal_guard() from public, anon, authenticated;
drop trigger if exists tasks_goal_guard on public.tasks;
create trigger tasks_goal_guard before insert or update on public.tasks
  for each row execute function public.tasks_goal_guard();

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'future_goals') then
    alter publication supabase_realtime add table public.future_goals;
  end if;
end $$;
drop trigger if exists future_goals_note_delete on public.future_goals;
create trigger future_goals_note_delete after delete on public.future_goals for each row execute function public.note_delete();

-- ───────────────────────── decision center ─────────────────────────
-- Deciding something together: the options (with what they cost), then each partner's private answer (how much
-- they like each option, what matters, what worries them, what they could live with, the most they'd spend).
-- Answers stay private until both are in; then both see everything and make the call. No scoring, no AI.
create table if not exists public.decisions (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  note text not null default '' check (char_length(note) <= 1000),
  due_day date,
  -- who has sent a private answer (kept by the server): both in = answers revealed
  answered uuid[] not null default '{}',
  final_option_id uuid,
  final_note text not null default '' check (char_length(final_note) <= 500),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists decisions_crew_idx on public.decisions(crew_id);

create table if not exists public.decision_options (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  decision_id uuid not null references public.decisions(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  note text not null default '' check (char_length(note) <= 500),
  cost numeric(12, 2) check (cost is null or (cost >= 0 and cost < 10000000000)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists decision_options_decision_idx on public.decision_options(decision_id);
create index if not exists decision_options_crew_idx on public.decision_options(crew_id);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'decisions_final_option_fk') then
    alter table public.decisions add constraint decisions_final_option_fk
      foreign key (final_option_id) references public.decision_options(id) on delete set null;
  end if;
end $$;

create table if not exists public.decision_answers (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  decision_id uuid not null references public.decisions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- option id -> 1 (not for me) .. 5 (love it)
  scores jsonb not null default '{}' check (jsonb_typeof(scores) = 'object'),
  priorities text not null default '' check (char_length(priorities) <= 500),
  concerns text not null default '' check (char_length(concerns) <= 500),
  compromise text not null default '' check (char_length(compromise) <= 500),
  max_cost numeric(12, 2) check (max_cost is null or (max_cost >= 0 and max_cost < 10000000000)),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (decision_id, user_id)
);
create index if not exists decision_answers_crew_idx on public.decision_answers(crew_id);

-- both partners have sent their answer
create or replace function public.decision_revealed(did uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select cardinality(d.answered) >= 2 from public.decisions d where d.id = did and d.crew_id = public.my_crew()), false)
$$;
revoke execute on function public.decision_revealed(uuid) from public, anon;
grant execute on function public.decision_revealed(uuid) to authenticated;

revoke insert, update on public.decisions, public.decision_options, public.decision_answers from authenticated;
grant insert (crew_id, created_by, title, note, due_day) on public.decisions to authenticated;
grant update (title, note, due_day, final_option_id, final_note, decided_at, updated_at) on public.decisions to authenticated;
grant select, delete on public.decisions to authenticated;
grant insert (crew_id, decision_id, created_by, title, note, cost) on public.decision_options to authenticated;
grant update (title, note, cost, updated_at) on public.decision_options to authenticated;
grant select, delete on public.decision_options to authenticated;
grant insert (crew_id, decision_id, user_id, scores, priorities, concerns, compromise, max_cost, submitted_at) on public.decision_answers to authenticated;
grant update (scores, priorities, concerns, compromise, max_cost, submitted_at, updated_at) on public.decision_answers to authenticated;
grant select, delete on public.decision_answers to authenticated;
grant all on public.decisions, public.decision_options, public.decision_answers to service_role;

alter table public.decisions enable row level security;
alter table public.decision_options enable row level security;
alter table public.decision_answers enable row level security;
drop policy if exists decisions_read on public.decisions;
drop policy if exists decisions_insert on public.decisions;
drop policy if exists decisions_update on public.decisions;
drop policy if exists decisions_delete on public.decisions;
create policy decisions_read on public.decisions for select to authenticated using (crew_id = public.my_crew());
create policy decisions_insert on public.decisions for insert to authenticated with check (crew_id = public.my_crew() and created_by = auth.uid());
create policy decisions_update on public.decisions for update to authenticated using (crew_id = public.my_crew()) with check (crew_id = public.my_crew());
create policy decisions_delete on public.decisions for delete to authenticated using (crew_id = public.my_crew());
drop policy if exists decision_options_read on public.decision_options;
drop policy if exists decision_options_insert on public.decision_options;
drop policy if exists decision_options_update on public.decision_options;
drop policy if exists decision_options_delete on public.decision_options;
create policy decision_options_read on public.decision_options for select to authenticated using (crew_id = public.my_crew());
create policy decision_options_insert on public.decision_options for insert to authenticated with check (crew_id = public.my_crew() and created_by = auth.uid());
create policy decision_options_update on public.decision_options for update to authenticated using (crew_id = public.my_crew()) with check (crew_id = public.my_crew());
create policy decision_options_delete on public.decision_options for delete to authenticated using (crew_id = public.my_crew());
-- an answer: your own always; your partner's only once both are in. Changing or taking it back: only yours, only before.
drop policy if exists decision_answers_read on public.decision_answers;
drop policy if exists decision_answers_insert on public.decision_answers;
drop policy if exists decision_answers_update on public.decision_answers;
drop policy if exists decision_answers_delete on public.decision_answers;
create policy decision_answers_read on public.decision_answers for select to authenticated
  using (user_id = auth.uid() or (crew_id = public.my_crew() and public.decision_revealed(decision_id)));
create policy decision_answers_insert on public.decision_answers for insert to authenticated
  with check (crew_id = public.my_crew() and user_id = auth.uid());
create policy decision_answers_update on public.decision_answers for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and crew_id = public.my_crew());
create policy decision_answers_delete on public.decision_answers for delete to authenticated
  using (user_id = auth.uid() and not public.decision_revealed(decision_id));

create or replace function public.decisions_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.final_option_id is not null and (tg_op = 'INSERT' or new.final_option_id is distinct from old.final_option_id)
     and not exists (select 1 from public.decision_options o where o.id = new.final_option_id and o.decision_id = new.id) then
    raise exception 'Option not found' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.answered := '{}'; new.decided_at := null; new.decided_by := null;
  else
    if coalesce(current_setting('vv.answering', true), '') <> 'on' then new.answered := old.answered; end if;
    if new.decided_at is not null and old.decided_at is null then
      new.decided_at := now(); new.decided_by := auth.uid();
    elsif new.decided_at is null then
      new.decided_by := null;
    else
      new.decided_at := old.decided_at; new.decided_by := old.decided_by;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
revoke execute on function public.decisions_guard() from public, anon, authenticated;
drop trigger if exists decisions_guard on public.decisions;
create trigger decisions_guard before insert or update on public.decisions
  for each row execute function public.decisions_guard();

create or replace function public.decision_options_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and not exists (select 1 from public.decisions d where d.id = new.decision_id and d.crew_id = new.crew_id) then
    raise exception 'Decision not found' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;
revoke execute on function public.decision_options_guard() from public, anon, authenticated;
drop trigger if exists decision_options_guard on public.decision_options;
create trigger decision_options_guard before insert or update on public.decision_options
  for each row execute function public.decision_options_guard();

-- An answer belongs to its couple's decision; scores only for that decision's options, 1 to 5 (scores for an
-- option deleted since are dropped); sent means sent now; once both are in, nobody changes theirs.
create or replace function public.decision_answers_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; v jsonb;
begin
  if tg_op = 'INSERT' and not exists (select 1 from public.decisions d where d.id = new.decision_id and d.crew_id = new.crew_id) then
    raise exception 'Decision not found' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.submitted_at is not null
     and (select cardinality(answered) >= 2 from public.decisions where id = old.decision_id) then
    raise exception 'Both answers are in, so they stay as they are' using errcode = '42501';
  end if;
  for k, v in select key, value from jsonb_each(new.scores) loop
    if jsonb_typeof(v) <> 'number' or v::text !~ '^[1-5]$' then
      raise exception 'Rate each option from 1 to 5' using errcode = '23514';
    end if;
  end loop;
  new.scores := coalesce((select jsonb_object_agg(s.key, s.value) from jsonb_each(new.scores) s
    join public.decision_options o on o.id::text = s.key and o.decision_id = new.decision_id), '{}'::jsonb);
  if new.submitted_at is not null and (tg_op = 'INSERT' or old.submitted_at is null) then
    new.submitted_at := now();
  elsif new.submitted_at is not null then
    new.submitted_at := old.submitted_at;
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;
revoke execute on function public.decision_answers_guard() from public, anon, authenticated;
drop trigger if exists decision_answers_guard on public.decision_answers;
create trigger decision_answers_guard before insert or update on public.decision_answers
  for each row execute function public.decision_answers_guard();

-- keeps decisions.answered (who has sent theirs); the update also tells both phones something changed
create or replace function public.decision_answers_note() returns trigger
language plpgsql security definer set search_path = public as $$
declare did uuid := coalesce(new.decision_id, old.decision_id);
begin
  perform set_config('vv.answering', 'on', true);
  update public.decisions d set answered = coalesce((select array_agg(a.user_id order by a.user_id) from public.decision_answers a
    where a.decision_id = did and a.submitted_at is not null), '{}')
    where d.id = did;
  perform set_config('vv.answering', '', true);
  return null;
end $$;
revoke execute on function public.decision_answers_note() from public, anon, authenticated;
drop trigger if exists decision_answers_note on public.decision_answers;
create trigger decision_answers_note after insert or update or delete on public.decision_answers
  for each row execute function public.decision_answers_note();

-- Realtime: decisions and options. Answers are not published at all (private until both are in): sending one
-- changes decisions.answered, which tells both phones to reload, and reading goes through the policy above.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'decisions') then
    alter publication supabase_realtime add table public.decisions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'decision_options') then
    alter publication supabase_realtime add table public.decision_options;
  end if;
end $$;
drop trigger if exists decisions_note_delete on public.decisions;
create trigger decisions_note_delete after delete on public.decisions for each row execute function public.note_delete();
drop trigger if exists decision_options_note_delete on public.decision_options;
create trigger decision_options_note_delete after delete on public.decision_options for each row execute function public.note_delete();

-- ───────────────────────── memories ─────────────────────────
-- The couple's timeline. Completed missions, daily photos, anniversaries, goals and decisions are read from their
-- own rows; only what the couple adds by hand is stored here. Photos stay in the couple's folder of the photo storage.
create or replace function public.vv_crew_photo(c uuid, p text) returns boolean
language sql immutable as $fn$
  select p ~ ('^' || c::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$')
$fn$;

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  note text not null default '' check (char_length(note) <= 1000),
  day date not null,
  end_day date check (end_day is null or end_day >= day),
  kind text not null default 'other' check (kind in ('date', 'trip', 'milestone', 'home', 'fun', 'other')),
  photos text[] not null default '{}' check (cardinality(photos) <= 8),
  place_name text not null default '' check (char_length(place_name) <= 120),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint memories_pin check ((lat is null) = (lng is null))
);
create index if not exists memories_crew_idx on public.memories(crew_id, day desc);

-- the Safehouse frame: one photo of the couple's own folder, or the latest memory when none is picked
alter table public.crews add column if not exists frame_photo text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'crews_frame_photo') then
    alter table public.crews add constraint crews_frame_photo check (frame_photo is null or public.vv_crew_photo(id, frame_photo));
  end if;
end $$;

alter table public.memories enable row level security;
revoke insert, update on public.memories from authenticated;
grant select, delete on public.memories to authenticated;
grant insert (crew_id, created_by, title, note, day, end_day, kind, photos, place_name, lat, lng) on public.memories to authenticated;
grant update (title, note, day, end_day, kind, photos, place_name, lat, lng, updated_at) on public.memories to authenticated;
grant all on public.memories to service_role;
drop policy if exists memories_read on public.memories;
drop policy if exists memories_insert on public.memories;
drop policy if exists memories_update on public.memories;
drop policy if exists memories_delete on public.memories;
create policy memories_read on public.memories for select to authenticated using (crew_id = public.my_crew());
create policy memories_insert on public.memories for insert to authenticated with check (crew_id = public.my_crew() and created_by = auth.uid());
create policy memories_update on public.memories for update to authenticated using (crew_id = public.my_crew()) with check (crew_id = public.my_crew());
create policy memories_delete on public.memories for delete to authenticated using (crew_id = public.my_crew());

-- every photo lives in the couple's own folder; a photo is listed once
create or replace function public.memories_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare p text;
begin
  foreach p in array new.photos loop
    if p is null or not public.vv_crew_photo(new.crew_id, p) then
      raise exception 'That photo isn''t one of yours' using errcode = '42501';
    end if;
  end loop;
  if cardinality(new.photos) <> (select count(distinct x) from unnest(new.photos) x) then
    new.photos := array(select x from unnest(new.photos) with ordinality u(x, i)
                        group by x order by min(i));
  end if;
  new.title := btrim(new.title);
  new.place_name := btrim(new.place_name);
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;
revoke execute on function public.memories_guard() from public, anon, authenticated;
drop trigger if exists memories_guard on public.memories;
create trigger memories_guard before insert or update on public.memories
  for each row execute function public.memories_guard();

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'memories') then
    alter publication supabase_realtime add table public.memories;
  end if;
end $$;
drop trigger if exists memories_note_delete on public.memories;
create trigger memories_note_delete after delete on public.memories for each row execute function public.note_delete();

-- ── Together: couple achievements for shared goals ──────────────────────────────────────────────
-- One set for the two of you (mirrors togetherFor in src/game/achievements.ts). They open safehouse items
-- (room_catalog need 'us:<id>'). Nothing here counts money, income or disagreements, and nothing pays XP or cash.
create or replace function public.crew_achievement_reached(c uuid, achievement text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return case achievement
    when 'dream' then (select count(*) from future_goals where crew_id = c and done_at is not null) >= 1
    when 'agreed' then (select count(*) from decisions where crew_id = c and decided_at is not null) >= 3
    when 'scrapbook' then (select count(*) from memories where crew_id = c) >= 10
    else false end;
end $$;
revoke execute on function public.crew_achievement_reached(uuid, text) from public, anon, authenticated;

-- ── Leaving: delete my account, and choose what my partner keeps ─────────────────────────────────
-- Asked when you delete, not at sign-up. Either way your own things go: profile, your own money
-- entries, balances, goals and budgets, your places, answers, vouchers, gifts and games.
--   keep_for_partner = true : what the two of you share stays with your partner, now in their name:
--     missions you sent them or did together, plans, to-dos and lists, Future goals, decisions and
--     their options, memories, safehouse furniture (at no cost to them), shared money, shared savings
--     goals with their moves, shared bills, budgets and categories. Missions you completed become
--     your partner's memories (the story stays; the points were yours). Photos in what stays stay.
--   keep_for_partner = false: everything you took part in goes for both of you (the first behaviour).
-- The couple stays with your partner either way; the last one out closes it.
drop function if exists public.delete_my_account();
drop function if exists public.my_photo_paths();

-- The photos the phone removes first (it may: they are yours). When your partner keeps what you share,
-- photos still used there stay: mission proofs, memories, the safehouse frame.
create or replace function public.my_photo_paths(keep_for_partner boolean default false) returns setof text
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid := public.my_crew();
  keep boolean := keep_for_partner and c is not null and exists (select 1 from public.profiles p where p.crew_id = c and p.id <> auth.uid());
begin
  return query
    select o.name from storage.objects o
    where o.bucket_id = 'photos' and o.owner = me
      and not (keep and (
        exists (select 1 from public.missions m where m.crew_id = c and m.proof_path = o.name
                and (m.assignee is distinct from me or m.status = 'completed'))
        or exists (select 1 from public.memories x where x.crew_id = c and o.name = any (x.photos))
        or exists (select 1 from public.crews k where k.id = c and k.frame_photo = o.name)));
end $$;

create or replace function public.delete_my_account(keep_for_partner boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid; p uuid; tz text;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select crew_id, coalesce(time_zone, 'America/New_York') into c, tz from public.profiles where id = me;
  if c is not null then select id into p from public.profiles where crew_id = c and id <> me limit 1; end if;
  if keep_for_partner and p is not null then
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
    -- what I set up for the two of us stays, in my partner's name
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
    perform set_config('vv.trusted', '', true);
  end if;
  delete from auth.users where id = me;
  if c is not null and not exists (select 1 from public.profiles where crew_id = c) then
    delete from public.crews where id = c;
  end if;
end $$;
revoke execute on function public.my_photo_paths(boolean) from public, anon;
revoke execute on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.my_photo_paths(boolean) to authenticated;
grant execute on function public.delete_my_account(boolean) to authenticated;

-- ───────────────────────── notifications: the activity feed ─────────────────────────
-- What your partner did in your shared life, one row per thing, written only by the server (triggers below).
-- Private things never make a row: money kept "only me", personal savings accounts, personal goals and bills,
-- secret missions. A row that is still unread and less than 10 minutes old takes repeats (count + 1), so three
-- edits of one plan are one line. Push goes out from /api/activity, called by the database (pg_net) when set up.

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

-- ───────────────────────── chat: the couple's conversation ─────────────────────────
-- Messages (text, a photo or GIF, a reply, a live card of something in the app), one reaction each, read marks.
-- Only the two of you see it. Your own messages are yours to edit or delete (deleted stays as "Message deleted").
-- A new message leaves one line in the partner's feed (group 'chat'), which sends the push; the bell hides it.
-- A date invitation shows up in the chat by itself, and so does the answer.

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  sender uuid references public.profiles(id) on delete set null,
  body text not null default '' check (length(body) <= 4000),
  media text,
  media_kind text check (media_kind in ('photo', 'gif')),
  media_w int check (media_w between 1 and 20000),
  media_h int check (media_h between 1 and 20000),
  reply_to uuid references public.chat_messages(id) on delete set null,
  card_type text check (card_type in ('plan', 'mission', 'place', 'memory', 'game', 'gift', 'goal', 'decision', 'future')),
  card_id uuid,
  system text check (system in ('date.invited', 'date.yes', 'date.no')),
  client_id uuid,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  unique (sender, client_id)
);
create index if not exists chat_messages_crew_at_idx on public.chat_messages(crew_id, created_at desc);
create index if not exists chat_messages_card_idx on public.chat_messages(card_id) where card_id is not null;
alter table public.chat_messages enable row level security;
drop policy if exists chat_messages_read on public.chat_messages;
create policy chat_messages_read on public.chat_messages for select to authenticated using (crew_id = public.my_crew());
drop policy if exists chat_messages_write on public.chat_messages;
create policy chat_messages_write on public.chat_messages for insert to authenticated
  with check (crew_id = public.my_crew() and sender = auth.uid());
drop policy if exists chat_messages_edit on public.chat_messages;
create policy chat_messages_edit on public.chat_messages for update to authenticated
  using (crew_id = public.my_crew() and sender = auth.uid()) with check (crew_id = public.my_crew());
revoke all on public.chat_messages from anon, authenticated;
grant select on public.chat_messages to authenticated;
grant insert (crew_id, sender, body, media, media_kind, media_w, media_h, reply_to, card_type, card_id, client_id)
  on public.chat_messages to authenticated;
grant update (body, deleted_at) on public.chat_messages to authenticated;

create table if not exists public.chat_reactions (
  id uuid not null default gen_random_uuid() unique, -- for the delete note (deleted_rows)
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  crew_id uuid not null references public.crews(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '😂', '😮', '😢', '🔥', '👍')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.chat_reactions enable row level security;
drop policy if exists chat_reactions_read on public.chat_reactions;
create policy chat_reactions_read on public.chat_reactions for select to authenticated using (crew_id = public.my_crew());
drop policy if exists chat_reactions_write on public.chat_reactions;
create policy chat_reactions_write on public.chat_reactions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists chat_reactions_change on public.chat_reactions;
create policy chat_reactions_change on public.chat_reactions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists chat_reactions_remove on public.chat_reactions;
create policy chat_reactions_remove on public.chat_reactions for delete to authenticated using (user_id = auth.uid());
revoke all on public.chat_reactions from anon, authenticated;
grant select, delete on public.chat_reactions to authenticated;
grant insert (message_id, user_id, crew_id, emoji) on public.chat_reactions to authenticated;
grant update (emoji) on public.chat_reactions to authenticated;

create table if not exists public.chat_reads (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  crew_id uuid not null references public.crews(id) on delete cascade,
  last_read_at timestamptz not null default 'epoch',
  active_until timestamptz
);
alter table public.chat_reads enable row level security;
drop policy if exists chat_reads_read on public.chat_reads;
create policy chat_reads_read on public.chat_reads for select to authenticated using (crew_id = public.my_crew());
revoke all on public.chat_reads from anon, authenticated;
grant select on public.chat_reads to authenticated;

grant all on public.chat_messages, public.chat_reactions, public.chat_reads to service_role;

-- What a card may point at: something of this couple that both of you may see.
create or replace function public.chat_card_ok(c uuid, t text, ref uuid, me uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return case t
    when 'plan' then exists (select 1 from public.events where id = ref and crew_id = c)
    when 'mission' then exists (select 1 from public.missions where id = ref and crew_id = c and not (is_secret and unlocked_at is null))
    when 'place' then exists (select 1 from public.places where id = ref and crew_id = c)
    when 'memory' then exists (select 1 from public.memories where id = ref and crew_id = c)
    when 'game' then exists (select 1 from public.game_matches where id = ref and crew_id = c)
    when 'gift' then exists (select 1 from public.gifts where id = ref and crew_id = c and not (surprise and unlocked_at is null))
    when 'goal' then exists (select 1 from public.savings_goals where id = ref and crew_id = c and owner is null)
    when 'decision' then exists (select 1 from public.decisions where id = ref and crew_id = c)
    when 'future' then exists (select 1 from public.future_goals where id = ref and crew_id = c)
    else false end;
end $$;

create or replace function public.chat_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now(); new.edited_at := null; new.deleted_at := null;
    if not public.vv_trusted() then
      if new.sender is distinct from auth.uid() or new.crew_id is distinct from public.my_crew() then
        raise exception 'Not your couple’s message' using errcode = '42501';
      end if;
      new.system := null;
    end if;
    new.body := coalesce(new.body, '');
    if (new.media is null) <> (new.media_kind is null) then raise exception 'Message is empty' using errcode = '23514'; end if;
    if (new.card_type is null) <> (new.card_id is null) then raise exception 'That can’t be shared' using errcode = '23514'; end if;
    if length(btrim(new.body)) = 0 and new.media is null and new.card_type is null then
      raise exception 'Message is empty' using errcode = '23514';
    end if;
    if new.media is not null and new.media !~ ('^' || new.crew_id::text || '/' || new.sender::text || '/chat/[0-9a-f-]{36}\.(jpg|gif)$') then
      raise exception 'Not your couple’s message' using errcode = '42501';
    end if;
    if new.reply_to is not null and not exists (select 1 from public.chat_messages where id = new.reply_to and crew_id = new.crew_id) then
      raise exception 'Not your couple’s message' using errcode = '42501';
    end if;
    if new.card_type is not null and not public.chat_card_ok(new.crew_id, new.card_type, new.card_id, new.sender) then
      raise exception 'That can’t be shared' using errcode = '42501';
    end if;
    return new;
  end if;
  -- UPDATE
  if public.vv_trusted() then return new; end if;
  -- the leaving cascade: only the sender goes (the message stays for the partner)
  -- the leaving cascades: the sender goes, or the message replied to goes (the rest stays as it was)
  if (to_jsonb(new) - 'sender' - 'reply_to') = (to_jsonb(old) - 'sender' - 'reply_to')
     and (new.sender is null or new.sender = old.sender) and (new.reply_to is null or new.reply_to = old.reply_to)
     and (new.sender is distinct from old.sender or new.reply_to is distinct from old.reply_to) then
    return new;
  end if;
  if old.sender is distinct from auth.uid() or old.deleted_at is not null then
    raise exception 'Only your own messages change' using errcode = '42501';
  end if;
  if new.deleted_at is not null then
    new.deleted_at := now(); new.body := ''; new.media := null; new.media_kind := null; new.media_w := null; new.media_h := null;
    new.card_type := null; new.card_id := null;
    return new;
  end if;
  if (to_jsonb(new) - 'body' - 'edited_at') <> (to_jsonb(old) - 'body' - 'edited_at') then
    raise exception 'Only your own messages change' using errcode = '42501';
  end if;
  if new.body is distinct from old.body then
    if length(btrim(new.body)) = 0 and new.media is null and new.card_type is null then
      raise exception 'Message is empty' using errcode = '23514';
    end if;
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;
  end if;
  return new;
end $$;
drop trigger if exists chat_guard on public.chat_messages;
create trigger chat_guard before insert or update on public.chat_messages for each row execute function public.chat_guard();

create or replace function public.chat_reactions_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare m public.chat_messages;
begin
  select * into m from public.chat_messages where id = new.message_id;
  if m.id is null or m.deleted_at is not null or (not public.vv_trusted() and (m.crew_id is distinct from public.my_crew() or new.user_id is distinct from auth.uid())) then
    raise exception 'Not your couple’s message' using errcode = '42501';
  end if;
  new.crew_id := m.crew_id;
  if tg_op = 'UPDATE' then new.message_id := old.message_id; new.user_id := old.user_id; new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists chat_reactions_guard on public.chat_reactions;
create trigger chat_reactions_guard before insert or update on public.chat_reactions for each row execute function public.chat_reactions_guard();
drop trigger if exists chat_reactions_note_delete on public.chat_reactions;
create trigger chat_reactions_note_delete after delete on public.chat_reactions for each row execute function public.note_delete();
drop trigger if exists chat_messages_note_delete on public.chat_messages;
create trigger chat_messages_note_delete after delete on public.chat_messages for each row execute function public.note_delete();

-- the feed line that sends the push: one line per burst (group 'chat'), none for the automatic date messages
create or replace function public.chat_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare m public.chat_messages;
begin
  if tg_table_name = 'chat_messages' then
    if new.system is null and new.sender is not null then
      perform public.activity_add(new.crew_id, public.activity_partner(new.crew_id, new.sender), new.sender, 'chat.message', 'chat', 'important',
        'chat_messages', new.id, jsonb_build_object('text', left(new.body, 100), 'media_kind', new.media_kind, 'card_type', new.card_type), 'chat');
    end if;
  else
    if tg_op = 'UPDATE' and new.emoji = old.emoji then return null; end if;
    select * into m from public.chat_messages where id = new.message_id;
    if m.sender is not null and m.sender <> new.user_id then
      perform public.activity_add(m.crew_id, m.sender, new.user_id, 'chat.reacted', 'chat', 'minor', 'chat_messages', m.id,
        jsonb_build_object('emoji', new.emoji, 'text', left(m.body, 60)), 'react:' || m.id::text);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists chat_messages_activity on public.chat_messages;
create trigger chat_messages_activity after insert on public.chat_messages for each row execute function public.chat_activity();
drop trigger if exists chat_reactions_activity on public.chat_reactions;
create trigger chat_reactions_activity after insert or update on public.chat_reactions for each row execute function public.chat_activity();

-- a date invitation and its answer appear in the chat by themselves
create or replace function public.chat_from_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare was text := coalesce(current_setting('vv.trusted', true), ''); asked uuid;
begin
  if tg_op = 'INSERT' and new.invite = 'pending' and new.invitee is not null then
    perform set_config('vv.trusted', 'on', true);
    insert into public.chat_messages (crew_id, sender, card_type, card_id, system) values (new.crew_id, new.created_by, 'plan', new.id, 'date.invited');
    perform set_config('vv.trusted', was, true);
  elsif tg_op = 'UPDATE' and old.invite = 'pending' and new.invite in ('yes', 'no') then
    select id into asked from public.chat_messages where card_id = new.id and system = 'date.invited' order by created_at desc limit 1;
    perform set_config('vv.trusted', 'on', true);
    insert into public.chat_messages (crew_id, sender, body, card_type, card_id, system, reply_to)
      values (new.crew_id, new.invitee, left(coalesce(new.invite_note, ''), 4000), 'plan', new.id, 'date.' || new.invite, asked);
    perform set_config('vv.trusted', was, true);
  end if;
  return null;
end $$;
drop trigger if exists chat_from_invite on public.events;
create trigger chat_from_invite after insert or update on public.events for each row execute function public.chat_from_invite();

-- read marks and "the chat is open right now" (no push then)
create or replace function public.chat_mark_read(at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid := public.my_crew(); t timestamptz := least(coalesce(at, now()), now());
begin
  if me is null or c is null then raise exception 'Not your couple’s message' using errcode = '42501'; end if;
  insert into public.chat_reads (user_id, crew_id, last_read_at) values (me, c, t)
    on conflict (user_id) do update set last_read_at = greatest(public.chat_reads.last_read_at, excluded.last_read_at), crew_id = c;
  update public.activity set read_at = now() where recipient = me and category = 'chat' and read_at is null and created_at <= t + interval '1 second';
end $$;

create or replace function public.chat_active() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid := public.my_crew();
begin
  if me is null or c is null then raise exception 'Not your couple’s message' using errcode = '42501'; end if;
  insert into public.chat_reads (user_id, crew_id, active_until) values (me, c, now() + interval '45 seconds')
    on conflict (user_id) do update set active_until = now() + interval '45 seconds', crew_id = c;
end $$;

create or replace function public.chat_unread() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.chat_messages m
  where m.crew_id = public.my_crew() and m.sender is distinct from auth.uid() and m.deleted_at is null
    and m.created_at > coalesce((select last_read_at from public.chat_reads where user_id = auth.uid()), 'epoch')
$$;

create or replace function public.chat_search(q text, lim int default 50) returns setof public.chat_messages
language plpgsql stable security definer set search_path = public as $$
declare pat text;
begin
  if q is null or length(btrim(q)) = 0 or length(q) > 100 then return; end if;
  pat := '%' || replace(replace(replace(btrim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query select * from public.chat_messages
    where crew_id = public.my_crew() and deleted_at is null and body ilike pat escape '\'
    order by created_at desc limit least(greatest(coalesce(lim, 50), 1), 100);
end $$;

revoke execute on function public.chat_card_ok(uuid, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.chat_mark_read(timestamptz), public.chat_active(), public.chat_unread(), public.chat_search(text, int) from public, anon;
grant execute on function public.chat_mark_read(timestamptz), public.chat_active(), public.chat_unread(), public.chat_search(text, int) to authenticated;

-- leaving: keeping for the partner, my messages stay (without my name) with their photos; deleting, my messages go
create or replace function public.my_photo_paths(keep_for_partner boolean default false) returns setof text
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid := public.my_crew();
  keep boolean := keep_for_partner and c is not null and exists (select 1 from public.profiles p where p.crew_id = c and p.id <> auth.uid());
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

create or replace function public.delete_my_account(keep_for_partner boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid; p uuid; tz text;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select crew_id, coalesce(time_zone, 'America/New_York') into c, tz from public.profiles where id = me;
  if c is not null then select id into p from public.profiles where crew_id = c and id <> me limit 1; end if;
  if keep_for_partner and p is not null then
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
    -- what I set up for the two of us stays, in my partner's name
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
    perform set_config('vv.trusted', '', true);
  end if;
  -- the chat: keeping, my messages stay without my name; deleting everywhere, they go (chat_leave)
  perform set_config('vv.leaving_keep', case when keep_for_partner and p is not null then 'on' else '' end, true);
  delete from auth.users where id = me;
  perform set_config('vv.leaving_keep', '', true);
  if c is not null and not exists (select 1 from public.profiles where crew_id = c) then
    delete from public.crews where id = c;
  end if;
end $$;

create or replace function public.chat_leave() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- deleting everywhere (not keeping for the partner): my messages go with me; keeping, they stay without my name
  if coalesce(current_setting('vv.leaving_keep', true), '') <> 'on' then
    delete from public.chat_messages where sender = old.id;
  end if;
  return old;
end $$;
drop trigger if exists chat_leave on public.profiles;
create trigger chat_leave before delete on public.profiles for each row execute function public.chat_leave();

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_messages') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_reactions') then
    alter publication supabase_realtime add table public.chat_reactions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_reads') then
    alter publication supabase_realtime add table public.chat_reads;
  end if;
end $$;

-- GIFs from the gallery go in the same private bucket, as they are (no re-encoding: that would stop the animation)
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/gif']
  where id = 'photos';

-- "typing…": a broadcast on the private channel chat:<couple>; only the two of you may listen or send
do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists vv_chat_typing_read on realtime.messages';
    execute $p$create policy vv_chat_typing_read on realtime.messages for select to authenticated
      using (realtime.topic() = 'chat:' || public.my_crew()::text)$p$;
    execute 'drop policy if exists vv_chat_typing_write on realtime.messages';
    execute $p$create policy vv_chat_typing_write on realtime.messages for insert to authenticated
      with check (realtime.topic() = 'chat:' || public.my_crew()::text)$p$;
  end if;
end $$;

-- ───────────────────────── V: the companion you ask when you want ─────────────────────────
-- Design: docs/superpowers/specs/2026-12-17-v-companion-design.md. NOT applied to the live database yet.
-- Four separate spaces: the couple's chat (chat_messages, never read by V), my talk with V, my partner's talk
-- with V, and the three of us. A personal talk is seen only by its owner; the shared one by the two of you, and
-- V answers in it only while both have agreed. V's own lines are written by the server alone (role 'v').
-- No memory besides the messages of each talk, which go after the number of days its people chose.

-- my V: switched on after reading how it works; how long my talks are kept; the look and name I gave it
create table if not exists public.v_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default false,
  consent_at timestamptz,
  history_days int not null default 30 check (history_days in (1, 7, 30, 90)),
  look jsonb not null default '{}'::jsonb check (pg_column_size(look) <= 2000),
  updated_at timestamptz not null default now()
);
alter table public.v_settings enable row level security;
drop policy if exists v_settings_own on public.v_settings;
create policy v_settings_own on public.v_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.v_settings from anon, authenticated;
grant select, delete on public.v_settings to authenticated;
grant insert (user_id, enabled, consent_at, history_days, look), update (enabled, consent_at, history_days, look)
  on public.v_settings to authenticated;

-- the couple's shared V: its look (either of you changes it, the last change wins) and how long the shared talk is kept
create table if not exists public.v_crew (
  crew_id uuid primary key references public.crews(id) on delete cascade,
  look jsonb not null default '{}'::jsonb check (pg_column_size(look) <= 2000),
  history_days int not null default 30 check (history_days in (1, 7, 30, 90)),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.v_crew enable row level security;
drop policy if exists v_crew_ours on public.v_crew;
create policy v_crew_ours on public.v_crew for all to authenticated
  using (crew_id = public.my_crew()) with check (crew_id = public.my_crew());
revoke all on public.v_crew from anon, authenticated;
grant select on public.v_crew to authenticated;
grant insert (crew_id, look, history_days), update (look, history_days) on public.v_crew to authenticated;

create or replace function public.v_crew_stamp() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists v_crew_stamp on public.v_crew;
create trigger v_crew_stamp before insert or update on public.v_crew for each row execute function public.v_crew_stamp();

-- the shared talk with V: one row per person who agreed; V takes part only while both of you have
create table if not exists public.v_shared_consent (
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  agreed_at timestamptz not null default now(),
  primary key (crew_id, user_id)
);
alter table public.v_shared_consent enable row level security;
drop policy if exists v_consent_read on public.v_shared_consent;
create policy v_consent_read on public.v_shared_consent for select to authenticated using (crew_id = public.my_crew());
drop policy if exists v_consent_give on public.v_shared_consent;
create policy v_consent_give on public.v_shared_consent for insert to authenticated
  with check (user_id = auth.uid() and crew_id = public.my_crew());
drop policy if exists v_consent_take on public.v_shared_consent;
create policy v_consent_take on public.v_shared_consent for delete to authenticated using (user_id = auth.uid());
revoke all on public.v_shared_consent from anon, authenticated;
grant select, delete on public.v_shared_consent to authenticated;
grant insert (crew_id, user_id) on public.v_shared_consent to authenticated;

/** Both members of the couple have agreed (and are still in it). */
create or replace function public.v_shared_on(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select count(*) = 2 from public.v_shared_consent s
    join public.profiles p on p.id = s.user_id and p.crew_id = s.crew_id
   where s.crew_id = c
$$;
revoke execute on function public.v_shared_on(uuid) from public, anon;
grant execute on function public.v_shared_on(uuid) to authenticated, service_role;

create table if not exists public.v_threads (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('personal', 'shared')),
  owner uuid references public.profiles(id) on delete cascade,
  crew_id uuid references public.crews(id) on delete cascade,
  title text not null default '' check (length(title) <= 80),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  -- one answer at a time: the server holds this while V is answering
  busy_until timestamptz,
  check ((kind = 'personal' and owner is not null and crew_id is null)
      or (kind = 'shared' and owner is null and crew_id is not null))
);
create index if not exists v_threads_owner_idx on public.v_threads(owner, last_at desc) where owner is not null;
create index if not exists v_threads_crew_idx on public.v_threads(crew_id, last_at desc) where crew_id is not null;
alter table public.v_threads enable row level security;
drop policy if exists v_threads_read on public.v_threads;
create policy v_threads_read on public.v_threads for select to authenticated
  using ((kind = 'personal' and owner = auth.uid()) or (kind = 'shared' and crew_id = public.my_crew()));
drop policy if exists v_threads_new on public.v_threads;
create policy v_threads_new on public.v_threads for insert to authenticated
  with check ((kind = 'personal' and owner = auth.uid() and crew_id is null)
           or (kind = 'shared' and owner is null and crew_id = public.my_crew() and public.v_shared_on(crew_id)));
drop policy if exists v_threads_change on public.v_threads;
create policy v_threads_change on public.v_threads for update to authenticated
  using ((kind = 'personal' and owner = auth.uid()) or (kind = 'shared' and crew_id = public.my_crew()))
  with check ((kind = 'personal' and owner = auth.uid()) or (kind = 'shared' and crew_id = public.my_crew()));
drop policy if exists v_threads_remove on public.v_threads;
create policy v_threads_remove on public.v_threads for delete to authenticated
  using ((kind = 'personal' and owner = auth.uid()) or (kind = 'shared' and crew_id = public.my_crew()));
revoke all on public.v_threads from anon, authenticated;
grant select, delete on public.v_threads to authenticated;
grant insert (kind, owner, crew_id, title) on public.v_threads to authenticated;
grant update (title, closed_at) on public.v_threads to authenticated;

create table if not exists public.v_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.v_threads(id) on delete cascade,
  role text not null check (role in ('user', 'v')),
  author uuid references public.profiles(id) on delete set null,
  body text not null default '' check (length(body) <= 8000),
  -- in the shared talk: this message calls V (@V or the V button)
  to_v boolean not null default false,
  -- V's suggestion to confirm, e.g. {"type":"reminder","for":"<user id>","text":"…","due_at":"…","local":"2026-12-19 09:00"}
  card jsonb check (card is null or pg_column_size(card) <= 1000),
  status text not null default 'done' check (status in ('done', 'stopped', 'error')),
  client_id uuid,
  created_at timestamptz not null default now(),
  unique (author, client_id)
);
create index if not exists v_messages_thread_idx on public.v_messages(thread_id, created_at);
alter table public.v_messages enable row level security;
drop policy if exists v_messages_read on public.v_messages;
-- a message is visible exactly when its talk is (the subquery runs under v_threads' own policy)
create policy v_messages_read on public.v_messages for select to authenticated
  using (thread_id in (select id from public.v_threads));
drop policy if exists v_messages_write on public.v_messages;
create policy v_messages_write on public.v_messages for insert to authenticated
  with check (
    role = 'user' and author = auth.uid() and length(btrim(body)) between 1 and 2000
    and exists (
      select 1 from public.v_threads t where t.id = thread_id and t.closed_at is null
        and ((t.kind = 'personal' and t.owner = auth.uid())
          or (t.kind = 'shared' and t.crew_id = public.my_crew() and (not to_v or public.v_shared_on(t.crew_id))))
    )
  );
revoke all on public.v_messages from anon, authenticated;
grant select on public.v_messages to authenticated;
grant insert (thread_id, role, author, body, to_v, client_id) on public.v_messages to authenticated;

create or replace function public.v_message_touch() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.v_threads set last_at = new.created_at where id = new.thread_id and last_at < new.created_at;
  return new;
end $$;
drop trigger if exists v_message_touch on public.v_messages;
create trigger v_message_touch after insert on public.v_messages for each row execute function public.v_message_touch();

-- reminders V suggested and I confirmed: only mine, delivered by the hourly cron without asking the model again
create table if not exists public.v_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  thread_id uuid references public.v_threads(id) on delete set null,
  -- the card it was confirmed from: one reminder per card
  message_id uuid unique references public.v_messages(id) on delete set null,
  text text not null check (length(btrim(text)) between 1 and 200),
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  cancelled_at timestamptz
);
create index if not exists v_reminders_due_idx on public.v_reminders(due_at) where sent_at is null and cancelled_at is null;
alter table public.v_reminders enable row level security;
drop policy if exists v_reminders_own on public.v_reminders;
create policy v_reminders_own on public.v_reminders for select to authenticated using (user_id = auth.uid());
drop policy if exists v_reminders_new on public.v_reminders;
create policy v_reminders_new on public.v_reminders for insert to authenticated
  with check (user_id = auth.uid() and due_at > now() - interval '1 hour' and due_at < now() + interval '400 days'
    and (thread_id is null or thread_id in (select id from public.v_threads))
    -- from a card: V's card in that talk, proposed to me
    and (message_id is null or exists (select 1 from public.v_messages m where m.id = message_id and m.thread_id = v_reminders.thread_id
      and m.role = 'v' and m.card->>'type' = 'reminder' and m.card->>'for' = auth.uid()::text)));
drop policy if exists v_reminders_change on public.v_reminders;
create policy v_reminders_change on public.v_reminders for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists v_reminders_remove on public.v_reminders;
create policy v_reminders_remove on public.v_reminders for delete to authenticated using (user_id = auth.uid());
revoke all on public.v_reminders from anon, authenticated;
grant select, delete on public.v_reminders to authenticated;
grant insert (user_id, thread_id, message_id, text, due_at) on public.v_reminders to authenticated;
grant update (cancelled_at) on public.v_reminders to authenticated;

-- money spent on the model, per couple (or per person without a couple) and month: numbers only, never text
create table if not exists public.v_usage (
  crew_key uuid not null,
  month date not null,
  reserved_micro bigint not null default 0,
  spent_micro bigint not null default 0,
  requests int not null default 0,
  primary key (crew_key, month)
);
alter table public.v_usage enable row level security;
drop policy if exists v_usage_read on public.v_usage;
create policy v_usage_read on public.v_usage for select to authenticated
  using (crew_key = coalesce(public.my_crew(), auth.uid()));
revoke all on public.v_usage from anon, authenticated;
grant select on public.v_usage to authenticated;

create table if not exists public.v_rate (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  requests int not null default 0,
  minute timestamptz,
  minute_requests int not null default 0,
  primary key (user_id, day)
);
alter table public.v_rate enable row level security;
revoke all on public.v_rate from anon, authenticated;

/** Before asking the model: hold the worst-case cost and count the request. 'ok', or why not:
 *  'budget' (the month's limit), 'day', 'minute' (the person's request limits). Server only. */
create or replace function public.v_reserve(k uuid, uid uuid, micro bigint, cap_micro bigint, per_day int, per_minute int)
returns text language plpgsql security definer set search_path = public as $$
declare
  m date := date_trunc('month', now() at time zone 'UTC')::date;
  d date := (now() at time zone 'UTC')::date;
  mi timestamptz := date_trunc('minute', now());
  u public.v_usage;
  r public.v_rate;
begin
  insert into public.v_usage (crew_key, month) values (k, m) on conflict do nothing;
  select * into u from public.v_usage where crew_key = k and month = m for update;
  if u.spent_micro + u.reserved_micro + micro > cap_micro then return 'budget'; end if;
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

/** After the answer: let go of what was held and count what it really cost. */
create or replace function public.v_settle(k uuid, held bigint, spent bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  update public.v_usage set reserved_micro = greatest(0, reserved_micro - held), spent_micro = spent_micro + greatest(0, spent)
   where crew_key = k and month = m;
end $$;

/** Daily: talks go after the days their people chose; delivered or cancelled reminders after 30 days. */
create or replace function public.v_prune() returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.v_messages m using public.v_threads t
   where m.thread_id = t.id and t.kind = 'personal'
     and m.created_at < now() - make_interval(days => coalesce((select history_days from public.v_settings s where s.user_id = t.owner), 30));
  delete from public.v_messages m using public.v_threads t
   where m.thread_id = t.id and t.kind = 'shared'
     and m.created_at < now() - make_interval(days => coalesce((select history_days from public.v_crew c where c.crew_id = t.crew_id), 30));
  delete from public.v_threads t where not exists (select 1 from public.v_messages m where m.thread_id = t.id)
     and t.created_at < now() - interval '1 day';
  delete from public.v_reminders where coalesce(sent_at, cancelled_at) < now() - interval '30 days';
  delete from public.v_usage where month < (date_trunc('month', now()) - interval '13 months')::date;
  delete from public.v_rate where day < (now() at time zone 'UTC')::date - 2;
end $$;

revoke execute on function public.v_reserve(uuid, uuid, bigint, bigint, int, int) from public, anon, authenticated;
revoke execute on function public.v_settle(uuid, bigint, bigint) from public, anon, authenticated;
revoke execute on function public.v_prune() from public, anon, authenticated;
grant execute on function public.v_reserve(uuid, uuid, bigint, bigint, int, int) to service_role;
grant execute on function public.v_settle(uuid, bigint, bigint) to service_role;
grant execute on function public.v_prune() to service_role;

grant all on public.v_settings, public.v_crew, public.v_shared_consent, public.v_threads, public.v_messages,
  public.v_reminders, public.v_usage, public.v_rate to service_role;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'v_messages') then
    alter publication supabase_realtime add table public.v_messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'v_threads') then
    alter publication supabase_realtime add table public.v_threads;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'v_shared_consent') then
    alter publication supabase_realtime add table public.v_shared_consent;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'v_crew') then
    alter publication supabase_realtime add table public.v_crew;
  end if;
end $$;


-- ───────────────────────── Closed beta: who gets in, what it costs, leaving a couple ─────────────────────────
-- Audit: docs/beta-readiness/REPORT.ru.md (B1, B4, B5, I1, I4, I5, L1, L2). NOT applied to the live database yet.
-- Sign-up needs an invite: a beta code from the owner, or the couple code of a partner who is waiting.
-- New couples stop at a cap. V has a ceiling for everyone together and one per couple.
-- Leaving a couple no longer means deleting the account. What stays with the partner was decided by the two of
-- them (after_breakup); a city someone left takes no one new, so a new partner never sees the old history.
-- Metrics count days and couples, never content.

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
-- An unpaired legacy city may contain a former couple's history. Old databases
-- cannot distinguish that from a first invitation. Quarantine once, without
-- inventing a departure date or locking new invitations on subsequent runs.
do $$ begin
  if not exists (select from pg_attribute where attrelid = 'public.crews'::regclass
                 and attname = 'legacy_invite_locked' and not attisdropped) then
    alter table public.crews add column legacy_invite_locked boolean not null default false;
    update public.crews k set legacy_invite_locked = true
      where k.left_at is null and (select count(*) from public.profiles p where p.crew_id = k.id) < 2;
  end if;
end $$;

-- couples that were already two before this: paired since they began
update public.crews k set paired_at = k.created_at
 where paired_at is null and (select count(*) from public.profiles p where p.crew_id = k.id) = 2;

create or replace function public.crews_guard_update() returns trigger
language plpgsql as $$
begin
  if not public.vv_trusted() and (new.id, new.invite_code, new.created_at, new.paired_at, new.left_at,
      new.after_breakup, new.after_breakup_proposal, new.after_breakup_by, new.legacy_invite_locked)
     is distinct from (old.id, old.invite_code, old.created_at, old.paired_at, old.left_at,
      old.after_breakup, old.after_breakup_proposal, old.after_breakup_by, old.legacy_invite_locked) then
    raise exception 'That can''t be changed' using errcode = '42501';
  end if;
  return new;
end $$;

-- a couple code lets someone in only while its city waits for its second person and nobody has left it
create or replace function public.vv_joinable(given text) returns uuid
language sql stable security definer set search_path = public as $$
  select k.id from public.crews k
   where k.invite_code = upper(btrim(given)) and k.left_at is null
     and k.paired_at is null and not k.legacy_invite_locked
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
  select * into strict cfg from public.beta_config;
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
  perform 1 from public.profiles where id = auth.uid() for update;
  if not found then raise exception 'Profile missing' using errcode = '42501'; end if;
  if public.my_crew() is not null then raise exception 'You''re already in a crew' using errcode = '42501'; end if;
  if coalesce(rule, 'stays') not in ('stays', 'leaves') then raise exception 'Bad rule' using errcode = '22023'; end if;
  -- Lock the single capacity row before counting, including for different codes.
  select * into strict cfg from public.beta_config for update;
  if coalesce(cfg.invite_only, false) then
    bcode := upper(btrim(coalesce(nullif(beta, ''), (select u.raw_user_meta_data->>'invite' from auth.users u where u.id = auth.uid()), '')));
    -- Reserve an available use of this code in the same transaction.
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
  perform 1 from public.profiles where id = auth.uid() for update;
  if not found then raise exception 'Profile missing' using errcode = '42501'; end if;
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
  if c.id is null or members <> 1 or c.left_at is not null or c.paired_at is not null or c.legacy_invite_locked then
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


-- ───────────────────────── 2026-12-22-sea-turns ─────────────────────────
-- Sea Battle turns, as the game is played: a hit fires again, and so does sinking a ship.
-- The turn passes to the partner only on a miss; sinking the last ship ends the game.
-- The partner can't fire in between: the server keeps whose turn it is, under a row lock.
-- Safe to run more than once: it only replaces the function. Games in progress carry on under the new rule.

-- Fire at a cell of the other fleet. Returns what happened: {by, c, hit, sunk (cells or null)}.
create or replace function public.sea_fire(match uuid, cell int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m game_matches := public.game_row(match); me uuid := auth.uid(); opp uuid; fleet jsonb; s jsonb;
  before int[]; after int[]; cells int[]; hit boolean := false; sunk int[]; all_cells int[]; won boolean; mv jsonb; i int;
begin
  if m.game <> 'sea' then raise exception 'There are no ships in that game'; end if;
  if m.status <> 'active' then raise exception 'That game isn''t on'; end if;
  if m.turn is distinct from me then raise exception 'It''s not your turn' using errcode = '42501'; end if;
  if cell is null or cell < 0 or cell > 99 then raise exception 'That''s off the map'; end if;
  opp := case when me = m.created_by then m.opponent else m.created_by end;
  select array_agg((x->>'c')::int) into before from jsonb_array_elements(coalesce(m.state->'shots'->me::text, '[]'::jsonb)) x;
  before := coalesce(before, '{}');
  if cell = any(before) then raise exception 'You already fired there'; end if;
  after := before || cell;
  select ships into fleet from game_secrets where match_id = m.id and player = opp;
  all_cells := public.sea_cells(fleet);
  for s in select * from jsonb_array_elements(fleet) loop
    cells := '{}';
    for i in 0 .. (s->>'len')::int - 1 loop
      cells := cells || case when s->>'dir' = 'h' then (s->>'r')::int * 10 + (s->>'c')::int + i else ((s->>'r')::int + i) * 10 + (s->>'c')::int end;
    end loop;
    if cell = any(cells) then
      hit := true;
      if cells <@ after then sunk := cells; end if;
    end if;
  end loop;
  won := all_cells <@ after;
  mv := jsonb_build_object('by', me, 'c', cell, 'hit', hit, 'sunk', to_jsonb(sunk));
  update game_matches set
    state = jsonb_set(
      jsonb_set(state, array['shots', me::text],
        coalesce(state->'shots'->me::text, '[]'::jsonb) || jsonb_build_object('c', cell, 'hit', hit, 'sunk', sunk is not null)),
      array['sunk', me::text],
      coalesce(state->'sunk'->me::text, '[]'::jsonb) || case when sunk is null then '[]'::jsonb else jsonb_build_array(to_jsonb(sunk)) end),
    last_move = mv, seq = seq + 1,
    turn = case when won then null when hit then me else opp end,
    winner = case when won then me end,
    status = case when won then 'done' else 'active' end,
    updated_at = now()
    where id = m.id;
  return mv;
end $$;
