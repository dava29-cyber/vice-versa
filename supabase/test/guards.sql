select invite_code as code from public.crews \gset
select set_config('test.code', :'code', false);
do $$ begin
  assert (select count(*) = 1 from public.chat_messages), 'old history preserved';
  assert public.vv_joinable(current_setting('test.code')) is null, 'legacy invite cannot register';
end $$;
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
do $$ begin
  begin
    update public.crews set legacy_invite_locked = false;
    raise exception 'member unlocked old city';
  exception when insufficient_privilege then null; end;
  assert (select count(*) = 1 from public.chat_messages), 'remaining member retains access';
end $$;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000003';
do $$ begin
  assert (public.join_crew(current_setting('test.code'))).id is null, 'new member refused';
  assert not exists (select from public.chat_messages), 'old chat invisible';
end $$;
reset role;
insert into public.beta_codes(code) values ('TEST004'),('TEST005');
update public.beta_config set max_couples=2;
