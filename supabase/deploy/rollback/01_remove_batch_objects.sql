-- ===========================================================================
-- ROLLBACK PART 1 of 2 — remove every object the 7-file batch created.
--
-- Never run on its own. scripts/deploy/levi-os-deploy.ps1 -Step BuildRollback
-- concatenates this file with the filtered restore of the verified pre-batch
-- dump, and -Step Rollback runs the result as ONE transaction: if anything
-- fails, nothing changes.
--
-- The list is the catalog difference "after batch minus audited state",
-- measured by the rehearsal (runbook §5.3). No CASCADE anywhere: an object that
-- depends on these and is not listed (something created after the deployment)
-- makes the transaction fail instead of being dropped silently.
-- The pre-batch tables (profiles, quests, quest_steps, xp_ledger), their
-- functions, policies and triggers, and the xp_source enum are then dropped and
-- recreated from the dump by part 2, which also removes the 'achievement' value.
-- ===========================================================================

-- Views
drop view if exists public.action_history;
drop view if exists public.xp_by_source;
drop view if exists public.focus_session_log;
drop view if exists public.level_history;
drop view if exists public.player_stats;

-- Tables (children before parents; the action_log sequence goes with its table)
drop table if exists public.action_log;
drop table if exists public.focus_sessions;
drop table if exists public.player_achievements;
drop table if exists public.achievements;
drop table if exists public.habit_logs;
drop table if exists public.habits;
drop table if exists public.daily_missions;

-- Triggers the batch put on pre-existing tables
drop trigger if exists profiles_log_time_zone on public.profiles;
drop trigger if exists xp_ledger_validate_adjustment on public.xp_ledger;

-- Functions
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

-- Types
drop type if exists public.mission_status;

-- Columns the batch added to pre-existing tables
alter table public.profiles drop column if exists time_zone;
alter table public.xp_ledger drop column if exists reversal_of;
