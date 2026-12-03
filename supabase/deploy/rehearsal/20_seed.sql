-- ===========================================================================
-- REHEARSAL ONLY. Representative data in the audited (pre-batch) state,
-- written through the same paths the v1 app uses: RLS as `authenticated`
-- and the complete_quest_step RPC. Run as the sandbox superuser.
--   user A: a main quest whose only subquest is fully completed (+250, +1000),
--           plus an unawarded quest with an open step
--   user B: one open quest
-- ===========================================================================
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'rehearsal-a@example.test'),
  ('bbbbbbbb-0000-4000-8000-00000000000b', 'rehearsal-b@example.test');

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-00000000000a';

insert into public.quests (id, title, kind) values
  ('a1000000-0000-4000-8000-000000000001', 'Ship LEVI Leveling v1', 'main'),
  ('a1000000-0000-4000-8000-000000000003', 'Read two chapters', 'main');
insert into public.quests (id, title, kind, parent_quest_id) values
  ('a1000000-0000-4000-8000-000000000002', 'Finish the deploy runbook', 'subquest', 'a1000000-0000-4000-8000-000000000001'),
  ('a1000000-0000-4000-8000-000000000004', 'Chapter one', 'subquest', 'a1000000-0000-4000-8000-000000000003');
insert into public.quest_steps (id, quest_id, title, position) values
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', 'Write it', 0),
  ('a2000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000002', 'Rehearse it', 1),
  ('a2000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000004', 'Read pages 1-30', 0);

select * from public.complete_quest_step('a2000000-0000-4000-8000-000000000001', 'note', 'Runbook drafted');
select * from public.complete_quest_step('a2000000-0000-4000-8000-000000000002', 'url', 'https://example.test/rehearsal');

set request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-00000000000b';
insert into public.quests (id, title, kind) values ('b1000000-0000-4000-8000-000000000001', 'Learn Rust', 'main');

reset role;
reset request.jwt.claim.sub;
