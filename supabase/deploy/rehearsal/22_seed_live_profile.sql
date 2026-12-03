-- REHEARSAL ONLY. The live data shape on 2026-11-29: one user, one profile with a
-- display name, no quests, steps or XP. (Synthetic id and name.)
\set ON_ERROR_STOP on
insert into auth.users (id, email) values ('f0000000-0000-4000-8000-00000000000f', 'owner@example.test');
update public.profiles set display_name = 'REHEARSAL OWNER', created_at = '2026-11-27 18:40:51+00', updated_at = '2026-11-27 18:44:38+00'
  where id = 'f0000000-0000-4000-8000-00000000000f';
