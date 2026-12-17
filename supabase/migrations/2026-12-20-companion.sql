-- ───────────────────────── V: the companion you ask when you want ─────────────────────────
-- Design: docs/superpowers/specs/2026-12-17-v-companion-design.md. NOT applied to the live database yet.
-- Four separate spaces: the couple's chat (chat_messages, never read by V), my talk with V, my partner's talk
-- with V, and the three of us. A personal talk is seen only by its owner; the shared one by the two of you, and
-- V answers in it only while both have agreed. V's own lines are written by the server alone (role 'v').
-- No memory besides the messages of each talk, which go after the number of days its people chose.
begin;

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

commit;
