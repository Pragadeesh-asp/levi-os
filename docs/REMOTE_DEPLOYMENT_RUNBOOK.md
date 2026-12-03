# LEVI Leveling — Remote Supabase Deployment Runbook

**Status (2026-12-03): EXECUTED on production.** All 8 files (the 7 below plus
`20261129120000_ai_side_quests.sql`) are live and verified; see section 15. Sections 0-14 describe the
procedure as it was rehearsed on 2026-11-28 and stay as the method for the next batch. Do not
run the batch again: the preflight now refuses, because the objects exist.

**Target project:** `ecmetptkxmrpduqhmsxo`.
**Deliverable:** 7 of the 11 local migration files — the reconciliation migration plus the six later
files (§2). The four phase-1/phase-2 files are deliberately **not** applied (§2.3).

**Why it matters now:** the LEVI Leveling app reports `Could not find the table 'public.player_stats'`,
`public.daily_missions`, `public.habit_logs`, `public.focus_session_log` and the function
`public.day_summary` "in the schema cache" (observed 2026-11-28). All five are created by this
batch, which is consistent with the premise that the batch was never applied (§1.2).

---

## 0. Hard rules

1. **Never** run `supabase db push`, `supabase db pull`, `supabase db reset`, or
   `supabase migration repair`, and **never** insert/update/delete rows in
   `supabase_migrations.schema_migrations`. (Rationale: §3.)
2. **Never** apply `202609110001_initial_core.sql`, `20260911055031_quest_engine.sql`,
   `20260911140000_phase2_hardening.sql` or `20260912120000_phase2_reconciliation.sql` to
   production (§2.3). (`prepare-throwaway.ps1` applies the first three to a *throwaway* project
   only; it refuses the production ref.)
3. Apply only through `scripts/deploy/levi-os-deploy.ps1`, one stage per run, in order. It enforces
   the file hashes, the backup, single transactions, the 5 s lock timeout, the enum isolation and
   every acceptance check, and it writes the execution log (§12).
4. Never paste connection strings, passwords or dumps into the repository, chat or any tracked
   file. The scripts read `$env:DATABASE_URL` (or prompt with hidden input), never print it, and
   refuse a work folder inside the repository.
5. On any stop condition (§10): stop, keep the exact message, change nothing else, bring it to the
   owner. Never improvise DDL on production. Never disable triggers, bypass foreign keys, or
   suppress errors to get past a stop.
6. **Who runs what:** agents may run the local verification and rehearsal (§5.5, §14). Every step
   against the production project — including the read-only preflight — and against the throwaway
   project is run by the owner, who holds the credentials.

---

## 1. Basis: verified facts vs. assumptions

### 1.1 Verified locally (re-runnable from the repository; evidence in §14)

| Fact | Evidence (2026-11-28) |
| --- | --- |
| The full 11-file chain applies cleanly to an empty database and the engine holds | `npm run db:test` → **11 migrations, 217 assertions** (160 + 57) on PostgreSQL **18.6** (local disposable cluster). Earlier record: same 217 on PostgreSQL 17 (Docker). |
| The 7-file batch deploys onto the audited-state proxy **as a non-superuser `postgres` with Supabase-style roles and default privileges**, through the real operator script in Windows PowerShell 5.1 | `npm run db:rehearse` → **43/43 checks** across 3 scenarios (§14.2) |
| Pre-batch rows survive the batch unchanged | rehearsal: profiles, quests, quest_steps and every pre-batch ledger row fingerprint-identical after the batch |
| The app paths work after the batch on pre-batch data | rehearsal smoke: **22 checks** (XP preserved, mission +50/−50/+50, habit +20/undo/+20, a pre-batch quest completes after the batch, achievements once, day_summary, analytics_range, focus sessions, history, RLS isolation, anon refused) |
| Both SQL suites pass on the *deployed proxy* (not only on the full chain) | rehearsal scenario "suites": **217 assertions** |
| The new rollback (§5.3) restores the exact pre-batch state, atomically | rehearsal: data, columns, policies, triggers, function bodies, grants and the `xp_source` enum identical to the backup; a blocking dependent makes it fail as a whole with nothing changed; sign-up still creates profiles; the batch can be re-deployed afterwards |
| **The previous §5.2 restore command is unsafe** | rehearsal (negative case): `pg_restore --clean --if-exists --no-owner` against the deployed database exits 1 with **29 errors**, attempts `DROP SCHEMA public`, leaves all batch tables in place and **duplicates rows** (3 duplicate `quest_steps`, 2 duplicate `profiles`) after dropping their primary keys. Replaced by §5.3. |
| File contents are the frozen ones | SHA-256 of the 7 files re-verified 2026-11-28 = §2.2 = `supabase/deploy/batch.sha256` |
| Unit / static checks | `npm test` 116/116; `npm run lint`, `npm run typecheck` pass |
| No migration needs superuser rights | the whole batch, backup, rollback and checks ran as a role without SUPERUSER |
| Changes to pre-existing tables (all additive) | `xp_ledger`: nullable `reversal_of`, `amount` check replaced (negatives allowed), trigger `xp_ledger_validate_adjustment`. `profiles`: column `time_zone text not null default 'UTC'` (constant default, no table rewrite on PG ≥ 11) and trigger `profiles_log_time_zone`. No existing row is rewritten. *(The previous runbook listed only `xp_ledger`.)* |
| The reconciliation keeps every quest-core function signature | catalog diff proxy → reconciled: the 10 functions keep identical arguments and result types (pinned in the preflight, A2) |
| What the batch creates and removes | catalog diff: 7 tables, 5 views, 1 sequence, 1 enum type, 28 functions, 2 triggers on pre-existing tables, 2 columns; removes only the retired trigger `quest_steps_completion_controlled` (basis of §5.3) |

### 1.2 Remote facts (Phase-1 audit — point-in-time, not re-queried)

| Fact | Recorded value |
| --- | --- |
| Migration history | **4 rows** in `supabase_migrations.schema_migrations` |
| Function bodies | v1-generation bodies, with `search_path = ''` |
| ACLs | anon: none; authenticated: EXECUTE on `complete_quest_step` only; service_role: all |
| `xp_source` enum | does **not** contain `achievement` |
| `quests` grants | UPDATE only on `(title, due_date)` |
| `quest_steps` grants | no UPDATE grant |
| Stale objects | triggers/policies from an earlier phase-2 pass are present |
| CLI | `db push` unusable: the first local file has a 12-digit version (`202609110001`) |
| App symptom (2026-11-28) | PostgREST reports the five batch objects named above as missing — consistent with "batch never applied" |

### 1.3 Assumptions — each is now checked **before** anything is applied

| # | Assumption | Checked by | If false |
| --- | --- | --- | --- |
| A1 | No drift since the audit | preflight items 1–3, 6 | stop before G1 |
| A2 | Existing quest-core functions have the result types the reconciliation's `create or replace` needs | preflight item 7 (exact signatures) | stop before G1 |
| A3 | Base tables/types exist and are owned by the deploying role | preflight items 1, 8 | stop before G1 |
| A4 | No completed step violates the 1..4,000-character evidence rule | preflight item 4 (row count) | stop (S4) |
| A5 | No duplicate `(user_id, source, source_id)` ledger rows | preflight item 5 | stop (S4) |
| A6 | A DDL-capable direct/session connection (not the 6543 pooler) | script refuses port 6543; preflight 8 checks ownership and CREATE on `public` | stop |
| A7 | The deployed app is compatible | smoke tests §9.2 | stop (S8) |
| A8 | PITR / platform backups: plan-dependent, unknown | owner confirmation, P5 | do not start |
| A9 | The remote kept the phase-2 default-privilege hardening, so new tables/functions are not auto-granted to `anon` | **preflight item 9** (reads `pg_default_acl`) | **stop before G1** — previously this was only detected after the irreversible enum change (§9.1 item 8). Owner decision, §4 P9. |

**Why A9 matters:** the local `db:test` bootstrap grants nothing by default, so "anon holds nothing on
the new tables" was always true there. A hosted project grants new `public` tables to `anon` by
default. The batch revokes only `references, trigger, truncate` on the core-loop tables, so on a
project without the hardening `anon` would keep SELECT/INSERT/UPDATE/DELETE grants on
`daily_missions`, `habits`, `habit_logs`, `achievements`, `player_achievements` (RLS would still
return no rows). Rehearsal scenario "stock" proves the preflight now catches this, and that the
optional file in §4 P9 clears it.

---

## 2. The deployment batch — exact order and why

### 2.1 Order

| # | File | Mode | Why it is here |
| --- | --- | --- | --- |
| 1 | `20260913120000_quest_core_reconciliation.sql` | one transaction | Forward-only reconciliation of the audited state: 10 quest-core functions to `search_path = ''`, policies/triggers rebuilt, stale GUC trigger retired, exactly-once `xp_ledger` key. |
| 2 | `20260918093000_xp_source_achievement.sql` | **alone; commits** | Adds the `achievement` enum value used by achievement awards; must be committed before file 3. |
| 3 | `20260918100000_core_loop_engine.sql` | one transaction | Missions / habits / achievements engine, stats views, adjustment validator. |
| 4 | `20260918110000_plan_edit_grants.sql` | one transaction | Column-level plan-edit grants for `daily_missions`, tighter `profiles` grants. |
| 5 | `20260918120000_day_review_backfill.sql` | one transaction | `log_habit` rejects future dates; adds `day_summary`. |
| 6 | `20260918130000_focus_sessions_and_ordering.sql` | one transaction | `focus_sessions`, `reorder_missions`; revokes the `position` grant from #4. |
| 7 | `20261018090000_action_history_and_analytics.sql` | one transaction | **Last.** `analytics_range` reads #3 and #6 and re-expresses `day_summary` (#5). |

The script applies exactly this order and nothing else (`$Batch` in `levi-os-deploy.ps1`).

### 2.2 Frozen file identities

`supabase/deploy/batch.sha256` (checked by every applying stage; re-verified 2026-11-28):

| File | SHA-256 |
| --- | --- |
| `20260913120000_quest_core_reconciliation.sql` | `8A2DE836C16B7FB95BCEB61EF7D5E56CE267893258484BEB7876CAF04909DB37` |
| `20260918093000_xp_source_achievement.sql` | `1A5295A6B7B5FCE57DBABB701ABA2E8C31EA86D14F6A9950D42D58F2866A5936` |
| `20260918100000_core_loop_engine.sql` | `58EE5AB213780CE666BD1A1B209D657B9A213A2D519AF702033EA4E1BD7B1283` |
| `20260918110000_plan_edit_grants.sql` | `6FFA84C268D177412C8BDDEB50AA18426ECFEA77DE66C7BC1C3267F5AAF6149A` |
| `20260918120000_day_review_backfill.sql` | `E2D5864F491A88DCA65104A591B2183AABB3168A463E7D50E9D0431ED85A092D` |
| `20260918130000_focus_sessions_and_ordering.sql` | `B30E94CF417D93628480F8223348E38C6F22886F73333DBE751D2182E87C2B34` |
| `20261018090000_action_history_and_analytics.sql` | `2F2C58A51C6970AE8F2EBD71EDCFCEA8F7AA39885BB74E99A5C215E403DCC59A` |

### 2.3 Why files 1–4 of the chain are NOT applied

- The audit shows the remote already carries their effects (tables, initial engine, stale phase-2
  objects). The reconciliation is the designed forward path from exactly that state; the rehearsal
  proxy is `initial_core + quest_engine + phase2_hardening`, then the batch.
- Re-applying the phase-2 files (especially after the reconciliation) would reintroduce the
  `search_path = public` bodies, the helper-dependent delete policy and the retired trigger.
- The one piece of `20260912120000_phase2_reconciliation.sql` that may matter — its three
  default-privilege statements — is checked by the preflight (A9) and offered separately as an
  owner decision (§4 P9), not by applying the file.

---

## 3. The four remote migration-history rows

Left exactly as they are. No INSERT/UPDATE/DELETE on `supabase_migrations.schema_migrations`, no
`migration repair`, no `db push/pull/reset`. Reasons: `db push` is unusable here (12-digit version),
the four rows cannot be mapped honestly onto the local chain, and a guessed repair would falsely
mark migrations as applied. None of the 7 files needs a history row.

Consequences the owner accepts: the dashboard keeps showing the old four rows; nothing may claim
the remote is "at migration X"; **the execution log (§12) is the record of what was applied**; any
future CLI-managed workflow is a separate project. The preflight checks the row count is still 4
(drift signal, S3/S5) and never writes there.

---

## 4. Preflight checklist (gate G1 needs all green)

| # | Gate | How | Fail → |
| --- | --- | --- | --- |
| P1 | Evidence reviewed | §1 and §14 read | do not start |
| P2 | Stop conditions accepted | §10 read | do not start |
| P3 | File integrity | `-Step Preflight` (also re-checked by every applying stage) | **STOP** (S7) |
| P4 | Client tools | PostgreSQL client tools ≥ the server's major version (`-Step Preflight` checks psql, pg_dump, pg_restore) | install newer tools |
| P5 | Backup + PITR | `-Step Backup` verified (§5.1) **and** owner confirms PITR/daily backups availability (§5.2) | do not start |
| P6 | Access | direct or session connection string, port 5432 (the script refuses 6543) | do not start |
| P7 | Window | low-traffic moment; no concurrent deploys | reschedule |
| P8 | Throwaway rehearsal on hosted Supabase | §5.4 completed and logged — **strongly recommended**; the owner may waive it explicitly, in writing, in §12 | waive or do it |
| P9 | Read-only premise checks | `-Step Preflight` → `PREFLIGHT PASSED` (`supabase/deploy/00_preflight.sql`) | **STOP**, except A9 below |
| G1 | Owner approval | all of the above green | do not start |

**If the preflight reports only `A9: default privileges … grant anon …`:** this is an owner decision,
taken *before* G1. Option A (recommended): run
`supabase/deploy/optional_restore_default_privilege_hardening.sql` as its own execution (SQL editor
or `psql -1 -f`), then re-run `-Step Preflight`. It contains exactly the three already-reviewed
statements from `20260912120000_phase2_reconciliation.sql`; it changes no existing object or row,
only what future objects created by `postgres` in `public` are granted. It also affects tables you
create later in the dashboard (they will no longer be auto-granted to `anon`/`authenticated`).
Option B: accept that `anon` keeps table grants on the new tables (RLS still returns no rows) and
record the exception in §12 — §9.1 item 8 will then fail and must be signed off rather than treated
as a stop. Rehearsal scenario "stock" exercised option A.

The previous P4 gate (`git HEAD = 47edb79`) is retired: the repository has moved on, and file
identity is guaranteed by P3 on the exact bytes applied.

---

## 5. Backup, recovery, rollback and rehearsal

### 5.1 Backup — `-Step Backup`

Dumps schema `public` (structure + data, custom format) into the work folder, then rejects the
dump unless `pg_restore --list` shows **both** `TABLE` and `TABLE DATA` entries for `profiles`,
`quests`, `quest_steps` and `xp_ledger`, and records the dump's SHA-256 in `backup.verified`.
`Reconcile` refuses to run without that file, or if the dump changed since.

*Fixed defect:* the previous check accepted `TABLE` **or** `TABLE DATA`, so a schema-only dump
would have passed as a backup.

A `public`-schema dump is **not** a whole-project backup: it cannot restore `auth`, `storage` or
extension schemas. Keep it outside Git and treat it as sensitive (it contains user data).

### 5.2 Recovery semantics

| Situation | Recovery |
| --- | --- |
| A file fails mid-apply (including the 5 s `lock_timeout`) | Its transaction rolled back automatically; earlier files stay. A lock timeout may be retried later (nothing applied); anything else → stop. Re-running the stage skips files already applied (markers in the work folder) and resumes at the failed file. |
| A problem found after success | Prefer a forward fix (new reviewed migration, same mechanism). |
| The whole batch must be undone | §5.3 (owner decision). Loses everything written to the four core tables and the new tables after the backup. |
| Whole-project recovery | Only Supabase PITR / daily backups (plan-dependent; owner confirms before G1). |

The `achievement` enum value cannot be removed with `ALTER TYPE`; §5.3 removes it only because the
whole `xp_source` type is recreated from the dump.

### 5.3 Rollback to the backup — `-Step BuildRollback`, then `-Step Rollback -ConfirmRollback`

`BuildRollback` (no database writes) writes `levi-os-rollback-<UTC>.sql` into the work folder:

1. **Part 1** — `supabase/deploy/rollback/01_remove_batch_objects.sql`: drops exactly what the batch
   created (§1.1 catalog diff), **without CASCADE**.
2. **Part 2** — `pg_restore --clean --if-exists --no-owner` of the verified dump rendered as SQL,
   with three exclusions: the `SCHEMA public` entry (+ its comment/ACL), and `handle_new_user()`
   (+ ACL), because the trigger on `auth.users` depends on it, the batch never changes it, and
   `postgres` cannot drop that trigger on a hosted project. On a server older than PG 17 the
   `SET transaction_timeout` line emitted by newer clients is removed. The file is assembled
   byte-for-byte (function bodies and COPY data unchanged).

`Rollback -ConfirmRollback` runs that file with `psql -1` (**one transaction**), then re-runs the
preflight (the pre-batch premise must hold again) and asks PostgREST to reload. If anything fails
— for example an object created after the deployment depends on a batch table — the whole
transaction rolls back and the database is exactly as before the attempt (rehearsed). Resolve the
dependency deliberately; never add CASCADE.

Rehearsed result: data, columns, policies, triggers, function bodies, grants and `xp_source` are
identical to the backup; sign-up still creates profiles; the batch can be deployed again.

### 5.4 Throwaway hosted-Supabase rehearsal — **PENDING (owner)**

The local rehearsal imitates Supabase; it is not Supabase. This rehearsal proves the parts that
only a hosted project can: the real `postgres` role's rights (including on `auth.users`), stock
default privileges, PostgREST reload, the session pooler/direct connection, and the server version.

What the owner needs: a **new, empty** Supabase project (free tier is enough) in the same region
and, if possible, the same Postgres major version as production. Then, in Windows PowerShell from
the repository root:

```powershell
# 1. Connection string of the THROWAWAY project (direct or session, port 5432). Hidden input.
$s = Read-Host 'Throwaway connection string' -AsSecureString
$env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))

# 2. Build the audited pre-batch state + seed data (refuses production and non-empty projects)
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\deploy\prepare-throwaway.ps1

# 3. Run every stage exactly as for production, with a separate work folder
$w = "$env:USERPROFILE\levi-deploy-rehearsal"
$deploy = '.\scripts\deploy\levi-os-deploy.ps1'
powershell -NoProfile -ExecutionPolicy Bypass -File $deploy -Step Preflight -WorkDir $w
#    Expected on a fresh project: PREFLIGHT FAILED with exactly one finding, "A9: default privileges ...".
#    Run supabase/deploy/optional_restore_default_privilege_hardening.sql in that project's SQL editor, then:
foreach ($stage in 'Preflight','Backup','Reconcile','Enum','Batch','Verify','BuildRollback') {
  powershell -NoProfile -ExecutionPolicy Bypass -File $deploy -Step $stage -WorkDir $w
  if ($LASTEXITCODE -ne 0) { break }
}
powershell -NoProfile -ExecutionPolicy Bypass -File $deploy -Step Rollback -ConfirmRollback -WorkDir $w

# 4. Clean up
Remove-Item Env:DATABASE_URL
```

Expected: every stage ends with its green "Next:" line; `Rollback` ends with
`preflight after rollback` ok. Also point a local LEVI Leveling (`.env.local` of a scratch copy, never
the real one) at the throwaway project between `Batch` and `BuildRollback` and click through §9.2.
Record the work-folder log in §12. **Delete the throwaway project afterwards** (it holds only the
two `@example.test` users). If `prepare-throwaway.ps1` cannot insert into `auth.users` on the
hosted project, sign up two users through a scratch LEVI Leveling against the throwaway project instead,
and note it.

### 5.5 Local rehearsal (agents and owner) — `npm run db:rehearse`

Builds three disposable Supabase-like clusters (non-superuser `postgres`, `anon`/`authenticated`/
`service_role`, foreign-owned `auth` schema, stock default privileges, a 4-row history table) on
127.0.0.1 from the locally installed PostgreSQL server binaries, and drives the real operator script
through every stage. Needs PostgreSQL server binaries (`C:\Program Files\PostgreSQL\<n>\bin` or
`LEVI_PG_BIN`) and Windows PowerShell. Expected last line: `Rehearsal: 43/43 checks passed.`
`npm run db:test` uses Docker when present, otherwise the same local binaries.

---

## 6–8. Execution (production) — one stage per run

Prepare once per PowerShell session (from the repository root):

```powershell
$s = Read-Host 'PRODUCTION direct/session connection string' -AsSecureString
$env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
$w = 'D:\levi-deploy-2026xxxx'          # outside the repository; keeps dump + log
$deploy = '.\scripts\deploy\levi-os-deploy.ps1'
```

Every command below adds `-ConfirmProductionRef ecmetptkxmrpduqhmsxo` (the script refuses
production without it). `-ExecutionPolicy Bypass` applies to that one process only.

| Stage | Command | Expected ending | Then |
| --- | --- | --- | --- |
| Preflight (read-only) | `powershell -NoProfile -ExecutionPolicy Bypass -File $deploy -Step Preflight -WorkDir $w -ConfirmProductionRef ecmetptkxmrpduqhmsxo` | `ok preflight` · `Preflight passed. Next: -Step Backup.` | §4 |
| Backup | `… -Step Backup …` | `ok dump verified (N entries, … KB)` · `Backup done.` | P5 PITR confirmation, **G1** |
| Reconcile (file 1) | `… -Step Reconcile …` | `ok applied 20260913120000_… (one transaction)` · `ok after-reconcile checks` | **G2** |
| Enum (file 2) | `… -Step Enum …` | `ok applied 20260918093000_… (alone)` · `ok enum check` | **G3** |
| Batch (files 3–7) | `… -Step Batch …` | five `ok applied …` · `ok schema reload requested` · `ok after-batch checks` | §9.2 smoke tests |
| Verify (read-only) | `… -Step Verify …` | `All acceptance checks pass.` | §12 record |

Mechanics, as executed by the script: file 1 and files 3–7 run as
`psql -X -v ON_ERROR_STOP=1 -1 -c "set local lock_timeout = '5s';" -f <file>` (one transaction,
the timeout is an execution-side precaution that does not modify the file); file 2 runs alone and
commits, and its check runs in a **new** session; after file 7 the script sends
`notify pgrst, 'reload schema';`. A stage that fails prints `STOP: …`, exits 1, and logs the exact
error.

Without the script (fallback, SQL editor): the same files, in the same order, each pasted whole
between `begin; set local lock_timeout = '5s';` and `commit;` (file 2 alone, no wrapper), followed
by the matching check file from `supabase/deploy/` (§9.1). The script remains the tested path.

---

## 9. Post-deployment verification

### 9.1 Database acceptance checks (read-only, automated)

| After | File | Covers |
| --- | --- | --- |
| Reconcile | `supabase/deploy/10_after_reconcile.sql` | items 1–5: exact policy set, 8 triggers present and 3 retired absent, delete policy ownership-only, exactly-once key on `xp_ledger` (named or key-equivalent index), `quest_progress` `security_invoker=true`, `search_path=''` on the 10 functions, `complete_quest_step` executable by `authenticated` and not `anon` |
| Enum | `supabase/deploy/20_after_enum.sql` | `achievement` committed |
| Batch | `supabase/deploy/30_after_batch.sql` | item 6: only the negative-adjustment amount check, ledger triggers; item 7: 13 RPCs executable by `authenticated` only; item 8: `anon` holds nothing on the 7 new tables (incl. TRUNCATE); the five views the app reads exist; RLS on for every table in `public` |

Each ends with a `… PASSED` row or raises an error naming every deviation (S2). They can also be
pasted into the SQL editor.

### 9.2 Application smoke tests (owner-run, on the app)

Database-level equivalents passed in the rehearsal (22 checks, `supabase/deploy/rehearsal/40_smoke.sql`).
On the real app, after `Batch`:

- Sign in by magic link → `/dashboard` loads with **no** "schema cache" error; sign out works.
- Existing quests and lifetime XP are unchanged.
- Quest flow: complete the only step of a subquest (+250 once), all subquests (+1000 once); deleting
  an awarded quest is refused; evidence blank or > 4,000 characters is refused.
- Missions: create, complete (+50), reopen (−50), complete again (+50, never +100).
- Habits: log (+20), undo (−20), log again (+20); the heatmap and `/week` render.
- Today/day review, analytics and focus sessions load.
- A second account sees none of the first account's data.

Record results in §12. Anything not executed stays unverified.

---

## 10. Stop conditions

| # | Condition | Example signals |
| --- | --- | --- |
| S1 | Any error from an applying stage | `cannot change return type`, `must be owner of`, duplicate-ledger exception, `check_violation` on `quest_steps_check`. Rolled back automatically. A `lock timeout` is the one retry case. |
| S2 | An acceptance check fails | `AFTER-RECONCILE CHECKS FAILED`, `ENUM CHECK FAILED`, `AFTER-BATCH CHECKS FAILED` |
| S3 | Drift from the audited state | preflight: batch objects already present, `achievement` already present, history ≠ 4 rows, extra `amount` check |
| S4 | Dirty data | preflight: evidence-rule violations, duplicate ledger awards. Cleanup is a separate owner decision; never edit a migration to pass. |
| S5 | History/CLI interference | anyone ran `db push/pull/reset`, `migration repair`, or wrote `schema_migrations` |
| S6 | Backup missing or unverified | `Reconcile` refuses; empty dump; missing TABLE/TABLE DATA entries; dump changed |
| S7 | Hash mismatch | any of the 7 files differs from `batch.sha256` |
| S8 | Smoke tests fail unexplained | XP doubled, reopen unbalanced, cross-user reads, `quest_progress` leaks |
| S9 | Anything ambiguous | stop rather than guess |

---

## 11. Owner approval gates

| Gate | When | Approves |
| --- | --- | --- |
| G0 | After §5.4 (or its written waiver) | that the procedure works on hosted Supabase |
| G1 | P1–P9 green | `Reconcile` |
| G2 | `Reconcile` ended with `ok after-reconcile checks` | `Enum` |
| G3 | `Enum` ended with `ok enum check` | `Batch` |
| — | Always | credentials (owner only); the A9 decision; any stop-condition handling; any rollback (§5.3); app deployment |

---

## 12. Execution log

The script writes `levi-os-deploy-log.md` in the work folder (UTC time, stage, file, SHA-256,
result, exact error text) plus `backup.verified`, `applied-*.txt` markers and, if built, the
rollback file. After the deployment, copy the log into this section (or archive it beside the
dump, outside Git): **it is the only record of what was applied** (§3).

| Run | Target | Operator | Work folder | Outcome |
| --- | --- | --- | --- | --- |
| Local rehearsal 2026-11-28 | 3 disposable Supabase-like clusters (PG 18.6) | agent | temporary (deleted) | 43/43 (§14.2) |
| Hosted throwaway rehearsal | — | — | — | not done; replaced by an exact replica of the live schema (section 15) |
| Production 2026-11-29 to 2026-12-03 | `ecmetptkxmrpduqhmsxo` | agent, authorized by the owner in chat | `%USERPROFILE%\levi-deploy-20261129` | **8 of 8 files applied and verified (section 15)** |

---

## 13. Status — completed vs pending

| Item | State | Evidence |
| --- | --- | --- |
| File integrity (7 files) | ✅ verified 2026-11-28 | §2.2, `batch.sha256` |
| Full-chain migrations + 217 assertions | ✅ PG 18.6 local (and PG 17 earlier) | §14.1 |
| Deployment of the batch onto the audited-state proxy as non-superuser `postgres` | ✅ rehearsed | §14.2 |
| Order, enum isolation, single transactions, lock timeout, schema reload | ✅ executed by the script in rehearsal | §14.2 |
| Acceptance checks 9.1 automated and passing | ✅ | §14.2 |
| Database-level smoke tests | ✅ 22 checks | §14.2 |
| SQL suites on the deployed proxy | ✅ 217 assertions | §14.2 |
| Rollback procedure (atomic, exact) | ✅ rehearsed; old §5.2 command proven unsafe | §5.3, §14.2 |
| A9 detection before applying + optional remedy | ✅ rehearsed ("stock") | §4 P9 |
| Script guards (production ref, port 6543, work folder in repo) | ✅ tested with fake URLs, no connection | §14.3 |
| Hosted Supabase rehearsal (§5.4) | ⏳ **pending — needs a throwaway project (owner)** | — |
| Production preflight (read-only) | ⏳ pending — owner-run | — |
| Production backup + PITR confirmation | ⏳ pending — **no backup exists yet** (none found on this machine 2026-11-28) | — |
| Production execution, §9.2 app smoke tests | ⏳ not started | — |
| PowerShell 7 (`pwsh`) | ✅ rehearsed 2026-12-03 | `LEVI_POWERSHELL=pwsh.exe npm run db:rehearse -- --scenario=live` → 19/19 |

Limits of the evidence: the rehearsal's Supabase imitation is built from documented behaviour, not
from Supabase's images (no Docker here). It cannot prove the hosted `postgres` role's exact rights
on `auth`, PostgREST behaviour, or the production server version — §5.4 does. The audited remote
state is a point-in-time record; the production preflight is what confirms it.

---

## 14. Evidence (commands and results, 2026-11-28)

### 14.1 `npm run db:test`

```
PostgreSQL 18.6 ready (disposable local cluster on 127.0.0.1:<port>)
  applied  supabase/tests/00_bootstrap.sql
  applied  supabase/migrations/202609110001_initial_core.sql … 20261018090000_action_history_and_analytics.sql (11 files)
  ran      supabase/tests/10_engine_assertions.sql — 160 assertions
  ran      supabase/tests/11_quest_core_reconciliation.sql — 57 assertions
Database verification passed: 11 migrations applied, 217 assertions held.
```

Two harness fixes were needed to run it without Docker: the local cluster must run in UTC like a
hosted project (the engine test compares `current_date` with UTC-profile dates and failed at
`log_habit` "future calendar date" in a +05:30 session after 18:30 UTC), and `pg_ctl` must be
started with detached output on Windows (it otherwise blocks forever).

### 14.2 `npm run db:rehearse`

```
=== Scenario: rollback — A9 holds, seeded, deploy, smoke, rollback          (19 checks, all ✓)
    ✓ Preflight passes · Reconcile refuses before a verified backup · Backup · Reconcile · Enum · Batch · Verify
    ✓ re-running Batch re-applies nothing (markers) · every pre-batch row unchanged · smoke 22 checks
    ✓ Rollback without -ConfirmRollback refused · BuildRollback · no schema drop, handle_new_user kept
    ✓ an unlisted dependent makes the rollback fail as a whole, changing nothing
      (ERROR: cannot drop table daily_missions because other objects depend on it)
    ✓ Rollback · data, columns, policies, triggers, functions, grants and the enum equal the backup
      (xp_source back to {quest_completion,daily_mission,habit,milestone,bonus})
    ✓ sign-up still creates a profile · the batch can be deployed again after a rollback
=== Scenario: stock — A9 false, seeded, deploy, smoke, old restore command   (13 checks, all ✓)
    ✓ Preflight stops on A9, and only A9, before anything is applied
    ✓ after the optional owner-approved hardening file, Preflight passes
    ✓ … all stages … smoke 22 checks
    ✓ NEGATIVE (documents the old §5.2 command): it fails part-way and corrupts data —
      exit 1, 29 errors; 3 duplicate quest_steps, 2 duplicate profiles; batch tables left in place
=== Scenario: suites — A9 holds, empty, deploy, full SQL suites               (11 checks, all ✓)
    ✓ … all stages … both SQL test suites pass on the deployed proxy — 217 assertions
Rehearsal: 43/43 checks passed.
```

### 14.3 Guards (fake connection strings; no connection is attempted)

| Input | Result |
| --- | --- |
| production ref in the URL, no `-ConfirmProductionRef` | `The connection string points at the PRODUCTION project …` (both scripts) |
| port 6543 | `This is the transaction pooler (port 6543) …` |
| `-WorkDir` inside the repository | `WorkDir must be outside the repository …` |

### 14.4 Files

| Path | Role |
| --- | --- |
| `scripts/deploy/levi-os-deploy.ps1` | operator script (all stages, rollback, log) |
| `scripts/deploy/prepare-throwaway.ps1` | builds the audited state on a throwaway hosted project |
| `supabase/deploy/batch.sha256` | frozen hashes |
| `supabase/deploy/00_preflight.sql` | read-only premise checks |
| `supabase/deploy/10_after_reconcile.sql`, `20_after_enum.sql`, `30_after_batch.sql` | read-only acceptance checks |
| `supabase/deploy/optional_restore_default_privilege_hardening.sql` | A9 remedy (owner decision) |
| `supabase/deploy/rollback/01_remove_batch_objects.sql` | rollback part 1 |
| `supabase/deploy/rehearsal/*` | rehearsal-only environment, seed, smoke, negative fixture |
| `scripts/rehearse-deploy.mjs`, `scripts/lib/pg-sandbox.mjs`, `scripts/db-verify.mjs` | local rehearsal and verification harness |

---

## 15. Production execution record (2026-11-29 to 2026-12-03)

The owner authorized the agent to change the LEVI Leveling database, up to wiping it. It was not
wiped: the batch was applied to the existing tables through the Supabase connector.

**What the live project really looked like** (read-only, before any change)

- It is shared with Sunshine Home (`sh_*` tables and functions). Nothing of it was touched.
- LEVI Leveling held 1 profile and no quests, steps or XP.
- Its schema was not the stand-in used in section 14: it had `prevent_*` triggers, other policy
  names and column-level grants. The history had 6 rows, two of them Sunshine Home's.
- `complete_quest_step` was broken (`column reference "completed_at" is ambiguous`), so no quest
  step could be completed. File 1 replaced it.

Because of that the rehearsal was rebuilt from the exact live schema
(`supabase/deploy/rehearsal/10_live_replica_20261129.sql`): `live` 19/19, `live-rebuild` 13/13,
`live-suites` 11/11 (239 SQL assertions). The first rollback list failed on the replica and was fixed.

**Differences from the written procedure**

- No database password was available, so `levi-os-deploy.ps1` was not used against production. Each
  file ran as one transaction with the 5 s lock timeout; the enum file ran alone.
- No `pg_dump` exists. The backup was the profile row (saved outside the repository) and the schema
  replica. PITR availability was not confirmed.
- Comments outside function bodies, and a few inside them, were not sent. The fingerprint below
  therefore compares function bodies without comments.
- `supabase_migrations.schema_migrations` was not written (section 3).

| File | Result |
| --- | --- |
| 1 reconciliation | applied 2026-11-29; checks 9.1 items 1-5 passed |
| 2 enum `achievement` | applied 2026-11-29; committed value confirmed in a new session |
| 3 core loop engine | applied 2026-11-29 |
| 4 to 8 | applied 2026-12-03; PostgREST reload requested |

`20261203120000_device_connections.sql` (read-only "today" for Command Center) was applied the same way on
2026-12-03; `npm run db:fingerprint` includes it and matches production (54 functions, 21 relations).

**Verification** (of the 8-file batch)

- `supabase/deploy/fingerprint.sql` on production equals `npm run db:fingerprint` (replica plus the
  repository's files) for all 9 kinds: 51 functions, 174 columns, 81 constraints, 32 indexes, 27
  triggers, 25 policies, 20 relations, 6 views, 5 enums.
- A smoke test as the owner's `authenticated` role, rolled back on purpose: quest 1250 XP, mission
  1300, reopened 1250, habit, focus session, side quest 30, `day_summary`, `analytics_range`.
- Afterwards: 1 profile with its name, no leftover rows, Sunshine Home's rows present.

**Not verified:** the app's own screens against production, signed in (9.2).

**Undoing it:** `supabase/deploy/rollback/live_20261129_rebuild.sql` plus the saved profile row, in one
transaction, rehearsed as `live-rebuild`. It deletes everything written to LEVI Leveling since. Take a
`pg_dump` first.
