-- ===========================================================================
-- Check after the enum file (runbook §7, gate G3). READ-ONLY. Must run in a
-- NEW session/execution after the enum change committed.
-- ===========================================================================
do $check$
begin
  if not ('achievement' = any (enum_range(null::public.xp_source)::text[])) then
    raise exception 'ENUM CHECK FAILED (S2): xp_source does not contain a committed ''achievement'' value';
  end if;
end
$check$;

select 'ENUM CHECK PASSED' as result, enum_range(null::public.xp_source)::text as xp_source_values;
