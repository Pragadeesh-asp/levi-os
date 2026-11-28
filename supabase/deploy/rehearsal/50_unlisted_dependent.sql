-- REHEARSAL ONLY. Something created after the deployment (not in the rollback's
-- list) that depends on a batch table. The rollback must refuse as a whole.
create view public.rehearsal_dashboard_extra as select id, title from public.daily_missions;
