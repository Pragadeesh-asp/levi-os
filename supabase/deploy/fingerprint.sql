-- READ-ONLY. One row per LEVI Leveling object kind with an md5 of its definition, so a
-- deployed project can be compared with a local database built from the repo.
-- Function bodies are compared without comments and with whitespace collapsed.
-- Sunshine Home's sh_* objects share the project and are excluded.
with rel as (
  select c.oid, c.relname, c.relkind, c.relacl, c.relrowsecurity, c.reloptions from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and c.relname not like 'sh\_%' escape '\'
), lines as (
  select 'function' as kind, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as name,
    concat_ws('|', regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g'), pg_get_function_result(p.oid),
      p.prosecdef, p.provolatile, array_to_string(p.proconfig, ';'),
      (select string_agg(a::text, ',' order by a::text collate "C") from unnest(p.proacl) a)) as def
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname not like 'sh\_%' escape '\'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all
  select 'relation', r.relname, concat_ws('|', r.relkind, r.relrowsecurity, array_to_string(r.reloptions, ';'),
    (select string_agg(a::text, ',' order by a::text collate "C") from unnest(r.relacl) a)) from rel r
  union all
  select 'column', r.relname || '.' || a.attname, concat_ws('|', format_type(a.atttypid, a.atttypmod), a.attnotnull,
    pg_get_expr(d.adbin, d.adrelid), (select string_agg(x::text, ',' order by x::text collate "C") from unnest(a.attacl) x))
  from rel r join pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  union all
  select 'constraint', r.relname || '.' || c.conname, pg_get_constraintdef(c.oid)
  from pg_constraint c join rel r on r.oid = c.conrelid where c.contype <> 'n'
  union all
  select 'index', i.indexrelid::regclass::text, pg_get_indexdef(i.indexrelid) from pg_index i join rel r on r.oid = i.indrelid
  union all
  select 'trigger', r.relname || '.' || t.tgname, pg_get_triggerdef(t.oid) || t.tgenabled::text
  from pg_trigger t join rel r on r.oid = t.tgrelid where not t.tgisinternal
  union all
  select 'policy', tablename || '.' || policyname, concat_ws('|', cmd, roles::text, qual, with_check)
  from pg_policies where schemaname = 'public' and tablename in (select relname from rel)
  union all
  select 'view', r.relname, regexp_replace(pg_get_viewdef(r.oid), '\s+', '', 'g') from rel r where r.relkind = 'v'
  union all
  select 'enum', t.typname, (select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid)
  from pg_type t where t.typnamespace = 'public'::regnamespace and t.typtype = 'e'
)
select kind, count(*)::int as objects,
  md5(string_agg(name || '=' || def, E'\n' order by name collate "C")) as fingerprint,
  string_agg(name || ':' || left(md5(def), 6), ' ' order by name collate "C") as objects_md5
from lines group by kind order by kind;
