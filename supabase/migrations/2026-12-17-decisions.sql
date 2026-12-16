-- Decision Center. Apply AFTER 2026-12-17-future.sql. Only adds; safe to run twice.
begin;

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
commit;
