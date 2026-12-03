-- ===========================================================================
-- ROLLBACK for the LIVE project (2026-11-29), used when no pg_dump exists:
-- part 1 removes the LEVI Leveling footprint, part 2 rebuilds the exact pre-batch live
-- schema (from the read-only catalog capture in rehearsal/10_live_replica_20261129.sql)
-- without touching handle_new_user() or the auth.users trigger, and the enum types
-- are kept (so 'achievement' stays in xp_source: harmless, nothing uses it then).
-- The pre-batch DATA (one profile row) is appended at run time from the backup kept
-- outside the repository. Run everything as ONE transaction.
-- ===========================================================================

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

-- ---- part 2: pre-batch live schema ----
create table public.profiles (id uuid not null, display_name text, created_at timestamp with time zone not null default now(), updated_at timestamp with time zone not null default now());
create table public.quests (id uuid not null default gen_random_uuid(), user_id uuid not null default auth.uid(), parent_quest_id uuid, title text not null, kind public.quest_kind not null default 'main'::public.quest_kind, due_date date, created_at timestamp with time zone not null default now(), updated_at timestamp with time zone not null default now());
create table public.quest_steps (id uuid not null default gen_random_uuid(), quest_id uuid not null, title text not null, "position" integer not null, completed_at timestamp with time zone, evidence_type public.evidence_type, evidence_value text, created_at timestamp with time zone not null default now(), updated_at timestamp with time zone not null default now());
create table public.xp_ledger (id uuid not null default gen_random_uuid(), user_id uuid not null default auth.uid(), source public.xp_source not null, source_id uuid not null, amount integer not null, note text, awarded_at timestamp with time zone not null default now());

alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table public.quest_steps add constraint quest_steps_pkey PRIMARY KEY (id);
alter table public.quests add constraint quests_pkey PRIMARY KEY (id);
alter table public.xp_ledger add constraint xp_ledger_pkey PRIMARY KEY (id);
alter table public.quest_steps add constraint quest_steps_quest_id_position_key UNIQUE (quest_id, "position");
alter table public.xp_ledger add constraint xp_ledger_user_id_source_source_id_key UNIQUE (user_id, source, source_id);
alter table public.quest_steps add constraint quest_steps_check CHECK ((((completed_at IS NULL) AND (evidence_type IS NULL) AND (evidence_value IS NULL)) OR ((completed_at IS NOT NULL) AND (evidence_type IS NOT NULL) AND (char_length(TRIM(BOTH FROM COALESCE(evidence_value, ''::text))) > 0))));
alter table public.quest_steps add constraint quest_steps_position_check CHECK (("position" >= 0));
alter table public.quest_steps add constraint quest_steps_title_check CHECK (((char_length(TRIM(BOTH FROM title)) >= 1) AND (char_length(TRIM(BOTH FROM title)) <= 240)));
alter table public.quests add constraint quests_check CHECK ((((kind = 'main'::public.quest_kind) AND (parent_quest_id IS NULL)) OR ((kind = 'subquest'::public.quest_kind) AND (parent_quest_id IS NOT NULL))));
alter table public.quests add constraint quests_title_check CHECK (((char_length(TRIM(BOTH FROM title)) >= 1) AND (char_length(TRIM(BOTH FROM title)) <= 160)));
alter table public.xp_ledger add constraint xp_ledger_amount_check CHECK (((amount > 0) AND (amount <= 10000)));
alter table public.profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.quest_steps add constraint quest_steps_quest_id_fkey FOREIGN KEY (quest_id) REFERENCES public.quests(id) ON DELETE CASCADE;
alter table public.quests add constraint quests_parent_quest_id_fkey FOREIGN KEY (parent_quest_id) REFERENCES public.quests(id) ON DELETE CASCADE;
alter table public.quests add constraint quests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.xp_ledger add constraint xp_ledger_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX xp_ledger_user_awarded_idx ON public.xp_ledger USING btree (user_id, awarded_at DESC);
CREATE INDEX quest_steps_quest_id_idx ON public.quest_steps USING btree (quest_id);
CREATE INDEX quests_parent_quest_id_idx ON public.quests USING btree (parent_quest_id);
CREATE INDEX quests_user_id_idx ON public.quests USING btree (user_id);

CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$ begin new.updated_at = now(); return new; end; $function$;

CREATE OR REPLACE FUNCTION public.assert_quest_parent_is_owned()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if new.parent_quest_id is not null and not exists (
    select 1 from public.quests parent
    where parent.id = new.parent_quest_id
      and parent.user_id = new.user_id
      and parent.kind = 'main'
  ) then
    raise exception 'A subquest must belong to one of the user''s main quests';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.award_completed_quest_xp(p_quest_id uuid, p_user_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  v_kind public.quest_kind;
  v_parent_id uuid;
  v_amount integer;
  v_inserted integer;
  v_awarded boolean := false;
begin
  select kind, parent_quest_id into v_kind, v_parent_id
  from public.quests where id = p_quest_id and user_id = p_user_id;
  if not found then return false; end if;

  if v_kind = 'subquest' then
    if not exists (select 1 from public.quest_steps where quest_id = p_quest_id)
      or exists (select 1 from public.quest_steps where quest_id = p_quest_id and completed_at is null) then return false; end if;
    v_amount := 250;
  else
    if not exists (select 1 from public.quests where parent_quest_id = p_quest_id)
      or exists (
        select 1 from public.quests child
        where child.parent_quest_id = p_quest_id
          and (not exists (select 1 from public.quest_steps where quest_id = child.id)
            or exists (select 1 from public.quest_steps where quest_id = child.id and completed_at is null))
      ) then return false; end if;
    v_amount := 1000;
  end if;

  insert into public.xp_ledger (user_id, source, source_id, amount, note)
  values (p_user_id, 'quest_completion', p_quest_id, v_amount, 'Awarded from computed quest completion')
  on conflict (user_id, source, source_id) do nothing;
  get diagnostics v_inserted = row_count;
  v_awarded := v_inserted > 0;
  return v_awarded;
end;
$function$;

CREATE OR REPLACE FUNCTION public.complete_quest_step(p_step_id uuid, p_evidence_type public.evidence_type, p_evidence_value text)
 RETURNS TABLE(step_id uuid, completed_at timestamp with time zone, xp_awarded boolean)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_quest_id uuid;
  v_parent_quest_id uuid;
  v_completed_at timestamptz;
  v_xp_awarded boolean := false;
begin
  if v_user_id is null then raise exception 'Authentication is required'; end if;
  if p_evidence_value is null or char_length(trim(p_evidence_value)) = 0 then raise exception 'Completion requires evidence'; end if;

  select s.quest_id, s.completed_at, q.parent_quest_id into v_quest_id, v_completed_at, v_parent_quest_id
  from public.quest_steps s join public.quests q on q.id = s.quest_id
  where s.id = p_step_id and q.user_id = v_user_id for update of s;
  if not found then raise exception 'Quest step not found'; end if;

  if v_completed_at is null then
    update public.quest_steps set completed_at = now(), evidence_type = p_evidence_type, evidence_value = trim(p_evidence_value)
    where id = p_step_id returning completed_at into v_completed_at;
  end if;
  v_xp_awarded := public.award_completed_quest_xp(v_quest_id, v_user_id);
  if v_parent_quest_id is not null then
    v_xp_awarded := public.award_completed_quest_xp(v_parent_quest_id, v_user_id) or v_xp_awarded;
  end if;
  return query select p_step_id, v_completed_at, v_xp_awarded;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prevent_rewarded_quest_delete()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
begin
  if exists (
    select 1
    from public.xp_ledger
    where user_id = old.user_id
      and source = 'quest_completion'::public.xp_source
      and source_id = old.id
  ) then
    raise exception 'A quest with awarded XP cannot be deleted';
  end if;
  return old;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prevent_step_insert_after_reward()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
begin
  if exists (
    select 1
    from public.xp_ledger
    where user_id = (select auth.uid())
      and source = 'quest_completion'::public.xp_source
      and source_id = new.quest_id
  ) then
    raise exception 'A rewarded quest cannot receive new steps';
  end if;
  return new;
end;
$function$;

create view public.quest_progress with (security_invoker=true) as
 WITH step_counts AS (
         SELECT q.id AS quest_id,
            (count(s.id))::integer AS total_steps,
            (count(s.id) FILTER (WHERE (s.completed_at IS NOT NULL)))::integer AS completed_steps
           FROM (public.quests q
             LEFT JOIN public.quest_steps s ON ((s.quest_id = q.id)))
          GROUP BY q.id
        ), computed AS (
         SELECT q.id, q.user_id, q.parent_quest_id, q.title, q.kind, q.due_date, q.created_at, q.updated_at,
                CASE
                    WHEN (q.kind = 'subquest'::public.quest_kind) THEN
                    CASE
                        WHEN (sc.total_steps = 0) THEN 0
                        ELSE (round((((sc.completed_steps)::numeric / (sc.total_steps)::numeric) * (100)::numeric)))::integer
                    END
                    ELSE COALESCE(( SELECT (round(avg(
                            CASE
                                WHEN (child_steps.total_steps = 0) THEN (0)::numeric
                                ELSE (((child_steps.completed_steps)::numeric / (child_steps.total_steps)::numeric) * (100)::numeric)
                            END)))::integer AS round
                       FROM (public.quests child
                         JOIN step_counts child_steps ON ((child_steps.quest_id = child.id)))
                      WHERE (child.parent_quest_id = q.id)), 0)
                END AS progress_percent
           FROM (public.quests q
             JOIN step_counts sc ON ((sc.quest_id = q.id)))
        )
 SELECT id, user_id, parent_quest_id, title, kind, due_date, created_at, updated_at, progress_percent,
        CASE
            WHEN (progress_percent = 0) THEN 'not_started'::text
            WHEN (progress_percent = 100) THEN 'done'::text
            ELSE 'in_progress'::text
        END AS status
   FROM computed;

alter table public.quests enable row level security;
alter table public.quest_steps enable row level security;
alter table public.xp_ledger enable row level security;
alter table public.profiles enable row level security;

create policy "steps are readable on owned quests" on public.quest_steps as PERMISSIVE for SELECT to authenticated using ((EXISTS ( SELECT 1
   FROM public.quests q
  WHERE ((q.id = quest_steps.quest_id) AND (q.user_id = ( SELECT auth.uid() AS uid))))));
create policy "steps can be created on owned quests" on public.quest_steps as PERMISSIVE for INSERT to authenticated with check ((EXISTS ( SELECT 1
   FROM public.quests q
  WHERE ((q.id = quest_steps.quest_id) AND (q.user_id = ( SELECT auth.uid() AS uid))))));
create policy "quests are private" on public.quests as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "profiles select own" on public.profiles as PERMISSIVE for SELECT to authenticated using ((( SELECT auth.uid() AS uid) = id));
create policy "profiles update own" on public.profiles as PERMISSIVE for UPDATE to authenticated using ((( SELECT auth.uid() AS uid) = id)) with check ((( SELECT auth.uid() AS uid) = id));
create policy "xp ledger is private" on public.xp_ledger as PERMISSIVE for SELECT to authenticated using ((( SELECT auth.uid() AS uid) = user_id));

CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER quests_set_updated_at BEFORE UPDATE ON public.quests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER quest_steps_set_updated_at BEFORE UPDATE ON public.quest_steps FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER quests_verify_parent_owner BEFORE INSERT OR UPDATE OF parent_quest_id, user_id ON public.quests FOR EACH ROW EXECUTE FUNCTION public.assert_quest_parent_is_owned();
CREATE TRIGGER quests_prevent_rewarded_delete BEFORE DELETE ON public.quests FOR EACH ROW EXECUTE FUNCTION public.prevent_rewarded_quest_delete();
CREATE TRIGGER quest_steps_prevent_insert_after_reward BEFORE INSERT ON public.quest_steps FOR EACH ROW EXECUTE FUNCTION public.prevent_step_insert_after_reward();

-- Table and column ACLs exactly as live (defaults above already limit to postgres/service_role).
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select, insert, delete on public.quests to authenticated;
grant update (title, due_date) on public.quests to authenticated;
grant select, insert on public.quest_steps to authenticated;
grant select on public.xp_ledger to authenticated;
grant select on public.quest_progress to authenticated;
-- Function ACLs as live: postgres and service_role only (no PUBLIC — schema-level
-- default privileges cannot remove PUBLIC's built-in EXECUTE, so it is revoked
-- explicitly), plus authenticated on complete_quest_step.
revoke all on function public.set_updated_at(), public.handle_new_user(), public.assert_quest_parent_is_owned(),
  public.award_completed_quest_xp(uuid, uuid), public.complete_quest_step(uuid, public.evidence_type, text),
  public.prevent_rewarded_quest_delete(), public.prevent_step_insert_after_reward()
  from public, anon, authenticated;
grant execute on function public.complete_quest_step(uuid, public.evidence_type, text) to authenticated;
