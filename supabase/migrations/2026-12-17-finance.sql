-- Finance 2.0. Apply AFTER 2026-12-16-privacy.sql (uses note_delete). Only adds; safe to run twice.
begin;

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
commit;
