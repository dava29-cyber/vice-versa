-- ───────────────────────── chat: the couple's conversation ─────────────────────────
-- Messages (text, a photo or GIF, a reply, a live card of something in the app), one reaction each, read marks.
-- Only the two of you see it. Your own messages are yours to edit or delete (deleted stays as "Message deleted").
-- A new message leaves one line in the partner's feed (group 'chat'), which sends the push; the bell hides it.
-- A date invitation shows up in the chat by itself, and so does the answer.
begin;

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

commit;
