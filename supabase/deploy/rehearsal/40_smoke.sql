-- ===========================================================================
-- REHEARSAL ONLY. Database-level version of the runbook §9.2 smoke tests,
-- run after the batch against the seeded pre-batch data. Run as the sandbox
-- superuser; every check runs as `authenticated` (users A/B) or `anon`.
-- ===========================================================================
\set ON_ERROR_STOP on
\set a '''aaaaaaaa-0000-4000-8000-00000000000a'''
\set b '''bbbbbbbb-0000-4000-8000-00000000000b'''

create function pg_temp.ok(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'SMOKE FAILED: %', p_label; end if;
  raise notice 'ok - %', p_label;
end $$;

-- ------------------------------------------------------------------ user A
set role authenticated;
select set_config('request.jwt.claim.sub', :a, false);

select pg_temp.ok((select total_xp from public.player_stats) = 1250, 'pre-batch XP is preserved (250 + 1000)');
select pg_temp.ok((select count(*) from public.quest_progress) = 4 and not exists (select 1 from public.quest_progress where user_id <> :a),
  'quest_progress shows only the owner''s 4 quests');
select pg_temp.ok((select time_zone from public.profiles where id = :a) = 'UTC', 'existing profile got time_zone UTC');

select public.create_mission(current_date, 'Rehearsal mission') as mission_id \gset
select public.set_mission_status(:'mission_id', 'completed');
select pg_temp.ok((select total_xp from public.player_stats) = 1300, 'completing a mission awards +50');
select public.reopen_mission(:'mission_id');
select pg_temp.ok((select total_xp from public.player_stats) = 1250, 'reopening removes the 50 (adjustment allowed by the new amount check)');
select public.set_mission_status(:'mission_id', 'completed');
select pg_temp.ok((select total_xp from public.player_stats) = 1300, 're-completing gives +50, never +100');

insert into public.habits (name, category) values ('Rehearse', 'focus') returning id as habit_id \gset
select * from public.log_habit(:'habit_id', current_date, true);
select pg_temp.ok((select total_xp from public.player_stats) = 1320, 'logging a habit awards +20');
select * from public.log_habit(:'habit_id', current_date, false);
select * from public.log_habit(:'habit_id', current_date, true);
select pg_temp.ok((select total_xp from public.player_stats) = 1320, 'undo then log again nets +20');

select * from public.complete_quest_step('a2000000-0000-4000-8000-000000000003', 'note', 'Pages read');
select pg_temp.ok((select total_xp from public.player_stats) = 2570, 'a pre-batch quest completes after the batch: +250 and +1000');

select public.sync_achievements();
select count(*) as achievements_first from public.player_achievements \gset
select public.sync_achievements();
select pg_temp.ok((select count(*) from public.player_achievements) = :achievements_first and :achievements_first > 0,
  'achievements unlock once and never re-award');
select pg_temp.ok('achievement' = any (select source::text from public.xp_ledger), 'achievement XP uses the committed enum value');

select pg_temp.ok((select count(*) from public.day_summary(current_date, 'UTC')) = 1, 'day_summary answers (the original error)');
select pg_temp.ok((select count(*) from public.analytics_range(current_date - 6, current_date, 'UTC')) = 7, 'analytics_range gives 7 days');
select pg_temp.ok((select count(*) from public.focus_session_log) >= 0, 'focus_session_log is readable (the original error)');
select public.start_focus_session('Rehearsal focus', :'mission_id') as focus_id \gset
select public.end_focus_session(:'focus_id', true);
select pg_temp.ok((select count(*) from public.focus_sessions) = 1, 'a focus session starts and ends');
select pg_temp.ok((select count(*) from public.action_history) > 0, 'action history records the actions');

do $$
begin
  delete from public.quests where id = 'a1000000-0000-4000-8000-000000000001';
  raise exception 'SMOKE FAILED: an awarded quest was deleted';
exception when others then
  if sqlerrm like 'SMOKE FAILED%' then raise; end if;
  raise notice 'ok - deleting an awarded quest is refused (%)', sqlerrm;
end $$;

-- ------------------------------------------------------------------ user B
select set_config('request.jwt.claim.sub', :b, false);
select pg_temp.ok(
  (select count(*) from public.daily_missions) = 0 and (select count(*) from public.habits) = 0
  and (select count(*) from public.xp_ledger) = 0 and (select count(*) from public.action_history) = 0
  and (select count(*) from public.focus_sessions) = 0 and (select count(*) from public.quest_progress) = 1,
  'user B sees none of A''s missions, habits, XP, focus or history (only B''s own quest)');
do $$
begin
  perform public.reorder_missions(current_date, array[(select id from public.daily_missions limit 1)]);
exception when others then null;
end $$;
reset role;
select pg_temp.ok((select position from public.daily_missions where id = :'mission_id') is not null, 'B''s reorder attempt changed nothing it could see');
set role authenticated;
select set_config('request.jwt.claim.sub', :b, false);
select pg_temp.ok((select total_xp from public.player_stats) = 0, 'user B has 0 XP');

-- ------------------------------------------------------------------ anon
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
begin
  insert into public.xp_ledger (user_id, source, source_id, amount) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'bonus', gen_random_uuid(), 10);
  raise exception 'SMOKE FAILED: anon wrote to xp_ledger';
exception when others then
  if sqlerrm like 'SMOKE FAILED%' then raise; end if;
  raise notice 'ok - anon cannot write the ledger (%)', sqlerrm;
end $$;
do $$
declare v bigint;
begin
  begin
    select count(*) into v from public.daily_missions;
  exception when insufficient_privilege then v := 0;
  end;
  if v <> 0 then raise exception 'SMOKE FAILED: anon can read % missions', v; end if;
  raise notice 'ok - anon reads no missions';
end $$;
reset role;
select 'SMOKE PASSED' as result;
