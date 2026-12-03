-- ===========================================================================
-- Supabase advisor follow-ups (2026-12-03). Changes no row and no behaviour.
--   * a fixed search_path on the four functions that did not set one
--     (they already use fully-qualified names);
--   * indexes for foreign keys that had none. xp_ledger.reversal_of is read on
--     every mission and habit correction.
-- ===========================================================================
alter function public.xp_for_level(integer) set search_path = '';
alter function public.level_for_xp(bigint) set search_path = '';
alter function public.habit_summary(date) set search_path = '';
alter function public.deterministic_uuid(text) set search_path = '';

create index if not exists xp_ledger_reversal_of_idx on public.xp_ledger (reversal_of) where reversal_of is not null;
create index if not exists focus_sessions_mission_idx on public.focus_sessions (mission_id) where mission_id is not null;
create index if not exists side_quests_linked_quest_idx on public.side_quests (linked_quest_id) where linked_quest_id is not null;
create index if not exists player_achievements_achievement_idx on public.player_achievements (achievement_id);
