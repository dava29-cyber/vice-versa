-- Memories. Apply AFTER 2026-12-17-decisions.sql. Only adds (a table, a crews column); safe to run twice.
begin;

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

commit;
