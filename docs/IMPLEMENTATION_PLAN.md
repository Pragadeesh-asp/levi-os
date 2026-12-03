# LEVI Leveling — Implementation Plan

An ordered, executable roadmap for finishing LEVI Leveling — **not** replacing it.

**Statuses:** ✅ verified (a command or route was actually exercised) · 🟡 partial
(something real exists, something real is missing) · ⏭ not started · 🔒 needs the project
owner (credentials, cost, or a production write).

_Last verified: 2026-10-18 · `npm run lint` · `npm run typecheck` · `npm test` (89 passed)
· `npm run db:test` (10 migrations, 160 assertions) · `npm run build`._

---

## Status at a glance — the twelve capabilities of the finished vision

| # | Capability | Status | One-line truth |
| --- | --- | --- | --- |
| 1 | Remote Supabase integration & production verification | 🔒 ⏭ | Migrations are proven on a throwaway Postgres, never on the project. |
| 2 | Mission undo/redo + historical day reviews | ✅ | Undo for skip/block, reopen for complete, `/review?date=` read-only. |
| 3 | Habit backfill | ✅ | Past days can be logged; the future is rejected by the database. |
| 4 | Focus sessions | ✅ | Measured sessions, one running per user, discard for interruptions, no XP. |
| 5 | Persistent mission ordering | ✅ | `reorder_missions` + ↑/↓; the saved order is the order, priority is a label. |
| 6 | Finance tracking (DB + UI) | 🟡 | Exact money engine is tested; no table, action or screen. |
| 7 | Journaling and weekly reviews | ⏭ | Nothing stored; the quest engine is not a journal. |
| 8 | Career and learning management | 🟡 | Modelable on the quest engine today; no module of its own. |
| 9 | Knowledge library | ⏭ | Nothing stored. |
| 10 | Scripture and prayer journal | ⏭ | Only as a habit schedule ("every Mon/Wed/Fri"); no entries. |
| 11 | Read-only AI advisor | ⏭ | No code, no key. Constraints are already decided (Part 2.11). |
| 12 | Advanced analytics and personalization | ✅ | 14-day trend, 7-day totals, XP by source, append-only action history. |

---

## Part 1 — What is already verified (do not rebuild)

| Phase | Outcome | Evidence |
| --- | --- | --- |
| 0 — Verification foundation ✅ | every migration applied to an empty Postgres, then asserted; CI runs it | `scripts/db-verify.mjs`, `npm run db:test` → **10 migrations / 160 assertions**, `.github/workflows/ci.yml` |
| 1 — Canonical arithmetic ✅ | one formula per concern, in TS **and** SQL: levels, XP awards, streaks/consistency, calendar dates, money, input cleaning, analytics totals | `src/lib/{progression,habits,finance,dates,input-validation,analytics}.ts` + `src/lib/*.test.ts` (89 tests) |
| 2 — Quest engine ✅ | main quests → subquests → evidenced steps; derived progress; the runtime ambiguity is fixed | `complete_quest_step`, `quest_progress`, assertions |
| 3 — Core daily loop ✅ | missions (planned → active → completed/skipped/blocked, reasons required) and habits (scheduled weekdays, per-day logs, streaks, archive) | `set_mission_status`, `log_habit`, `habit_summary`, assertions |
| 4 — Real-data Command Center ✅ | every screen reads RLS-scoped records (or shows an empty state); no mock data | `/dashboard`, `/missions`, `/habits`, `/quests`, `/settings`, `/review` all build as `ƒ` |
| 5 — Daily loop completed ✅ | undo/redo, historical day review, backfill guard | Part 2.2, 2.3 below; 15 new assertions |
| 6 — Focus + ordering ✅ | measured focus sessions with no XP; one strict order per day, owned by an RPC | Part 2.4, 2.5 below; 38 new assertions |
| 7 — Analytics + action history ✅ | one local-day range read model; append-only, content-free audit events written by triggers | Part 2.12 below; 38 new assertions |

**Phase 5 detail (delivered in this stage):**

- **Undo.** A skipped or blocked mission now offers *Undo* → back to `planned`
  (`setMissionStatus` with `status: planned`). The retracted reason is cleared, because
  the mission was not really skipped. A completed mission still offers *Reopen*, which
  withdraws its XP without duplicating it.
- **Historical day review.** `/review?date=YYYY-MM-DD` renders one finished day:
  XP recorded (awarded / adjusted / net), missions by status, habits logged vs expected,
  achievements unlocked. Every number comes from the new `day_summary(date, time_zone)`
  SQL function — the UI computes nothing. A future date is clamped to today
  (`src/lib/review.ts`, unit-tested).
- **Habit backfill.** Each habit card has a "Backfill another day" control (date + result).
  `log_habit` now rejects a **future** calendar date (using the caller's stored IANA zone)
  and a missing date; backfilling a past day still awards its 20 XP exactly once.

**Phase 6 detail (delivered in this stage):**

- **Focus sessions.** `/focus` starts and ends a measured session; `/review` shows the day's
  sessions beside the totals. The database owns both timestamps, at most one session can be
  open per user (partial unique index), ending twice is a no-op, and a session that was left
  running can be *discarded*: the row stays, the time does not count.
- **No XP, deliberately.** Minutes on a clock are not evidence of an outcome, and a
  per-minute reward is trivial to farm. The plan's earlier sketch (1 XP per 10 recorded
  minutes) was rejected; assertions prove the focus RPCs write nothing to `xp_ledger`.
- **Persistent ordering.** `reorder_missions(date, ids)` rewrites one day's positions to
  `0..n-1` from a complete, duplicate-free, owner-only list. `/missions` no longer sorts by
  priority: priority is a badge, ↑/↓ move a mission, and the Command Center's "next up" is
  the top of the same saved order.

**Phase 7 detail (delivered in this stage):**

- **Action history, not a second ledger.** `action_log` records only transitions nothing
  else stores: mission created / status-changed / deleted, habit logged / un-logged /
  archived / restored / deleted, and time-zone changes. Focus sessions, quest steps,
  achievements and XP already have authoritative tables, so they are read from there and
  never copied. Events carry a subject pointer and structured state only — no titles,
  notes, outcomes or evidence.
- **Written where the change happens.** Security-definer triggers on the four source tables
  write the rows, so a future write path cannot forget; idempotent RPC calls produce no
  duplicate event. Clients hold SELECT only, and an immutability trigger refuses direct
  mutation. Account deletion cascades the private history away safely.
- **One range definition.** `analytics_range(from, to, tz)` returns one row per local day,
  including empty days. `day_summary` is its single-day case (all 122 earlier assertions
  still prove it), and the review's seven-day context comes from the same function.
  `xp_by_source` reports awards, adjustments and net per source.
- **Screens, not dashboards-for-their-own-sake.** The Command Center adds a 14-day net-XP
  trend with 7-day totals, the XP-source split and recent activity; the day review adds the
  seven days ending on that date (with the previous seven for comparison) and the events
  recorded that day. Both use existing panels and CSS — no charting dependency, and the
  only arithmetic added is `src/lib/analytics.ts`, unit-tested.

---

## Part 2 — The remaining work, area by area

### 2.1 Remote Supabase integration and production verification 🔒

- **Exists:** 9 migrations that apply cleanly, in order, to an empty Postgres; a fully
  asserted engine; a linked project ref in `supabase/.temp/`.
- **Missing:** the migrations have never been applied to the project; the remote schema and
  data are unknown; auth email delivery is unverified; no deployed smoke test exists.
- **Evidence required:** a rehearsal (`supabase db push --dry-run`), a backup (`pg_dump`),
  the push itself, then the checklist in Part 4 executed against the real project.
- **Rule:** nothing in this repository writes to the remote database. This step is
  owner-run, once, deliberately.

### 2.2 Mission undo/redo and historical day reviews ✅

- **Exists:** undo (skip/block → planned), reopen (complete → active, XP withdrawn),
  `day_summary` + `/review`, date navigation, XP-attribution honesty ("XP belongs to the day
  it was recorded").
- **Since Stage C:** the append-only `action_log` now records the mission transitions
  (create, skip, block, undo, reopen, delete) that previously left no trace, and `/review`
  shows the seven days ending on the reviewed date. A *weekly review* with notes and
  next-week planning, and multi-step undo, are still Stage D work — the log makes them
  possible, but neither is built.
- **Evidence:** assertions _"a backfilled day reports the log…"_, _"the XP net of a day
  always equals its awards plus its adjustments"_, _"another user's day summary is empty"_;
  `src/lib/review.test.ts`.

### 2.3 Habit backfill ✅

- **Exists:** the control on every habit card, a database-side future-date guard, one XP
  award per day, and an explicit "Not done (breaks the streak)" option so a miss can be
  recorded honestly.
- **Missing:** nothing functional. A calendar heat-map of logged days would make backfill
  more usable — that belongs to 2.12.

### 2.4 Focus sessions ✅

- **Exists:** `focus_sessions`, `start_focus_session` / `end_focus_session`,
  `focus_summary(date, time_zone)`, the `/focus` screen, a Focus panel on `/review`, and
  assertions for every rule.
- **Design decisions (delivered):** one open session per user via a partial unique index;
  duration from the server's `now()` timestamps only; ending is idempotent; an interrupted
  session is *discarded* (kept as a record, counted as zero); a session belongs to the local
  day it started on; mission links are optional and ownership-checked twice (RPC + trigger).
- **Deliberately not built:** XP for focus time. The earlier sketch (1 XP per completed 10
  minutes, capped) would reward elapsed time rather than an outcome and is trivially
  farmable. A future rule needs its own migration and its own assertions.
- **Evidence:** _"starting a focus session opens exactly one…"_, _"a second focus session is
  rejected while one runs"_, _"ending an already-ended session is a no-op…"_, _"a discarded
  session contributes no focused time"_, _"focus sessions award no XP…"_, _"another user sees
  no focus sessions"_; `src/lib/focus.test.ts`, `src/lib/dates.test.ts` (local clock times).
- **Missing (not required here):** a live authenticated click-through; a native reminder to
  end a forgotten session (the UI warns after 12 h instead).

### 2.5 Persistent mission ordering ✅

- **Exists:** `reorder_missions(p_mission_date, p_ids uuid[])`, ↑/↓ on every open mission,
  and a list that renders in the stored order on `/missions` and in the Command Center's
  "next up".
- **Rule:** the array must be every mission of that local day, exactly once, all owned by
  the caller; positions are renumbered `0..n-1` in one transaction. `position` is no longer
  in the client's column-level update grant, so the RPC is the only way to write it.
- **Safety:** a stale form sends a mission id that is no longer open → the action re-reads
  the day and changes nothing; a mission created between that read and the RPC makes the
  order incomplete → the RPC rejects it and the user retries. Neither case corrupts the
  order.
- **Evidence:** _"the stored order is exactly the order that was requested…"_, _"positions
  are renumbered to 0..n-1…"_, duplicate / partial / foreign / other-day rejection,
  _"reordering preserves the state of completed and skipped missions"_, _"reordering never
  awards or removes XP"_, _"positions are only writable through reorder_missions"_;
  `src/lib/ordering.test.ts`.

### 2.6 Finance tracking with database integration and UI 🟡

- **Exists:** `src/lib/finance.ts` — exact integer minor units, ISO-4217 exponents,
  `budgetUsage`, 11 unit tests. **No table, action or screen.**
- **Missing (Stage F):** `accounts`, `transactions(amount_minor bigint, currency char(3),
  occurred_on date, category, note)`, `budgets`. Balances must be **derived** views, never
  stored columns. Constraints in the schema: `char_length(currency) = 3`,
  `amount_minor <> 0`, `budget period` ∈ a closed set.
- **Evidence required:** an assertion that the balance view equals the sum of its rows after
  inserts, edits and deletions; unit tests reused unchanged; a screen that shows only real
  rows.

### 2.7 Journaling and weekly reviews ⏭

- **Missing (Stage D):** `journal_entries(id, user_id, entry_date date, kind, title, body,
  tags text[], created_at)` with RLS and one entry per (user, date, kind) if a daily log is
  wanted; weekly reviews as a **derived snapshot** (the numbers come from
  `day_summary`/`player_stats`, the prose is the user's).
- **Rule:** a review note is a record attached to real numbers; it must never become a
  second source of truth for XP, streaks or missions.
- **Evidence required:** assertions for "a private entry is invisible to another user" and
  "a weekly review cites the same totals the ledger reports".

### 2.8 Career and learning management 🟡

- **Exists:** the quest engine already models the shape ("Become Job Ready" → subquests →
  evidenced steps) and `/quests` renders it with derived progress.
- **Missing (Stage E):** a module that names the career/learning concepts rather than
  adding a parallel progression system: applications (company, stage, next action, date),
  skills with a self-rated level and evidence links, and study sessions that reuse focus
  sessions and habits instead of a new XP source.
- **Rule:** no new XP source without a decision recorded in `docs/ARCHITECTURE.md` §2.

### 2.9 Knowledge library ⏭

- **Missing (Stage E):** `resources(id, user_id, title, url, kind, status, tags text[],
  notes, quest_id, created_at)` with RLS; a capture → triage → apply loop where "applied"
  links to a quest step or journal entry. Search can start as an `ilike` filter; no
  embeddings, no new dependency.

### 2.10 Scripture and prayer journal ⏭

- **Exists:** a habit can already schedule scripture reading (e.g. Mon/Wed/Fri) and its
  streak is real.
- **Missing (Stage D):** entries with `kind in ('scripture','prayer','reflection')`, an
  optional passage reference, and private RLS. This is the journal table from 2.7 with a
  kind — do not build a second one.
- **Rule:** reading is not a performance metric; a journal entry awards no XP. Only a
  habit day (already modelled) does.

### 2.11 Read-only AI advisor ⏭

- **Missing:** everything, including a provider key (owner action) — so this is
  **partially blocked**, though the read-only half can be built first.
- **Already decided:** the advisor may **read** a stats snapshot (`player_stats`,
  `day_summary`, recent missions and habits) and produce prose; it must **never** write XP,
  missions, habits or journal entries. Its suggestions are drafts the user confirms
  explicitly, and the prompt/response pair is stored as a record so advice is auditable.
- **Safe order:** build the snapshot + a "draft a plan for tomorrow" action that stores a
  *draft* (no side effects), then add the provider call behind an env var. Without the key
  the feature degrades to an empty state, exactly like `ConfigurationNotice`.

### 2.12 Advanced analytics and personalization ✅

- **Delivered:** `analytics_range(from, to, tz)` — one row per local day with XP awarded /
  adjusted / net, missions by status, habits expected / logged, quest steps, focus sessions
  and completed focus seconds, and achievements. `day_summary` is now its single-day case.
  `xp_by_source` groups the ledger by source. The Command Center shows a 14-day net-XP
  trend, 7-day totals, the source split and recent activity; the day review shows the seven
  days ending on that date and the events recorded on it.
- **Not built (deliberate):** a per-mission "what you finish when" personalisation model and
  a habit heat-map. Both are derivable from the same rows later; neither is needed to answer
  "how did the last N days go?", and adding them now would crowd the two screens. No
  charting dependency was introduced — the bars are existing CSS.

---

## Part 3 — The safest order of work

Ordered by **safety and verifiability**, not by ambition. Each stage is additive, fully
testable from the repository, and leaves the application working.

| Stage | Work | Why it is safe | Verification |
| --- | --- | --- | --- |
| **A** ✅ **done** | 2.2 undo/redo + day review, 2.3 backfill guard | additive migration; no existing table altered destructively; no new dependency | `db:test` 8 / 84, `npm test` 62, build |
| **B** ✅ **done** | 2.4 focus sessions, 2.5 mission ordering | new table + RPCs; `position` moved out of the client grant so ordering is RPC-only | `db:test` 9 / 122, `npm test` 75, build |
| **C** ✅ **done** | 2.12 analytics, 2.2 action history | one new append-only table + triggers, plus read-only RPCs/views; no existing row rewritten | `db:test` 10 / 160, `npm test` 89, build |
| **D** *(next)* | 2.7 journal + weekly review, 2.10 scripture/prayer as journal kinds | one new table, RLS, no XP path | assertions for privacy and "review cites ledger totals" |
| **E** | 2.8 career/learning, 2.9 knowledge library | new tables that link to existing quests; no new XP source | assertions for ownership + link integrity |
| **F** 🔒 | 2.6 finance, 2.11 AI advisor | finance needs the owner's real data to be useful; the advisor needs a key | finance: balance-view assertions; advisor: no-write assertion |
| **G** 🔒 | 2.1 remote integration + production smoke test | **only** step that touches the live project and cannot be undone by a `git checkout` | Part 4 checklist, run against the project |

**Why remote integration is last, not first.** It has the highest *impact* but the lowest
*safety*: it is the only step that writes to the live database, it needs credentials this
session does not have, and it cannot be re-run blindly. Every extra migration also increases
what has to be applied in one go — so the honest sequence is: finish the schema the product
needs **or** apply the current, already-asserted 10 migrations deliberately and then keep
shipping additively. Both are safe; the unsafe version is pushing migrations while nobody is
watching the production data. Part 4 makes either choice verifiable.

---

## Part 4 — Production verification checklist (owner-run, once)

The repository cannot prove the remote state. This is the smallest checklist that does.

**Before**

1. `supabase link --project-ref <ref>` (already linked per `supabase/.temp/`).
2. `supabase db push --dry-run` — inspect that exactly the 10 migrations in
   `supabase/migrations/` will be applied, in timestamp order (the newest adds `action_log`,
   `action_history`, `analytics_range` and `xp_by_source`).
3. Back up: `pg_dump "$DATABASE_URL" > levi-backup-<date>.sql` (schema + data).
4. Confirm the two public env vars are set in the deployment
   (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).

**Apply**

5. `supabase db push` (or paste the files in the SQL editor in the same order).

**Smoke test on the deployed app (each line is one real action)**

6. Magic link sign-in lands on `/dashboard` with level 1 and 0 XP.
7. `/missions` — create a mission, Start, Complete → `+50 XP`; Reopen → XP removed; Complete
   again → exactly `+50 XP` (not 100). Move it ↓ and refresh: the order persists.
8. `/missions` — skip a mission with a reason, then **Undo** it back to `planned`.
9. `/habits` — create a habit, Log today (+20), Undo today (−20), Log today again (+20).
10. `/habits` — "Backfill another day" for yesterday → the log lands on yesterday; choosing a
    date in the future is refused by the database.
11. `/review` — today and yesterday both render; a future `?date=` clamps to today; the XP
    line matches the ledger entries you just created.
12. `/focus` — start a session (optionally linked to a mission); a second start is refused;
    End records the elapsed time and awards **no XP**; start another, let it run, then
    **Discard** → it stays listed, marked discarded, and "Focused today" does not move.
13. `/review` — the focus tile and the day's sessions appear; a discarded session is listed
    but contributes no time.
14. `/dashboard` — the momentum panel shows a 14-day bar row and the 7-day totals for the
    actions you just performed; the XP-source rows add up to lifetime XP; "Recent activity"
    lists the mission and habit transitions with their local times.
15. `/review` — the "Seven days ending" panel matches the days' data; "Recorded on this day"
    lists today's mission/habit events. Open a date before the migration was applied: the
    empty state must say the history is not retroactive, not fake old events.
16. `/quests` — complete a step (evidence required), then a whole subquest → `+250 XP`.
17. `/settings` — change the time zone; an invalid zone is rejected.
18. Sign out → `/auth/signout` is POST-only and redirects to `/login`.
19. Second account: it must see **none** of the first account's missions, habits, focus
    sessions, XP, activity history or analytics, and a crafted reorder of the first
    account's missions must be rejected.

**After**

20. Record the output of steps 6–19 in this file (or `docs/FEATURE_STATUS.md`) with a date.
    Anything not executed stays ⏭ — never marked verified from inspection.

---

## Part 5 — Cross-cutting rules for every new phase

- A new rule that matters ships as a constraint/trigger/RPC **and** an assertion in
  `supabase/tests/10_engine_assertions.sql`.
- New arithmetic lives in a pure module with unit tests, never inline in a component, and is
  mirrored in SQL where the database is the authority.
- A page either shows real records or an explicit empty state — never sample data.
- Destructive operations stay blocked wherever XP or history would be lost; corrections are
  appended, not rewritten.
- No new dependency is added for something the platform and the existing CSS can already do.
