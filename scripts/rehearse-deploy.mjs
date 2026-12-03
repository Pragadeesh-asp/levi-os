#!/usr/bin/env node
/**
 * Deployment rehearsal on disposable, Supabase-like PostgreSQL clusters.
 *
 *   npm run db:rehearse              all scenarios
 *   npm run db:rehearse -- --scenario=rollback|stock|suites [--keep-logs]
 *
 * Each scenario builds the audited remote state (initial_core + quest_engine +
 * phase2_hardening, applied as a NON-superuser `postgres` with stock Supabase
 * default privileges), then drives the real operator script
 * (scripts/deploy/levi-os-deploy.ps1, in Windows PowerShell 5.1) stage by stage.
 *
 *   rollback  A9 holds; seeded data; deploy; smoke checks; the rollback must fail
 *             atomically while an unlisted dependent exists, then restore the
 *             exact pre-batch state.
 *   stock     A9 false; the preflight must stop before anything is applied; the
 *             optional hardening file clears it; deploy; smoke checks; then the
 *             ORIGINAL runbook restore command, kept as a documented negative.
 *   suites    A9 holds; no seed; deploy; both SQL test suites on the result.
 *
 * Nothing here reads Supabase credentials or connects anywhere but 127.0.0.1.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findPgBin, startSandbox } from "./lib/pg-sandbox.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rel = (...parts) => join(root, ...parts);
const deployScript = rel("scripts", "deploy", "levi-os-deploy.ps1");
const proxyFiles = ["202609110001_initial_core.sql", "20260911055031_quest_engine.sql", "20260911140000_phase2_hardening.sql"];
const keep = process.argv.includes("--keep-logs");
const only = process.argv.find((a) => a.startsWith("--scenario="))?.split("=")[1];
const batchTables = ["daily_missions", "habits", "habit_logs", "achievements", "player_achievements", "focus_sessions", "action_log", "side_quests", "ai_preferences", "ai_runs"];

const results = [];
function record(scenario, check, passed, detail = "") {
  results.push({ scenario, check, passed, detail });
  console.log(`    ${passed ? "✓" : "✗"} ${check}${detail ? ` — ${detail}` : ""}`);
}

function sql(sb, text, user) {
  const r = sb.psql(text, { user, extraArgs: ["-A"] });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}`.trim(), err: `${r.stderr ?? ""}`.trim() };
}
function applyFile(sb, file, user) {
  const r = sql(sb, readFileSync(file, "utf8"), user);
  if (!r.ok) throw new Error(`${file} failed as ${user}:\n${r.err}`);
  return r;
}
const admin = (sb, text) => sql(sb, text, "supabase_admin").out;

/** Fingerprint of the pre-batch data and shape (what a restore must bring back). */
function snapshot(sb) {
  return {
    profiles: admin(sb, "select count(*) || ':' || md5(coalesce(string_agg(id::text || coalesce(display_name,''), ',' order by id), '')) from public.profiles"),
    quests: admin(sb, "select count(*) || ':' || md5(coalesce(string_agg(concat_ws('|', id, user_id, parent_quest_id, title, kind, due_date), ',' order by id), '')) from public.quests"),
    steps: admin(sb, "select count(*) || ':' || md5(coalesce(string_agg(concat_ws('|', id, quest_id, title, position, completed_at, evidence_type, evidence_value), ',' order by id), '')) from public.quest_steps"),
    ledger: admin(sb, "select count(*) || ':' || md5(coalesce(string_agg(concat_ws('|', id, user_id, source, source_id, amount, awarded_at), ',' order by id), '')) from public.xp_ledger"),
    ledgerIds: admin(sb, "select coalesce(string_agg(id::text, ',' order by id), '') from public.xp_ledger"),
    columns: admin(sb, "select md5(string_agg(c.relname || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by c.relname, a.attnum)) from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v') and a.attnum > 0 and not a.attisdropped"),
    policies: admin(sb, "select md5(string_agg(tablename || ':' || policyname || ':' || coalesce(qual,'') || ':' || coalesce(with_check,''), ',' order by tablename, policyname)) from pg_policies where schemaname = 'public'"),
    triggers: admin(sb, "select md5(string_agg(c.relname || '.' || t.tgname || ':' || t.tgenabled, ',' order by c.relname, t.tgname)) from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal and c.relnamespace in ('public'::regnamespace, 'auth'::regnamespace)"),
    functions: admin(sb, "select md5(string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' || md5(p.prosrc) || coalesce(array_to_string(p.proconfig, ';'), '') || coalesce((select array_agg(a::text order by a::text) from unnest(p.proacl) a)::text, ''), ',' order by p.proname, p.oid)) from pg_proc p where p.pronamespace = 'public'::regnamespace"),
    grants: admin(sb, "select md5(string_agg(c.relname || ':' || coalesce((select array_agg(a::text order by a::text) from unnest(c.relacl) a)::text, ''), ',' order by c.relname)) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v')"),
    xpSource: admin(sb, "select enum_range(null::public.xp_source)::text"),
  };
}
/** Readable per-object lines behind the functions/grants fingerprints, to name a difference. */
function detail(sb) {
  return admin(sb, "select string_agg(x, chr(10) order by x) from (" +
    "select 'fn ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') src=' || md5(p.prosrc) || ' cfg=' || coalesce(array_to_string(p.proconfig, ';'), '') || ' acl=' || coalesce((select array_agg(a::text order by a::text) from unnest(p.proacl) a)::text, '') as x from pg_proc p where p.pronamespace = 'public'::regnamespace " +
    "union all select 'rel ' || c.relname || ' acl=' || coalesce((select array_agg(a::text order by a::text) from unnest(c.relacl) a)::text, '') from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v')) d").split(/\r?\n/);
}
const dataKeys = ["profiles", "quests", "steps", "ledger"];
const shapeKeys = ["columns", "policies", "triggers", "functions", "grants", "xpSource"];
const leftovers = (sb) => admin(sb, `select coalesce(string_agg(n, ', '), '') from unnest(array[${batchTables.map((t) => `'${t}'`).join(",")}]) n where to_regclass('public.' || n) is not null`);

function runStage(sb, bin, workDir, stage, extra = []) {
  const env = { ...process.env, DATABASE_URL: sb.url("postgres") };
  for (const key of ["PGPASSWORD", "PGHOST", "PGPORT", "PGUSER", "PGDATABASE"]) delete env[key];
  const r = spawnSync(process.env.LEVI_POWERSHELL ?? "powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", deployScript,
    "-Step", stage, "-WorkDir", workDir, "-PgBin", bin, ...extra], { encoding: "utf8", env });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}
const lastLines = (text, n = 12) => text.split(/\r?\n/).filter((l) => l.trim()).slice(-n).join("\n      ");

async function scenario(name, { hardened, seed, after, replica = false, seedFile = null }) {
  console.log(`\n=== Scenario: ${name}\n`);
  const bin = findPgBin();
  const sb = await startSandbox({ bin, superuser: "supabase_admin", label: "levi-os-rehearsal" });
  const workDir = mkdtempSync(join(tmpdir(), "levi-os-rehearsal-work-"));
  const say = (check, passed, detail) => record(name, check, passed, detail);
  try {
    console.log(`  PostgreSQL ${admin(sb, "select current_setting('server_version')")}, disposable cluster on 127.0.0.1:${sb.port}; postgres is not a superuser\n`);
    applyFile(sb, rel("supabase", "deploy", "rehearsal", "00_supabase_like.sql"), "supabase_admin");
    if (replica) {
      // The exact live LEVI Leveling schema read on 2026-11-29 (includes its default privileges).
      applyFile(sb, rel("supabase", "deploy", "rehearsal", "10_live_replica_20261129.sql"), "postgres");
    } else {
      for (const f of proxyFiles) applyFile(sb, rel("supabase", "migrations", f), "postgres");
      if (hardened) applyFile(sb, rel("supabase", "deploy", "optional_restore_default_privilege_hardening.sql"), "postgres");
    }
    if (seed) applyFile(sb, rel("supabase", "deploy", "rehearsal", seedFile ?? (replica ? "21_seed_live.sql" : "20_seed.sql")), "supabase_admin");
    say((replica ? "live replica" : "audited-state proxy") + " built as non-superuser postgres" + (seed ? " and seeded" : ""), true);

    let stage = runStage(sb, bin, workDir, "Preflight");
    if (hardened) {
      say("Preflight passes", stage.ok, stage.ok ? "" : lastLines(stage.out));
      if (!stage.ok) return;
    } else {
      const findings = (stage.out.split("PREFLIGHT FAILED")[1] ?? "").split(/\r?\n/).filter((l) => /^\s*- /.test(l));
      const onlyA9 = !stage.ok && findings.length === 1 && /A9: default privileges/.test(findings[0]);
      say("Preflight stops on A9, and only A9, before anything is applied", onlyA9, onlyA9 ? "" : lastLines(stage.out));
      if (!onlyA9) return;
      applyFile(sb, rel("supabase", "deploy", "optional_restore_default_privilege_hardening.sql"), "postgres");
      stage = runStage(sb, bin, workDir, "Preflight");
      say("after the optional owner-approved hardening file, Preflight passes", stage.ok, stage.ok ? "" : lastLines(stage.out));
      if (!stage.ok) return;
    }

    stage = runStage(sb, bin, workDir, "Reconcile");
    say("Reconcile refuses to run before a verified backup exists", !stage.ok && /P5\/S6/.test(stage.out), stage.ok ? "it ran!" : "");

    stage = runStage(sb, bin, workDir, "Backup");
    say("stage Backup", stage.ok, stage.ok ? "" : lastLines(stage.out, 20));
    if (!stage.ok) return;
    const pre = snapshot(sb);
    pre.detail = detail(sb);

    for (const step of ["Reconcile", "Enum", "Batch", "Verify"]) {
      stage = runStage(sb, bin, workDir, step);
      say(`stage ${step}`, stage.ok, stage.ok ? "" : lastLines(stage.out, 20));
      if (!stage.ok) return;
    }
    stage = runStage(sb, bin, workDir, "Batch");
    say("re-running Batch re-applies nothing (markers)", stage.ok && (stage.out.match(/already applied earlier/g) ?? []).length === 6,
      stage.ok ? "" : lastLines(stage.out));

    const post = snapshot(sb);
    const kept = ["profiles", "quests", "steps"].every((k) => pre[k] === post[k]) &&
      pre.ledgerIds.split(",").filter(Boolean).every((id) => post.ledgerIds.split(",").includes(id));
    say("every pre-batch row is unchanged after the batch", kept, kept ? "" : JSON.stringify({ pre, post }));

    if (seed && !seedFile) {
      const smoke = sql(sb, readFileSync(rel("supabase", "deploy", "rehearsal", "40_smoke.sql"), "utf8"), "supabase_admin");
      say("smoke checks (runbook 9.2, database level)", smoke.ok && /SMOKE PASSED/.test(smoke.out),
        smoke.ok ? `${(smoke.err.match(/ok - /g) ?? []).length} checks` : lastLines(smoke.err));
    }
    await after({ sb, bin, workDir, pre, say });
  } catch (error) {
    say("scenario aborted", false, error.message);
  } finally {
    sb.stop();
    if (!keep) rmSync(workDir, { recursive: true, force: true });
    else console.log(`  work folder kept: ${workDir}`);
  }
}

async function rollbackChecks({ sb, bin, workDir, pre, say }) {
  let stage = runStage(sb, bin, workDir, "Rollback");
  say("Rollback without -ConfirmRollback is refused", !stage.ok && /ConfirmRollback/.test(stage.out));
  stage = runStage(sb, bin, workDir, "BuildRollback");
  say("BuildRollback writes the rollback SQL (no database writes)", stage.ok, stage.ok ? "" : lastLines(stage.out));
  if (!stage.ok) return;
  const rollbackFile = readdirSync(workDir).find((n) => n.startsWith("levi-os-rollback-"));
  const text = readFileSync(join(workDir, rollbackFile), "utf8");
  say("the rollback never drops or creates schema public and keeps handle_new_user()",
    !/^\s*(DROP|CREATE) SCHEMA/m.test(text) && !/FUNCTION public\.handle_new_user/.test(text));

  // Atomicity: something created after the deployment depends on a batch table.
  applyFile(sb, rel("supabase", "deploy", "rehearsal", "50_unlisted_dependent.sql"), "postgres");
  const before = snapshot(sb);
  stage = runStage(sb, bin, workDir, "Rollback", ["-ConfirmRollback"]);
  const after = snapshot(sb);
  const untouched = Object.keys(before).every((k) => before[k] === after[k]) && leftovers(sb).split(", ").length === batchTables.length;
  say("an unlisted dependent makes the rollback fail as a whole, changing nothing", !stage.ok && untouched,
    !stage.ok ? (stage.out.match(/ERROR:[^\r\n]*/) ?? [""])[0] : "it succeeded!");
  admin(sb, "drop view public.rehearsal_dashboard_extra");

  stage = runStage(sb, bin, workDir, "Rollback", ["-ConfirmRollback"]);
  say("stage Rollback (one transaction, then the preflight passes again)", stage.ok, stage.ok ? "" : lastLines(stage.out, 20));
  if (!stage.ok) return;
  const restored = snapshot(sb);
  const restoredDetail = detail(sb);
  for (const line of pre.detail) if (!restoredDetail.includes(line)) console.log(`      backup only:   ${line}`);
  for (const line of restoredDetail) if (!pre.detail.includes(line)) console.log(`      restored only: ${line}`);
  const diff = [...dataKeys, ...shapeKeys].filter((k) => pre[k] !== restored[k]);
  say("data, columns, policies, triggers, functions, grants and the enum equal the backup", diff.length === 0 && !leftovers(sb),
    diff.length ? `differs: ${diff.join(", ")}` : `xp_source back to ${restored.xpSource}`);
  const signup = sql(sb, "insert into auth.users (id, email) values ('cccccccc-0000-4000-8000-00000000000c', 'after-rollback@example.test'); select count(*) from public.profiles where id = 'cccccccc-0000-4000-8000-00000000000c';", "supabase_admin");
  say("sign-up still creates a profile (auth.users trigger intact)", signup.ok && signup.out.endsWith("1"), signup.ok ? "" : signup.err);
  for (const step of ["Reconcile", "Enum", "Batch"]) {
    stage = runStage(sb, bin, workDir, step);
    if (!stage.ok) break;
  }
  say("the batch can be deployed again after a rollback", stage.ok, stage.ok ? "" : lastLines(stage.out, 20));
}

/** The production path without pg_dump: live rebuild file + the saved profile row, one transaction. */
async function liveRebuildChecks({ sb, pre, say }) {
  const rebuild = readFileSync(rel("supabase", "deploy", "rollback", "live_20261129_rebuild.sql"), "utf8");
  const profile = "insert into public.profiles (id, display_name, created_at, updated_at) values " +
    "('f0000000-0000-4000-8000-00000000000f', 'REHEARSAL OWNER', '2026-11-27 18:40:51+00', '2026-11-27 18:44:38+00');";
  const run = sql(sb, ["begin;", rebuild, profile, "commit;"].join(String.fromCharCode(10)), "postgres");
  say("live rebuild + saved profile row runs as one transaction (as postgres)", run.ok, run.ok ? "" : lastLines(run.err));
  if (!run.ok) return;
  const restored = snapshot(sb);
  const restoredDetail = detail(sb);
  for (const line of pre.detail) if (!restoredDetail.includes(line)) console.log(`      backup only:   ${line}`);
  for (const line of restoredDetail) if (!pre.detail.includes(line)) console.log(`      restored only: ${line}`);
  const diff = [...dataKeys, ...shapeKeys].filter((k) => k !== "xpSource" && pre[k] !== restored[k]);
  say("profile, columns, policies, triggers, functions and grants equal the live pre-batch state", diff.length === 0 && !leftovers(sb),
    diff.length ? `differs: ${diff.join(", ")}` : "xp_source keeps 'achievement' (documented, unused)");
  const signup = sql(sb, "insert into auth.users (id, email) values ('cccccccc-0000-4000-8000-00000000000c', 'after@example.test'); select count(*) from public.profiles;", "supabase_admin");
  say("sign-up still creates a profile after the rebuild", signup.ok && signup.out.endsWith("2"), signup.ok ? signup.out : signup.err);
}

async function literalRestoreCheck({ sb, workDir, pre, say }) {
  const marker = readFileSync(join(workDir, "backup.verified"), "utf8").trim().split(/\s+/);
  const env = { ...process.env };
  for (const key of ["PGPASSWORD", "PGHOST", "PGPORT", "PGUSER", "PGDATABASE"]) delete env[key];
  const literal = spawnSync(sb.tool("pg_restore"), ["--clean", "--if-exists", "--no-owner", "-d", sb.url("postgres"), join(workDir, marker[1])],
    { encoding: "utf8", env });
  const errors = `${literal.stderr ?? ""}`.split(/\r?\n/).filter((l) => /error:/i.test(l));
  const after = snapshot(sb);
  const dup = admin(sb, "select (select count(*) - count(distinct id) from public.quest_steps) || ' duplicate quest_steps, ' || (select count(*) - count(distinct id) from public.profiles) || ' duplicate profiles'");
  const broken = literal.status !== 0 && dataKeys.some((k) => pre[k] !== after[k]);
  say("NEGATIVE (documents the old §5.2 command): it fails part-way and corrupts data", broken,
    `exit ${literal.status}, ${errors.length} errors; ${dup}; batch tables left: ${leftovers(sb) || "none"}`);
  if (keep) writeFileSync(join(workDir, "restore-literal.stderr.txt"), literal.stderr ?? "");
}

async function suiteChecks({ sb, say }) {
  let assertions = 0;
  let allOk = true;
  for (const t of readdirSync(rel("supabase", "tests")).filter((n) => n !== "00_bootstrap.sql" && n.endsWith(".sql") && n < "13").sort()) { // 13+ test later migrations
    const r = sql(sb, readFileSync(rel("supabase", "tests", t), "utf8"), "supabase_admin");
    const n = (r.err.match(/ok - /g) ?? []).length;
    assertions += n;
    if (!r.ok) { allOk = false; say(`SQL suite ${t} on the deployed proxy`, false, lastLines(r.err)); }
  }
  if (allOk) say("both SQL test suites pass on the deployed proxy", true, `${assertions} assertions`);
}

if (findPgBin() === null) {
  console.error("Local PostgreSQL server binaries are required (set LEVI_PG_BIN).");
  process.exit(2);
}
if (!only || only === "rollback") await scenario("rollback — A9 holds, seeded, deploy, smoke, rollback", { hardened: true, seed: true, after: rollbackChecks });
if (!only || only === "stock") await scenario("stock — A9 false, seeded, deploy, smoke, old restore command", { hardened: false, seed: true, after: literalRestoreCheck });
if (!only || only === "live") await scenario("live — exact live schema (2026-11-29), seeded, deploy, smoke, rollback", { hardened: true, seed: true, replica: true, after: rollbackChecks });
if (!only || only === "live-rebuild") await scenario("live-rebuild — live schema + 1 profile, deploy, rebuild without pg_dump", { hardened: true, seed: true, replica: true, seedFile: "22_seed_live_profile.sql", after: liveRebuildChecks });
if (!only || only === "live-suites") await scenario("live-suites — exact live schema, empty, deploy, full SQL suites", { hardened: true, seed: false, replica: true, after: suiteChecks });
if (!only || only === "suites") await scenario("suites — A9 holds, empty, deploy, full SQL suites", { hardened: true, seed: false, after: suiteChecks });

const failed = results.filter((r) => !r.passed);
console.log(`\nRehearsal: ${results.length - failed.length}/${results.length} checks passed.`);
process.exit(failed.length ? 1 : 0);
