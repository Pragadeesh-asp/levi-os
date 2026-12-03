-- ===========================================================================
-- Acceptance after the full batch (runbook §9.1 items 6–8). READ-ONLY.
-- Final row "AFTER-BATCH CHECKS PASSED", or an error listing every deviation (S2).
-- ===========================================================================
do $check$
declare
  failures text[] := '{}';
  v_actual text;
  v_count int;
  r record;
begin
  -- 6. Enum and ledger internals.
  if not ('achievement' = any (enum_range(null::public.xp_source)::text[])) then
    failures := failures || 'item 6: xp_source lacks achievement';
  end if;
  select string_agg(conname || ' ' || pg_get_constraintdef(oid), ' | ' order by conname) into v_actual
  from pg_constraint
  where conrelid = 'public.xp_ledger'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~* '\mamount\M';
  if v_actual is distinct from 'xp_ledger_amount_check CHECK (((amount <> 0) AND (abs(amount) <= 10000)))' then
    failures := failures || format('item 6: amount checks are [%s]; expected only the negative-adjustment check', coalesce(v_actual, 'none'));
  end if;
  select string_agg(tgname, ', ' order by tgname) into v_actual
  from pg_trigger where tgrelid = 'public.xp_ledger'::regclass and not tgisinternal;
  if v_actual is distinct from 'xp_ledger_immutable, xp_ledger_validate_adjustment' then
    failures := failures || format('item 6: xp_ledger triggers are [%s]', coalesce(v_actual, 'none'));
  end if;

  -- 7. New RPCs: authenticated may execute, anon may not.
  for r in
    select e.name, p.oid
    from (values ('set_mission_status'),('log_habit'),('reorder_missions'),('sync_achievements'),
                 ('start_focus_session'),('end_focus_session'),('day_summary'),('create_mission'),
                 ('reopen_mission'),('habit_summary'),('focus_summary'),('analytics_range'),('set_time_zone'),
                 ('set_ai_preferences'),('record_ai_run'),('offer_side_quests'),('accept_side_quest'),
                 ('decline_side_quest'),('complete_side_quest')) e(name)
    left join pg_proc p on p.proname = e.name and p.pronamespace = 'public'::regnamespace
  loop
    if r.oid is null then
      failures := failures || format('item 7: function %s is missing', r.name);
    elsif not has_function_privilege('authenticated', r.oid, 'execute') or has_function_privilege('anon', r.oid, 'execute') then
      failures := failures || format('item 7: %s must be executable by authenticated only (authenticated=%s, anon=%s)', r.name,
        has_function_privilege('authenticated', r.oid, 'execute'), has_function_privilege('anon', r.oid, 'execute'));
    end if;
  end loop;

  -- 8. anon holds nothing on the new tables (RLS does not cover TRUNCATE).
  for r in
    select e.name, to_regclass('public.' || e.name) as oid
    from (values ('daily_missions'),('habits'),('habit_logs'),('achievements'),('player_achievements'),
                 ('focus_sessions'),('action_log'),('side_quests'),('ai_preferences'),('ai_runs')) e(name)
  loop
    if r.oid is null then
      failures := failures || format('item 8: table %s is missing', r.name);
    elsif has_table_privilege('anon', r.oid, 'select') or has_table_privilege('anon', r.oid, 'insert')
       or has_table_privilege('anon', r.oid, 'update') or has_table_privilege('anon', r.oid, 'delete')
       or has_table_privilege('anon', r.oid, 'truncate') then
      failures := failures || format('item 8: anon holds privileges on %s', r.name);
    end if;
  end loop;

  -- The views the app reads must exist (the original LEVI Leveling errors named them).
  foreach v_actual in array array['public.player_stats','public.level_history','public.focus_session_log',
                                  'public.action_history','public.xp_by_source'] loop
    if to_regclass(v_actual) is null then
      failures := failures || format('views: %s is missing', v_actual);
    end if;
  end loop;

  -- Every table in public has RLS on.
  select string_agg(c.relname, ', ') into v_actual
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity;
  if v_actual is not null then
    failures := failures || format('rls: row level security is off on %s', v_actual);
  end if;

  if array_length(failures, 1) is not null then
    raise exception E'AFTER-BATCH CHECKS FAILED (S2):\n  - %', array_to_string(failures, E'\n  - ');
  end if;
end
$check$;

select 'AFTER-BATCH CHECKS PASSED' as result;
