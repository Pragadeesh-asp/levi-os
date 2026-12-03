-- ===========================================================================
-- LEVI Leveling deployment preflight (runbook §4, gate P9). READ-ONLY.
--
-- Run against the target BEFORE any migration of the 7-file batch. It reads
-- catalogs and counts rows; it creates, changes and deletes nothing. It turns
-- the runbook's stop conditions S3/S4 and assumptions A2/A4/A5/A9 into checks
-- that fail before anything is applied, instead of mid-deployment.
--
--   psql "<direct connection>" -X -v ON_ERROR_STOP=1 -f supabase/deploy/00_preflight.sql
--   (or paste the whole file into the Supabase SQL editor)
--
-- Result: a final row "PREFLIGHT PASSED", or an error listing every failure.
-- ===========================================================================
do $preflight$
declare
  failures text[] := '{}';
  v_count bigint;
  v_text text;
  r record;
begin
  -- Server version (informational; the batch has been verified on PG 17 and 18).
  raise notice 'info - server %', current_setting('server_version');
  raise notice 'info - running as %', current_user;

  -- 1. The audited quest core is present.
  foreach v_text in array array['public.profiles','public.quests','public.quest_steps','public.xp_ledger','public.quest_progress'] loop
    if to_regclass(v_text) is null then
      failures := failures || format('S3: %s does not exist (the target is not the audited post-phase-2 state)', v_text);
    end if;
  end loop;
  foreach v_text in array array['public.quest_kind','public.evidence_type','public.xp_source'] loop
    if to_regtype(v_text) is null then
      failures := failures || format('S3: type %s does not exist', v_text);
    end if;
  end loop;
  if array_length(failures, 1) is not null then
    raise exception E'PREFLIGHT FAILED (%):\n  - %', array_length(failures, 1), array_to_string(failures, E'\n  - ');
  end if;

  -- 2. Premise: the batch has never been applied (S3).
  foreach v_text in array array['public.daily_missions','public.habits','public.habit_logs','public.achievements',
                                'public.player_achievements','public.player_stats','public.focus_sessions','public.action_log',
                                'public.side_quests','public.ai_preferences','public.ai_runs'] loop
    if to_regclass(v_text) is not null then
      failures := failures || format('S3: %s already exists, so part of the batch was applied before', v_text);
    end if;
  end loop;
  if 'achievement' = any (enum_range(null::public.xp_source)::text[]) then
    failures := failures || 'S3: xp_source already contains ''achievement''; confirm the cause before deploying';
  end if;

  -- 3. Migration history: the 4 LEVI Leveling rows the audit recorded, no row for any
  --    batch file, and (informational) rows other apps sharing the project added.
  --    Read live 2026-11-29: the 4 LEVI rows plus sunshine_home_visitors and
  --    sh_visit_calendar from Sunshine Home.
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    execute $q$select count(*) from supabase_migrations.schema_migrations
      where name in ('202609110001_initial_core','20260911055031_quest_engine','phase2_hardening','phase2_api_grants')$q$ into v_count;
    if v_count <> 4 then
      failures := failures || format('S3/S5: %s of the 4 audited LEVI Leveling history rows are present', v_count);
    else
      raise notice 'ok - the 4 audited LEVI Leveling history rows are present';
    end if;
    execute $q$select string_agg(name, ', ') from supabase_migrations.schema_migrations
      where name ~ '(quest_core_reconciliation|xp_source_achievement|core_loop_engine|plan_edit_grants|day_review_backfill|focus_sessions_and_ordering|action_history_and_analytics|ai_side_quests)'$q$ into v_text;
    if v_text is not null then
      failures := failures || format('S3: history already records batch migrations: %s', v_text);
    end if;
    execute $q$select string_agg(name, ', ' order by version) from supabase_migrations.schema_migrations
      where name not in ('202609110001_initial_core','20260911055031_quest_engine','phase2_hardening','phase2_api_grants')$q$ into v_text;
    if v_text is not null then
      raise notice 'info - other history rows (other apps on this project, left alone): %', v_text;
    end if;
  else
    raise notice 'info - no supabase_migrations.schema_migrations table here (not a hosted project)';
  end if;

  -- 4. A4: no completed step breaks the 1..4,000-character evidence rule the
  --    reconciliation adds (and no half-filled step).
  select count(*) into v_count from public.quest_steps s
  where not (
    (s.completed_at is null and s.evidence_type is null and s.evidence_value is null)
    or (s.completed_at is not null and s.evidence_type is not null
        and char_length(trim(coalesce(s.evidence_value, ''))) between 1 and 4000)
  );
  if v_count > 0 then
    failures := failures || format('S4: %s quest_steps rows violate the evidence rule the reconciliation enforces', v_count);
  else
    raise notice 'ok - every quest step satisfies the new evidence rule';
  end if;

  -- 5. A5: no duplicate awards that would block the exactly-once key.
  select count(*) into v_count from (
    select 1 from public.xp_ledger group by user_id, source, source_id having count(*) > 1
  ) d;
  if v_count > 0 then
    failures := failures || format('S4: %s duplicate (user_id, source, source_id) groups in xp_ledger', v_count);
  else
    raise notice 'ok - no duplicate ledger awards';
  end if;

  -- 6. A stricter amount check under another name would survive core_loop_engine
  --    (which replaces only xp_ledger_amount_check) and break mission reopen.
  for r in
    select conname, pg_get_constraintdef(oid) as def from pg_constraint
    where conrelid = 'public.xp_ledger'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ~* '\mamount\M' and conname <> 'xp_ledger_amount_check'
  loop
    failures := failures || format('S3: extra amount check %s on xp_ledger (%s) would not be replaced', r.conname, r.def);
  end loop;

  -- 7. A2: existing quest-core functions must keep the result types the
  --    reconciliation's CREATE OR REPLACE expects (else: "cannot change return type").
  for r in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args, pg_get_function_result(p.oid) as result,
           e.expected
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
    join (values
      ('complete_quest_step', 'p_step_id uuid, p_evidence_type evidence_type, p_evidence_value text',
        'TABLE(step_id uuid, completed_at timestamp with time zone, xp_awarded boolean)'),
      ('award_completed_quest_xp', 'p_quest_id uuid, p_user_id uuid', 'boolean'),
      ('quest_has_completion_xp', 'p_quest_id uuid', 'boolean'),
      ('assert_step_on_subquest', '', 'trigger'),
      ('lock_quest_for_step_write', '', 'trigger'),
      ('assert_quest_identity_immutable', '', 'trigger'),
      ('assert_awarded_quests_not_deleted', '', 'trigger'),
      ('assert_awarded_quest_structure_frozen', '', 'trigger'),
      ('maybe_award_after_incomplete_step_removed', '', 'trigger'),
      ('assert_xp_ledger_immutable', '', 'trigger')
    ) as e(name, args, expected) on e.name = p.proname
      and regexp_replace(pg_get_function_identity_arguments(p.oid), 'public\.', '', 'g') = e.args
  loop
    if regexp_replace(r.result, 'public\.', '', 'g') <> r.expected then
      failures := failures || format('S1 (A2): %s(%s) returns %s; the reconciliation needs %s', r.proname, r.args, r.result, r.expected);
    end if;
  end loop;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
    where p.proname = 'complete_quest_step'
  ) then
    failures := failures || 'S3: public.complete_quest_step does not exist';
  end if;

  -- 8. "must be owner of …": the session must own (or be a member of the owner
  --    of) every object the batch alters or replaces.
  for r in
    select format('%s %s', case c.relkind when 'v' then 'view' else 'table' end, c.oid::regclass) as obj, c.relowner as owner
    from pg_class c where c.oid in ('public.profiles'::regclass, 'public.quests'::regclass,
      'public.quest_steps'::regclass, 'public.xp_ledger'::regclass, 'public.quest_progress'::regclass)
    union all
    select format('type %s', t.oid::regtype), t.typowner from pg_type t
    where t.oid in ('public.xp_source'::regtype, 'public.quest_kind'::regtype, 'public.evidence_type'::regtype)
    union all
    select format('function %s(%s)', p.proname, pg_get_function_identity_arguments(p.oid)), p.proowner
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
    where p.proname in ('complete_quest_step','award_completed_quest_xp','quest_has_completion_xp',
      'assert_step_on_subquest','lock_quest_for_step_write','assert_quest_identity_immutable',
      'assert_awarded_quests_not_deleted','assert_awarded_quest_structure_frozen',
      'maybe_award_after_incomplete_step_removed','assert_xp_ledger_immutable','handle_new_user','set_updated_at')
  loop
    if not pg_has_role(current_user, r.owner, 'MEMBER') then
      failures := failures || format('S1: %s is owned by %s, not by %s', r.obj, pg_get_userbyid(r.owner), current_user);
    end if;
  end loop;
  if not has_schema_privilege(current_user, 'public', 'CREATE') then
    failures := failures || format('S1: %s cannot create objects in schema public', current_user);
  end if;

  -- 9. A9: default privileges must not hand new tables/functions to anon
  --    (otherwise §9.1 item 8 fails AFTER the irreversible enum change).
  select string_agg(distinct format('%s on %s', a.privilege_type,
           case d.defaclobjtype when 'r' then 'tables' when 'f' then 'functions' when 'S' then 'sequences' else d.defaclobjtype::text end), ', ')
    into v_text
  from pg_default_acl d
  cross join lateral aclexplode(d.defaclacl) a
  where d.defaclrole = (select oid from pg_roles where rolname = current_user)
    and d.defaclnamespace in (0, 'public'::regnamespace)
    and d.defaclobjtype in ('r', 'f')
    and a.grantee = (select oid from pg_roles where rolname = 'anon');
  if v_text is not null then
    failures := failures || format('A9: default privileges for %s in schema public grant anon %s; new tables would not meet §9.1 item 8. Owner decision before G1 (runbook §4, P9)', current_user, v_text);
  else
    raise notice 'ok - default privileges give anon nothing on new tables or functions';
  end if;

  -- Result
  if array_length(failures, 1) is not null then
    raise exception E'PREFLIGHT FAILED (%):\n  - %', array_length(failures, 1), array_to_string(failures, E'\n  - ');
  end if;
  raise notice 'ok - premise holds: the batch has not been applied';
end
$preflight$;

select 'PREFLIGHT PASSED' as result;
