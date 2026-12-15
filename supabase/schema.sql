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
  unique (recipient, achievement_id)
);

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

-- Start a new crew and join it.
create or replace function public.create_crew(crew_name text, started date)
returns public.crews
language plpgsql security definer set search_path = public as $$
declare c public.crews; code text; i int;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from public.crews where invite_code = code);
  end loop;
  insert into public.crews (name, invite_code, started_on)
  values (coalesce(nullif(crew_name, ''), 'Our City'), code, started)
  returning * into c;
  update public.profiles set crew_id = c.id where id = auth.uid();
  return c;
end $$;

-- Join an existing crew with its invite code. A crew holds two players.
create or replace function public.join_crew(code text)
returns public.crews
language plpgsql security definer set search_path = public as $$
declare c public.crews; members int;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into c from public.crews where invite_code = upper(trim(code));
  if c.id is null then raise exception 'No crew with that code'; end if;
  select count(*) into members from public.profiles where crew_id = c.id and id <> auth.uid();
  if members >= 2 then raise exception 'That crew is already full'; end if;
  update public.profiles set crew_id = c.id where id = auth.uid();
  return c;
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

-- ───────────────────────── row level security ─────────────────────────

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
  foreach t in array array['missions','shop_items','purchases','daily_completions','money_entries','places','gifts','savings_snapshots'] loop
    execute format('drop policy if exists %1$s_crew on public.%1$s', t);
    execute format(
      'create policy %1$s_crew on public.%1$s for all to authenticated
         using (crew_id = public.my_crew()) with check (crew_id = public.my_crew())', t);
  end loop;
end $$;

drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────────────────── storage (photos) ─────────────────────────
-- Files live at photos/<crew id>/<user id>/<file>.jpg and only your crew can see them.

insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do nothing;

drop policy if exists photos_crew_read on storage.objects;
create policy photos_crew_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_crew()::text);
drop policy if exists photos_crew_write on storage.objects;
create policy photos_crew_write on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_crew()::text);
drop policy if exists photos_crew_delete on storage.objects;
create policy photos_crew_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and owner = auth.uid());

-- ───────────────────────── realtime ─────────────────────────

do $$
declare t text;
begin
  foreach t in array array['crews','profiles','missions','shop_items','purchases','daily_completions','money_entries','places','gifts','savings_snapshots'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
