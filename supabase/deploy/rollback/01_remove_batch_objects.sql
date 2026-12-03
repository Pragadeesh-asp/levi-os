-- ===========================================================================
-- ROLLBACK PART 1 of 2 — remove the LEVI Leveling footprint so part 2 (the verified
-- pre-batch dump) can recreate it exactly.
--
-- Never run on its own. scripts/deploy/levi-os-deploy.ps1 -Step BuildRollback
-- concatenates this file with the filtered restore of the dump, and
-- -Step Rollback runs the result as ONE transaction: if anything fails,
-- nothing changes.
--
-- Why the whole footprint and not only the batch's new objects: the
-- reconciliation REPLACES policies and triggers under new names, and those
-- survive a name-based restore (rehearsed on the live replica 2026-11-29:
-- "cannot drop table public.quests because other objects depend on it").
-- Dropping the four core tables here (their data is in the dump) removes every
-- policy, trigger and constraint on them, whatever generation they are.
--
-- Kept: handle_new_user() (the auth.users trigger depends on it; the batch does
-- not change it) and everything that is not LEVI Leveling (e.g. Sunshine Home's sh_*).
-- No CASCADE anywhere: anything else that depends on these objects makes the
-- whole transaction fail instead of being dropped silently.
-- ===========================================================================

-- Views
drop view if exists public.action_history;
drop view if exists public.xp_by_source;
drop view if exists public.focus_session_log;
drop view if exists public.level_history;
drop view if exists public.player_stats;
drop view if exists public.quest_progress;

-- Tables added by the batch (children before parents)
drop table if exists public.ai_runs;
drop table if exists public.side_quests;
drop table if exists public.ai_preferences;
drop table if exists public.action_log;
drop table if exists public.focus_sessions;
drop table if exists public.player_achievements;
drop table if exists public.achievements;
drop table if exists public.habit_logs;
drop table if exists public.habits;
drop table if exists public.daily_missions;

-- The four core tables (restored with their rows by part 2)
drop table if exists public.quest_steps;
drop table if exists public.xp_ledger;
drop table if exists public.quests;
drop table if exists public.profiles;

-- Functions added by the batch
drop function if exists public.adjust_xp(uuid, integer, text);
drop function if exists public.analytics_range(date, date, text);
drop function if exists public.assert_action_log_immutable();
drop function if exists public.assert_focus_mission_owned();
drop function if exists public.assert_mission_quest_owned();
drop function if exists public.assert_records_with_xp_not_deleted();
drop function if exists public.award_xp(uuid, public.xp_source, uuid, integer, text);
drop function if exists public.create_mission(date, text, text, integer, text, uuid, text);
drop function if exists public.day_summary(date, text);
drop function if exists public.deterministic_uuid(text);
drop function if exists public.end_focus_session(uuid, boolean);
drop function if exists public.focus_summary(date, text);
drop function if exists public.habit_summary(date);
drop function if exists public.level_for_xp(bigint);
drop function if exists public.log_habit(uuid, date, boolean, text);
drop function if exists public.record_habit_action();
drop function if exists public.record_habit_log_action();
drop function if exists public.record_mission_action();
drop function if exists public.record_time_zone_change();
drop function if exists public.reopen_mission(uuid);
drop function if exists public.reorder_missions(date, uuid[]);
drop function if exists public.set_mission_status(uuid, public.mission_status, text);
drop function if exists public.set_time_zone(text);
drop function if exists public.start_focus_session(text, uuid);
drop function if exists public.sync_achievements();
drop function if exists public.validate_xp_adjustment();
drop function if exists public.xp_for_level(integer);

-- Quest-core functions the reconciliation creates or replaces (part 2 recreates
-- whichever of them the backup contained, with the backed-up bodies)
drop function if exists public.assert_step_on_subquest();
drop function if exists public.lock_quest_for_step_write();
drop function if exists public.assert_quest_identity_immutable();
drop function if exists public.quest_has_completion_xp(uuid);
drop function if exists public.assert_awarded_quests_not_deleted();
drop function if exists public.assert_awarded_quest_structure_frozen();
drop function if exists public.maybe_award_after_incomplete_step_removed();
drop function if exists public.assert_xp_ledger_immutable();

-- AI side quests (file 8)
drop function if exists public.set_ai_preferences(text[], text, boolean, integer);
drop function if exists public.record_ai_run(text, text, boolean, text);
drop function if exists public.offer_side_quests(jsonb, text);
drop function if exists public.accept_side_quest(uuid);
drop function if exists public.decline_side_quest(uuid);
drop function if exists public.complete_side_quest(uuid, text);
drop function if exists public.touch_side_quest();
drop function if exists public.player_local_today(uuid);
drop function if exists public.player_time_zone(uuid);

-- Types added by the batch
drop type if exists public.side_quest_status;
drop type if exists public.mission_status;
