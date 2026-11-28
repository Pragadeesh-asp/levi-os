-- ===========================================================================
-- OPTIONAL, OWNER DECISION ONLY (runbook §4, P9). Not part of the 7-file batch.
--
-- Use only when 00_preflight.sql reports "A9: default privileges ... grant anon".
-- These are exactly the three statements of the already-reviewed migration
-- 20260912120000_phase2_reconciliation.sql (lines 297-304), which the audit
-- says the remote received in its phase-2 pass. They change no existing object
-- and no row: they only stop objects created LATER by `postgres` in schema
-- public from being granted to anon/authenticated automatically. The batch
-- grants `authenticated` everything it needs explicitly.
--
-- Run as postgres, in its own execution, before Reconcile. Re-run the preflight
-- afterwards. Reverse (if ever needed): the same statements with GRANT ... TO.
-- ===========================================================================
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke usage, select on sequences from anon, authenticated;
