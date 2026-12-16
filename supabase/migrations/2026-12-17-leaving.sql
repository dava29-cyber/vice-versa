-- Leaving: delete my account and choose what my partner keeps. Replaces delete_my_account() and
-- my_photo_paths() from the privacy migration. Apply after all the others (uses their tables). Safe to run twice.
begin;

-- ── Leaving: delete my account, and choose what my partner keeps ─────────────────────────────────
-- Asked when you delete, not at sign-up. Either way your own things go: profile, your own money
-- entries, balances, goals and budgets, your places, answers, vouchers, gifts and games.
--   keep_for_partner = true : what the two of you share stays with your partner, now in their name:
--     missions you sent them or did together, plans, to-dos and lists, Future goals, decisions and
--     their options, memories, safehouse furniture (at no cost to them), shared money, shared savings
--     goals with their moves, shared bills, budgets and categories. Missions you completed become
--     your partner's memories (the story stays; the points were yours). Photos in what stays stay.
--   keep_for_partner = false: everything you took part in goes for both of you (the first behaviour).
-- The couple stays with your partner either way; the last one out closes it.
drop function if exists public.delete_my_account();
drop function if exists public.my_photo_paths();

-- The photos the phone removes first (it may: they are yours). When your partner keeps what you share,
-- photos still used there stay: mission proofs, memories, the safehouse frame.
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
        or exists (select 1 from public.crews k where k.id = c and k.frame_photo = o.name)));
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
  delete from auth.users where id = me;
  if c is not null and not exists (select 1 from public.profiles where crew_id = c) then
    delete from public.crews where id = c;
  end if;
end $$;
revoke execute on function public.my_photo_paths(boolean) from public, anon;
revoke execute on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.my_photo_paths(boolean) to authenticated;
grant execute on function public.delete_my_account(boolean) to authenticated;

commit;
