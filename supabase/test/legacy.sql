-- On the last pre-beta schema: one partner left a message and deleted their account.
insert into auth.users(id) select ('00000000-0000-0000-0000-00000000000'||i)::uuid from generate_series(1,5)i;
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000001';
select invite_code as code from public.create_crew('Legacy',current_date) \gset
set request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
select id from public.join_crew(:'code');
insert into public.chat_messages(crew_id,sender,body) values(public.my_crew(),auth.uid(),'synthetic prior message');
select public.delete_my_account(true);
