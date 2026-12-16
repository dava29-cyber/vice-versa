-- Privacy & Security, phase 1. Apply ONLY with the owner's OK, after a backup.
-- The same statements are at the end of supabase/schema.sql; tested by scripts/test-sql.sh and
-- scripts/test-sql-upgrade.sh (production schema with data, then this on top).
begin;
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

-- Delete my account: the phone first removes my photos (it may: they are mine), then this removes
-- me and, through the foreign keys, everything I took part in. The couple stays with my partner;
-- the last one out closes it.
create or replace function public.my_photo_paths() returns setof text
language sql stable security definer set search_path = public as $$
  select name from storage.objects where bucket_id = 'photos' and owner = auth.uid()
$$;
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c uuid;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select crew_id into c from public.profiles where id = me;
  delete from auth.users where id = me;
  if c is not null and not exists (select 1 from public.profiles where crew_id = c) then
    delete from public.crews where id = c;
  end if;
end $$;
revoke execute on function public.my_photo_paths() from public, anon;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.my_photo_paths() to authenticated;
grant execute on function public.delete_my_account() to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'deleted_rows') then
    alter publication supabase_realtime add table public.deleted_rows;
  end if;
end $$;
-- and no DELETE events at all: they skip row rules, and the notes above replace them (old app versions included)
alter publication supabase_realtime set (publish = 'insert, update');
commit;
