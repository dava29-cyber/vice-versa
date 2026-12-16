-- Future Together. Apply AFTER 2026-12-17-planner.sql (adds a column to tasks). Only adds; safe to run twice.
begin;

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
commit;
