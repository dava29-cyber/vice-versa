-- Shared Life Planner. Apply AFTER 2026-12-17-finance.sql (uses note_delete from the privacy migration). Only adds; safe to run twice.
begin;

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
commit;
