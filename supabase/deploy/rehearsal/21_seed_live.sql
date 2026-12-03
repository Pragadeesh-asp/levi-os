-- ===========================================================================
-- REHEARSAL ONLY. Seed for the live-replica scenario. Same rows as 20_seed.sql,
-- but completed steps and their awards are written directly as the superuser:
-- on the live schema (2026-11-29) complete_quest_step fails with
--   ERROR: column reference "completed_at" is ambiguous
-- (its RETURNS TABLE column shadows the table column), so the v1 RPC cannot
-- produce completions there. Quests are still created through RLS as `authenticated`.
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
  ('a2000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000004', 'Read pages 1-30', 0);

-- The v1 RPC is broken on this schema; prove it, then write the completed rows directly.
do $$
begin
  perform * from public.complete_quest_step('a2000000-0000-4000-8000-000000000003', 'note', 'x');
  raise exception 'expected the live complete_quest_step to fail';
exception when ambiguous_column then
  raise notice 'confirmed - live complete_quest_step fails: %', sqlerrm;
end $$;
reset role;

insert into public.quest_steps (id, quest_id, title, position, completed_at, evidence_type, evidence_value) values
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', 'Write it', 0, now() - interval '2 days', 'note', 'Runbook drafted'),
  ('a2000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000002', 'Rehearse it', 1, now() - interval '1 day', 'url', 'https://example.test/rehearsal');
insert into public.xp_ledger (user_id, source, source_id, amount, note) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'quest_completion', 'a1000000-0000-4000-8000-000000000002', 250, 'Awarded from computed quest completion'),
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'quest_completion', 'a1000000-0000-4000-8000-000000000001', 1000, 'Awarded from computed quest completion');

set role authenticated;
set request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-00000000000b';
insert into public.quests (id, title, kind) values ('b1000000-0000-4000-8000-000000000001', 'Learn Rust', 'main');
reset role;
reset request.jwt.claim.sub;
