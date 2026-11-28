-- ===========================================================================
-- Acceptance after the reconciliation (runbook §9.1 items 1–5, gate G2).
-- READ-ONLY: catalog queries only. Final row "AFTER-RECONCILE CHECKS PASSED",
-- or an error listing every deviation (stop condition S2).
-- ===========================================================================
do $check$
declare
  failures text[] := '{}';
  v_actual text;
  v_expected text;
  v_count int;
begin
  -- 1. Policies on the quest core: exactly these.
  select string_agg(tablename || ': ' || policyname, ' | ' order by tablename, policyname) into v_actual
  from pg_policies
  where schemaname = 'public' and tablename in ('profiles','quests','quest_steps','xp_ledger');
  v_expected := 'profiles: profiles select own | profiles: profiles update own'
    || ' | quest_steps: steps insert incomplete owned | quest_steps: steps select owned'
    || ' | quests: quests delete own | quests: quests insert own | quests: quests select own | quests: quests update own'
    || ' | xp_ledger: xp ledger is private';
  if v_actual is distinct from v_expected then
    failures := failures || format('item 1: policies are [%s], expected [%s]', v_actual, v_expected);
  end if;

  -- 2. The eight reconciliation triggers exist; the retired ones are gone.
  select count(*) into v_count from pg_trigger
  where not tgisinternal
    and tgrelid in ('public.quests'::regclass, 'public.quest_steps'::regclass, 'public.xp_ledger'::regclass)
    and tgname in ('quests_identity_immutable','quests_block_awarded_delete','quests_freeze_after_award',
                   'quest_steps_require_subquest','quest_steps_lock_quest','quest_steps_freeze_after_award',
                   'quest_steps_award_after_delete','xp_ledger_immutable');
  if v_count <> 8 then
    failures := failures || format('item 2: %s of the 8 reconciliation triggers exist', v_count);
  end if;
  select string_agg(tgname, ', ') into v_actual from pg_trigger
  where not tgisinternal and tgrelid in ('public.quests'::regclass, 'public.quest_steps'::regclass)
    and tgname in ('quest_steps_completion_controlled','quests_prevent_rewarded_delete','quest_steps_prevent_insert_after_reward');
  if v_actual is not null then
    failures := failures || format('item 2: retired triggers still present: %s', v_actual);
  end if;

  -- 3. The delete policy checks ownership only.
  select qual into v_actual from pg_policies
  where schemaname = 'public' and tablename = 'quests' and policyname = 'quests delete own';
  if v_actual is null or v_actual ~ 'quest_has_completion_xp' or v_actual !~ 'auth\.uid\(\)' or v_actual !~ 'user_id' then
    failures := failures || format('item 3: quests delete own is [%s]', coalesce(v_actual, 'missing'));
  end if;

  -- 4. Exactly-once key on the ledger (named constraint or an equivalent key-only
  --    unique index), and the view keeps security_invoker.
  if not exists (
    select 1 from pg_index i
    where i.indrelid = 'public.xp_ledger'::regclass and i.indisunique and i.indisvalid
      and i.indpred is null and i.indexprs is null and i.indnkeyatts = 3
      and (select array_agg(a.attname::text order by a.attname)
           from generate_series(0, i.indnkeyatts - 1) k(pos)
           join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[k.pos]) = array['source','source_id','user_id']
  ) then
    failures := failures || 'item 4: no unique key on xp_ledger (user_id, source, source_id)';
  end if;
  if not coalesce((select reloptions from pg_class where oid = 'public.quest_progress'::regclass), '{}') @> array['security_invoker=true'] then
    failures := failures || 'item 4: quest_progress lost security_invoker=true';
  end if;

  -- 5. search_path = '' on every quest-core function, and the RPC ACL.
  select string_agg(p.proname, ', ') into v_actual
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('complete_quest_step','award_completed_quest_xp','assert_step_on_subquest',
                      'lock_quest_for_step_write','assert_quest_identity_immutable','quest_has_completion_xp',
                      'assert_awarded_quests_not_deleted','assert_awarded_quest_structure_frozen',
                      'maybe_award_after_incomplete_step_removed','assert_xp_ledger_immutable')
    and (p.proconfig is null or not p.proconfig @> array['search_path=""']);
  if v_actual is not null then
    failures := failures || format('item 5: search_path is not '''' on: %s', v_actual);
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'complete_quest_step'
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')
  ) then
    failures := failures || 'item 5: complete_quest_step must be executable by authenticated and not by anon';
  end if;

  if array_length(failures, 1) is not null then
    raise exception E'AFTER-RECONCILE CHECKS FAILED (S2):\n  - %', array_to_string(failures, E'\n  - ');
  end if;
end
$check$;

select 'AFTER-RECONCILE CHECKS PASSED' as result;
