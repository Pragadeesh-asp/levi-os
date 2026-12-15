#!/usr/bin/env node
/**
 * Rehearses scripts/deploy/move-database.ps1 between two throwaway local databases.
 * Never connects anywhere but 127.0.0.1.   node scripts/rehearse-move.mjs
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findPgBin, startSandbox } from "./lib/pg-sandbox.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => readFileSync(join(root, ...parts), "utf8");
const run = (sb, label, sql, user = "postgres") => {
  const r = sb.psql(sql, { user, extraArgs: ["-A"] });
  if (r.status !== 0) throw new Error(`${label}: ${r.stderr}`);
  return r.stdout.trim();
};
// What a hosted project has beyond the plain rehearsal bootstrap.
const hosted = `
alter table auth.users add encrypted_password text, add email_confirmed_at timestamptz, add phone_confirmed_at timestamptz,
  add raw_user_meta_data jsonb, add confirmed_at timestamptz generated always as (least(email_confirmed_at, phone_confirmed_at)) stored;
create table auth.identities (id uuid primary key default gen_random_uuid(), provider_id text not null, user_id uuid not null references auth.users on delete cascade,
  provider text not null, identity_data jsonb not null, email text generated always as (lower(identity_data ->> 'email')) stored);
grant select, insert, update, delete on auth.users, auth.identities to postgres;
alter role postgres set search_path to "$user", public, extensions;`;
const U = "aaaaaaaa-0000-4000-8000-00000000000a";
const seed = `
insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data) values
  ('${U}', 'a@example.test', '$2a$10$not.a.real.hash', now(), '{"x":"it''s ₹"}'), ('bbbbbbbb-0000-4000-8000-00000000000b', 'b@example.test', null, null, null);
insert into auth.identities (provider_id, user_id, provider, identity_data) select id::text, id, 'email', jsonb_build_object('email', email) from auth.users;
update public.profiles set display_name = E'Ashā 🌟\\nline\\ttab', time_zone = 'Asia/Kolkata';
create table public.sh_letters (id bigint generated always as identity primary key, body text);
insert into public.sh_letters (body) values ('private to the other app');
create function public.sh_secret() returns int language sql as 'select 1';
set role authenticated; set request.jwt.claim.sub = '${U}';
insert into public.money_entries (kind, amount_minor, category, entry_date, note) values ('expense', 5000, 'food', current_date, 'tea; ''quoted''');
select public.create_mission(p_mission_date => current_date, p_title => 'Walk');
select public.set_mission_status((select id from public.daily_missions limit 1), 'completed', 'done');
insert into public.check_ins (kind, entry_date, mission_id) select 'goal', current_date, id from public.daily_missions;
insert into public.check_ins (kind, entry_date, part, score, reasons) values ('feel', current_date, 'mind', -2, '{work,"a, b"}');
insert into public.levi_settings (style, taught) values ('roast', '{"rahul #":"spend"}');
reset role;`;

const bin = findPgBin();
const stands = [];
const move = (a, b) => spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(root, "scripts/deploy/move-database.ps1")],
  { encoding: "utf8", env: { ...process.env, LEVI_MOVE_TEST: `${a.port},${b.port}` } });
let failed = 0;
const check = (name, ok, detail = "") => { if (!ok) failed++; console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `\n${detail}`}`); };
try {
  for (let i = 0; i < 2; i++) {
    const sb = await startSandbox({ bin, superuser: "supabase_admin", label: "levi-move" });
    stands.push(sb);
    run(sb, "bootstrap", read("supabase/deploy/rehearsal/00_supabase_like.sql") + hosted, "supabase_admin");
  }
  const [a, b] = stands;
  run(a, "replica", read("supabase/deploy/rehearsal/10_live_replica_20261129.sql"));
  const batch = read("supabase/deploy/batch.sha256").split(/\r?\n/).map((l) => l.match(/^[0-9A-F]{64}\s+(\S+)$/)?.[1]).filter(Boolean);
  const later = readdirSync(join(root, "supabase/migrations")).filter((f) => f.endsWith(".sql") && f > batch.at(-1)).sort();
  for (const f of [...batch, ...later]) run(a, f, read("supabase/migrations", f));
  run(a, "seed", seed, "supabase_admin");

  // A difference must undo everything: an extra function makes the new side unequal.
  run(b, "odd", "create function public.odd() returns int language sql as 'select 1'");
  const bad = move(a, b);
  check("a difference keeps nothing", bad.status !== 0 && /not identical/.test(bad.stdout + bad.stderr)
    && run(b, "left", "select (select count(*) from pg_class where relnamespace = 'public'::regnamespace) + (select count(*) from auth.users)") === "0", bad.stdout + bad.stderr);
  run(b, "odd", "drop function public.odd()");

  const good = move(a, b);
  check("the copy finishes", good.status === 0 && /Everything matches/.test(good.stdout), good.stdout + good.stderr);
  console.log(good.stdout);
  check("the other app's things stay behind", run(b, "sh", "select (select count(*) from pg_class where relname like 'sh\\_%') + (select count(*) from pg_proc where proname like 'sh\\_%')") === "0");
  check("text, hash and time zone survive", run(b, "text", `select (select display_name = E'Ashā 🌟\\nline\\ttab' from public.profiles where id = '${U}') and (select encrypted_password = '$2a$10$not.a.real.hash' from auth.users where id = '${U}')`) === "t");
  check("new sign-ups and new records still work", run(b, "after", `insert into auth.users (id, email) values ('cccccccc-0000-4000-8000-00000000000c', 'c@example.test');
    set role authenticated; set request.jwt.claim.sub = '${U}'; select public.create_mission(p_mission_date => current_date, p_title => 'Read') is not null; reset role;
    select count(*) from public.profiles`, "supabase_admin").endsWith("3"));
  const again = move(a, b);
  check("a filled project is refused", again.status !== 0 && /not empty/.test(again.stdout + again.stderr), again.stdout + again.stderr);
} finally {
  for (const sb of stands) sb.stop();
}
process.exit(failed ? 1 : 0);
