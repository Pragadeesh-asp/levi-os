-- ===========================================================================
-- REHEARSAL ONLY. Never applied to a real project.
-- Run as the sandbox superuser (supabase_admin). Emulates what a hosted
-- Supabase project gives the `postgres` role, closely enough to rehearse the
-- deployment as that role:
--   * `postgres` is NOT a superuser (CREATEROLE, CREATEDB, BYPASSRLS) and owns
--     the database, so it owns schema public through pg_database_owner
--   * anon / authenticated / service_role exist and are granted to postgres
--   * the auth schema belongs to someone else; postgres may read and reference
--     auth.users and (historically) put triggers on it
--   * STOCK default privileges: new tables, functions and sequences that
--     postgres creates in public are granted to anon, authenticated, service_role
--   * a supabase_migrations.schema_migrations table with 4 history rows (audit)
-- The audited phase-2 default-privilege hardening (assumption A9) is applied
-- separately, per scenario, from supabase/deploy/optional_restore_default_privilege_hardening.sql.
-- ===========================================================================
\set ON_ERROR_STOP on

create role postgres login createrole createdb bypassrls;
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
grant anon, authenticated, service_role to postgres;

alter database postgres owner to postgres;   -- public is owned by pg_database_owner (PG 15+)

create schema extensions;
create extension pgcrypto with schema extensions;
grant usage on schema extensions to postgres, anon, authenticated, service_role;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  created_at timestamptz not null default now()
);
create or replace function auth.uid()
returns uuid language sql stable as $$
  select nullif(
    coalesce(current_setting('request.jwt.claim.sub', true),
             (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')),
    '')::uuid;
$$;
grant usage on schema auth to postgres, anon, authenticated, service_role;
grant select, references, trigger on auth.users to postgres;
grant execute on function auth.uid() to postgres, anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;

-- Stock Supabase default privileges for objects created by postgres in public.
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;

create schema supabase_migrations;
create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
-- The live history as read 2026-11-29: 4 LEVI Leveling rows + 2 Sunshine Home rows.
insert into supabase_migrations.schema_migrations (version, name) values
  ('20260911060754', '202609110001_initial_core'), ('20260911060942', '20260911055031_quest_engine'),
  ('20260912103443', 'phase2_hardening'), ('20260912103524', 'phase2_api_grants'),
  ('20261119095529', 'sunshine_home_visitors'), ('20261120140729', 'sh_visit_calendar');
grant usage on schema supabase_migrations to postgres;
grant select on supabase_migrations.schema_migrations to postgres;
