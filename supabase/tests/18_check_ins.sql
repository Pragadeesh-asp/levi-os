-- Check-ins (migration 20261215120000).
\set ON_ERROR_STOP on
create or replace function public.test_ok(p_ok boolean, p_label text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'ASSERTION FAILED: %', p_label; end if;
  raise notice 'ok - %', p_label;
end $$;
create or replace function public.test_refused(p_sql text, p_like text, p_label text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not ilike p_like then raise exception 'ASSERTION FAILED: % (got: %)', p_label, sqlerrm; end if;
    raise notice 'ok - %', p_label;
    return;
  end;
  raise exception 'ASSERTION FAILED: % (it was allowed)', p_label;
end $$;
grant execute on function public.test_ok(boolean, text), public.test_refused(text, text, text) to authenticated, anon;

insert into auth.users (id, email) values
  ('99999999-9999-4999-8999-999999999991', 'checkin-a@example.test'),
  ('99999999-9999-4999-8999-999999999992', 'checkin-b@example.test') on conflict (id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999991', false);
insert into public.check_ins (kind, entry_date, bed_minute, wake_minute, minutes, quality) values ('sleep', current_date, 60, 480, 420, 3);
insert into public.check_ins (kind, entry_date, activity, meters) values ('move', current_date, 'walk', 3000) returning id as walk \gset
insert into public.check_ins (kind, entry_date, part, score, reasons) values ('feel', current_date, 'mind', 2, array['sleep']), ('feel', current_date, 'body', -1, '{}');
insert into public.check_ins (kind, entry_date, note) values ('did', current_date, 'cleaned my room');
select public.test_ok((select count(*) = 5 from public.check_ins), 'every kind of check-in is saved');
select public.test_ok((select coalesce(sum(amount), 0) = 0 from public.xp_ledger), 'check-ins never earn XP');
select public.test_refused($q$insert into public.check_ins (kind, entry_date, minutes) values ('sleep', current_date, 300)$q$, '%duplicate%', 'a day has one sleep');
select public.test_refused($q$insert into public.check_ins (kind, entry_date) values ('move', current_date)$q$, '%check%', 'a move needs an activity');
select public.test_refused($q$insert into public.check_ins (kind, entry_date, part, score) values ('feel', current_date, 'mind', 4)$q$, '%check%', 'a feeling is between -3 and 3');
select public.test_refused($q$insert into public.check_ins (kind, entry_date, part, score, meters) values ('feel', current_date, 'mind', 1, 5)$q$, '%check%', 'a feeling has no distance');
select public.test_refused($q$update public.check_ins set score = 3$q$, '%permission denied%', 'what was said is not rewritten');
update public.check_ins set reasons = array['work'] where part = 'body';
select public.test_ok((select reasons = array['work'] from public.check_ins where part = 'body'), 'reasons can be added to a feeling');

select public.create_mission(current_date, 'Finish my resume') as goal \gset
insert into public.check_ins (kind, entry_date, mission_id) values ('goal', current_date, :'goal');
select public.test_ok((select count(*) = 1 from public.check_ins where kind = 'goal'), 'the main goal is a mission');
insert into public.levi_settings (style, tease) values ('roast', 2);
select public.test_ok((select not ai_help from public.levi_settings), 'AI help starts off');
select public.test_refused($q$update public.levi_settings set style = 'rude'$q$, '%check%', 'only known ways of speaking');

select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999992', false);
select public.test_ok((select count(*) = 0 from public.check_ins) and (select count(*) = 0 from public.levi_settings), 'another player sees nothing');
select public.test_refused(format($q$insert into public.check_ins (kind, entry_date, mission_id) values ('goal', current_date, %L)$q$, :'goal'), '%does not exist%', 'and cannot use someone else''s mission');
select public.test_refused($q$insert into public.check_ins (user_id, kind, entry_date, note) values ('99999999-9999-4999-8999-999999999991', 'did', current_date, 'x')$q$, '%row-level security%', 'or write for them');
delete from public.check_ins;
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999991', false);
select public.test_ok((select count(*) = 6 from public.check_ins), 'or delete their check-ins');
delete from public.check_ins where id = :'walk';
select public.test_ok((select count(*) = 5 from public.check_ins), 'the player can take one back');
delete from public.daily_missions where id = :'goal';
select public.test_ok((select count(*) = 0 from public.check_ins where kind = 'goal'), 'removing the mission removes the goal');
reset role;
set role anon;
select public.test_refused('select * from public.check_ins', '%permission denied%', 'anon cannot read check-ins');
select public.test_refused('select * from public.levi_settings', '%permission denied%', 'anon cannot read settings');
reset role;
drop function public.test_ok(boolean, text);
drop function public.test_refused(text, text, text);
