-- ===========================================================================
-- AI side quests (migration 20261129120000). Self-contained; runs as postgres
-- and switches into `authenticated` / `anon` like the other suites.
-- The AI's output is untrusted: these assertions prove the database, not the
-- prompt, enforces the limits.
-- ===========================================================================
\set ON_ERROR_STOP on

create or replace function public.test_assert_ai(p_ok boolean, p_label text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'ASSERTION FAILED: %', p_label; end if;
  raise notice 'ok - %', p_label;
end $$;
grant execute on function public.test_assert_ai(boolean, text) to authenticated, anon;

insert into auth.users (id, email) values
  ('77777777-7777-7777-7777-777777777777', 'ai-a@example.test'),
  ('88888888-8888-8888-8888-888888888888', 'ai-b@example.test')
on conflict (id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', false);

-- Preferences
select public.set_ai_preferences(array['  rust ', 'piano', 'rust', ''], 'Engineer who wants to read more', true, 3);
select public.test_assert_ai((select interests from public.ai_preferences) = array['piano', 'rust'],
  'interests are trimmed, de-duplicated and blanks dropped');
do $$ begin
  perform public.set_ai_preferences(array[repeat('x', 41)], null, true, 3);
  raise exception 'ASSERTION FAILED: a 41-character interest was accepted';
exception when others then
  if sqlerrm like 'ASSERTION FAILED%' then raise; end if;
  perform public.test_assert_ai(true, 'an interest over 40 characters is refused');
end $$;
do $$ begin
  perform public.set_ai_preferences('{}', null, true, 9);
  raise exception 'ASSERTION FAILED: 9 side quests per day was accepted';
exception when others then
  if sqlerrm like 'ASSERTION FAILED%' then raise; end if;
  perform public.test_assert_ai(true, 'side quests per day is limited to 1..5');
end $$;

-- Offers: untrusted AI fields are clamped; reward comes from difficulty, not the AI
select public.test_assert_ai(public.offer_side_quests(
  '[{"title":"Play a scale for 10 minutes","description":"C major, hands together, slowly.","reason":"You listed piano","category":"music","difficulty":"easy","estimate_minutes":10,"xp_reward":99999},
    {"title":"Write a tiny Rust CLI","description":"Parse one argument and print it.","category":"coding","difficulty":"hard","estimate_minutes":999},
    {"title":"Walk outside","description":"20 minutes, no phone.","difficulty":"nonsense"}]'::jsonb, 'auto') = 3,
  'three offers are stored');
select public.test_assert_ai((select xp_reward from public.side_quests where title like 'Play a scale%') = 30,
  'an easy quest pays 30 XP whatever reward the AI asked for');
select public.test_assert_ai((select xp_reward from public.side_quests where title like 'Write a tiny%') = 120
  and (select estimate_minutes from public.side_quests where title like 'Write a tiny%') = 240,
  'a hard quest pays 120 XP and the estimate is clamped to 240 minutes');
select public.test_assert_ai((select difficulty from public.side_quests where title = 'Walk outside') = 'medium',
  'an unknown difficulty becomes medium');
select public.test_assert_ai(public.offer_side_quests(
  '[{"title":"a","description":"a"},{"title":"b","description":"b"},{"title":"c","description":"c"}]'::jsonb, 'auto') = 2,
  'offers are capped at 5 per local day');
do $$ begin
  perform public.offer_side_quests('[]'::jsonb, 'auto');
  raise exception 'ASSERTION FAILED: an empty offer list was accepted';
exception when others then
  if sqlerrm like 'ASSERTION FAILED%' then raise; end if;
  perform public.test_assert_ai(true, 'an empty offer list is refused');
end $$;

-- No direct writes
do $$ begin
  insert into public.side_quests (title, description, category, difficulty, xp_reward, offered_on, expires_on)
  values ('cheat', 'cheat', 'x', 'easy', 150, current_date, current_date);
  raise exception 'ASSERTION FAILED: a client inserted a side quest directly';
exception when insufficient_privilege then
  perform public.test_assert_ai(true, 'clients cannot insert side quests directly');
end $$;
do $$ begin
  update public.side_quests set xp_reward = 150;
  raise exception 'ASSERTION FAILED: a client updated a reward';
exception when insufficient_privilege then
  perform public.test_assert_ai(true, 'clients cannot change rewards directly');
end $$;

-- Decisions and completion
select id as scale_id from public.side_quests where title like 'Play a scale%' \gset
select id as walk_id from public.side_quests where title = 'Walk outside' \gset
select public.accept_side_quest(:'scale_id');
select public.test_assert_ai((select status::text from public.side_quests where id = :'scale_id') = 'accepted', 'a side quest can be accepted');
do $$ begin
  perform public.complete_side_quest((select id from public.side_quests where title like 'Play a scale%'), '   ');
  raise exception 'ASSERTION FAILED: completion without evidence was accepted';
exception when others then
  if sqlerrm like 'ASSERTION FAILED%' then raise; end if;
  perform public.test_assert_ai(true, 'completing needs evidence');
end $$;
select public.test_assert_ai(public.complete_side_quest(:'scale_id', 'Played it twice') = 30, 'completing pays the reward');
select public.test_assert_ai(public.complete_side_quest(:'scale_id', 'Again') = 0, 'completing twice pays nothing more');
select public.test_assert_ai(
  (select count(*) from public.xp_ledger where source = 'bonus' and source_id = :'scale_id') = 1
  and (select total_xp from public.player_stats) = 30,
  'exactly one ledger row; player stats include the side quest XP');
select public.decline_side_quest(:'walk_id');
do $$ begin
  perform public.complete_side_quest((select id from public.side_quests where title = 'Walk outside'), 'did it');
  raise exception 'ASSERTION FAILED: a declined side quest was completed';
exception when others then
  if sqlerrm like 'ASSERTION FAILED%' then raise; end if;
  perform public.test_assert_ai(true, 'a declined side quest cannot be completed');
end $$;

-- AI run log
select public.record_ai_run('side_quests', 'auto', true, null);
select public.test_assert_ai((select count(*) from public.ai_runs) = 1, 'an AI run is recorded');
do $$ begin
  for i in 1..19 loop perform public.record_ai_run('day_plan', 'auto', true, null); end loop;
  perform public.record_ai_run('day_plan', 'auto', true, null);
  raise exception 'ASSERTION FAILED: a 21st AI run was allowed';
exception when others then
  if sqlerrm like 'ASSERTION FAILED%' then raise; end if;
  perform public.test_assert_ai(true, 'AI runs are limited to 20 per local day');
end $$;

-- Isolation
select set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
select public.test_assert_ai((select count(*) from public.side_quests) = 0 and (select count(*) from public.ai_runs) = 0
  and (select count(*) from public.ai_preferences) = 0, 'another player sees none of it');
do $$ begin
  perform public.accept_side_quest((select id from public.side_quests limit 1));
  raise exception 'ASSERTION FAILED';
exception when others then
  if sqlerrm like 'ASSERTION FAILED%' then raise; end if;
  perform public.test_assert_ai(true, 'another player cannot act on them');
end $$;

set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform public.offer_side_quests('[{"title":"x","description":"x"}]'::jsonb, 'auto');
  raise exception 'ASSERTION FAILED: anon offered side quests';
exception when insufficient_privilege then
  perform public.test_assert_ai(true, 'anon cannot call the AI functions');
end $$;

reset role;
drop function public.test_assert_ai(boolean, text);
