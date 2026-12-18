begin;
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

commit;
