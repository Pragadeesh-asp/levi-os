-- Device connections (migration 20261203120000).
\set ON_ERROR_STOP on
create or replace function public.test_assert_dev(p_ok boolean, p_label text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'ASSERTION FAILED: %', p_label; end if;
  raise notice 'ok - %', p_label;
end $$;
grant execute on function public.test_assert_dev(boolean, text) to authenticated, anon;

insert into auth.users (id, email) values
  ('99999999-9999-4999-8999-999999999991', 'dev-a@example.test'),
  ('99999999-9999-4999-8999-999999999992', 'dev-b@example.test') on conflict (id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999991', false);
select public.create_mission(current_date, 'Ship it') as mission_id \gset
insert into public.habits (name) values ('Stretch');
insert into public.habits (name, schedule_weekdays)
  values ('Not today', array[(extract(isodow from current_date)::int % 7) + 1]::smallint[]);
select public.create_device_connection('  Desk PC ') as token \gset
select public.test_assert_dev(char_length(:'token') = 64, 'the code carries a 64-character random token');
select public.test_assert_dev((select label = 'Desk PC' and last_used_at is null from public.device_connections), 'the connection is listed with a trimmed label');
do $$ begin
  perform token_hash from public.device_connections;
  raise exception 'ASSERTION FAILED: a client read token_hash';
exception when insufficient_privilege then perform public.test_assert_dev(true, 'clients cannot read the token hash');
end $$;
select id as device_id from public.device_connections \gset

set role anon;
select set_config('request.jwt.claim.sub', '', false);
select public.today_snapshot(:'token') as snap \gset
select public.test_assert_dev((:'snap'::jsonb -> 'missions' -> 0 ->> 'title') = 'Ship it' and jsonb_array_length(:'snap'::jsonb -> 'missions') = 1, 'the token opens today''s missions without a session');
select public.test_assert_dev(:'snap'::jsonb -> 'habits' = '[{"done": false, "name": "Stretch"}]'::jsonb, 'only habits scheduled today are listed');
select public.test_assert_dev((:'snap'::jsonb ->> 'level')::int = 1, 'the snapshot carries the level');
do $$ begin
  perform public.today_snapshot('wrong');
  raise exception 'ASSERTION FAILED: a wrong token worked';
exception when invalid_authorization_specification then perform public.test_assert_dev(true, 'a wrong token is refused');
end $$;
do $$ begin
  perform public.today_snapshot(null);
  raise exception 'ASSERTION FAILED: no token worked';
exception when invalid_authorization_specification then perform public.test_assert_dev(true, 'no token is refused');
end $$;
do $$ begin
  perform public.create_device_connection('x');
  raise exception 'ASSERTION FAILED: anon created a connection';
exception when insufficient_privilege then perform public.test_assert_dev(true, 'anon cannot create a connection');
end $$;
do $$ begin
  perform id from public.device_connections;
  raise exception 'ASSERTION FAILED: anon read connections';
exception when insufficient_privilege then perform public.test_assert_dev(true, 'anon cannot list connections');
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999992', false);
select public.test_assert_dev((select count(id) from public.device_connections) = 0, 'another player sees no connections');
select set_config('levi.device', :'device_id', false);
do $$ begin
  perform public.revoke_device_connection(current_setting('levi.device')::uuid);
  raise exception 'ASSERTION FAILED: another player revoked it';
exception when others then
  if sqlerrm like 'ASSERTION FAILED%' then raise; end if;
  perform public.test_assert_dev(true, 'another player cannot revoke it');
end $$;
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999991', false);
select public.test_assert_dev((select last_used_at is not null from public.device_connections), 'last use is recorded');
select public.revoke_device_connection(:'device_id');
select set_config('levi.token', :'token', false);
do $$ begin
  perform public.today_snapshot(current_setting('levi.token'));
  raise exception 'ASSERTION FAILED: a revoked token worked';
exception when invalid_authorization_specification then perform public.test_assert_dev(true, 'a revoked token stops working');
end $$;
do $$ begin
  for i in 1..5 loop perform public.create_device_connection('d' || i); end loop;
  perform public.create_device_connection('six');
  raise exception 'ASSERTION FAILED: a sixth connection was allowed';
exception when others then
  if sqlerrm like 'ASSERTION FAILED%' then raise; end if;
  perform public.test_assert_dev(true, 'at most five active connections');
end $$;
reset role;
drop function public.test_assert_dev(boolean, text);
