# LEVI Leveling

Formerly LEVI OS. The repository, scripts, folder and database keep the old `levi-os` identifiers.

An evidence-based personal operating system. Every number on screen is derived from a
record you actually saved — XP is an append-only ledger, levels and streaks are computed
from it, and nothing is ever hard-coded or sampled.

## Documentation

| Document | Contents |
| --- | --- |
| [`docs/PROJECT_AUDIT.md`](docs/PROJECT_AUDIT.md) | what the repo contained, defects found (with evidence), risks |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | layering, the XP model, the level formula, the streak rule, RLS |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) | the ordered roadmap (done ✅ and next ⏭) |
| [`docs/FEATURE_STATUS.md`](docs/FEATURE_STATUS.md) | per-feature status with verification evidence |

## What works today

- **Auth** — password, with an emailed code if you forget it; only the owner's email gets in ([`docs/ONLINE.md`](docs/ONLINE.md)).
- **Every device** — installs on Windows, macOS, Linux, Android, iOS and iPadOS.
- **Today** (`/dashboard`, formerly "Command Center") — level, XP progress, today's missions, habits due,
  active quests, recent XP and achievements, plus a 14-day momentum trend, XP by source and
  recent activity, all from real records.
- **Missions** (`/missions`) — plan any calendar day; complete, skip or block with a
  reason; reorder the day with ↑ / ↓ and the order is saved; carried-over work is surfaced.
- **Habits** (`/habits`) — weekday schedules, per-day logging, real streaks and 30-day
  consistency, archive/restore that keeps history, and backfill for a past day.
- **Quests** (`/quests`) — main quest → subquest → evidenced step, with derived progress.
- **Focus** (`/focus`) — start and end a measured session (optionally linked to a mission);
  at most one runs at a time, a session left running can be discarded, and no XP is awarded
  for time alone.
- **Day review** (`/review?date=`) — a read-only record of one finished day: XP recorded,
  missions by status, habits logged vs expected, focus sessions, achievements unlocked, the
  seven days ending on that date, and the events the action history recorded that day.
- **Places** (`/places`) — tap when you are at church, the library, the gym; weekly goals and weeks in a row.
  Location is optional, asked for only on a button press, and never tracked.
- **Journal** (`/journal`) — one entry a day with a mood; looks back, and shows which habits go with better days.
  Private: never sent to the AI. Two devices writing the same day never overwrite each other.
- **Learning** (`/learning`) — subjects, study time, and questions that come back after growing gaps.
- **Money** (`/money`) — spending and income in rupees, monthly limits per category, savings goals with a
  monthly plan. Typed in by hand; never sent to the AI.
- **Lists** (`/lists`) — to buy, to watch and to read. Buying can record the spending; finishing a book
  with a takeaway earns XP.
- **Quick add** (the **+** button, or the Q key) — “coffee 80”, “read Atomic Habits”, “call mom tomorrow”.
- **Settings** (`/settings`) — display name and a server-validated IANA time zone.

## Local setup

1. **Environment.** Copy `.env.example` to `.env.local` and set
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the publishable
   key only — never a service-role key).
2. **Database.** Apply every file in `supabase/migrations/` to your Supabase project in
   timestamp order. Migrations are additive and replayable; the sequence has been applied
   from empty and asserted by `npm run db:test`.
   > The migrations in this repository have **not** been pushed to any remote project.
   > Confirm the target project's current schema before applying them.
3. **Install and run.** `npm install` then `npm run dev`.

> On PowerShell, use `npm.cmd run <script>` if the execution policy blocks `npm.ps1`.

## Verification

Run these before trusting any change; they are exactly what CI runs.

```bash
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm test            # Vitest unit tests (pure domain engines)
npm run db:test     # applies ALL migrations to a throwaway Postgres + the SQL assertions
npm run build       # production build; app routes must be dynamic (ƒ)
```

`npm run db:test` needs Docker (it pulls `postgres:17-alpine`, uses a tmpfs data dir,
reads no credentials and removes the container afterwards). It is the check that proves
the SQL layer — including the XP ledger rules — actually behaves as documented.

## Project layout

```
src/app/(app)/        signed-in shell + dashboard, missions, habits, quests, focus, review, settings
src/app/(auth|login)  auth callback, sign out, magic-link login
src/components/       UI building blocks (ui.tsx, ActionForm, MissionCard, HabitCard, nav)
src/lib/              pure engines (progression, habits, finance, dates, focus, ordering,
                      analytics, validation) + data access (queries, auth) and action results
src/types/database.ts hand-written Supabase types checked against the migrations
supabase/migrations/  the schema and the XP engine
supabase/tests/       SQL assertions run by `npm run db:test`
scripts/db-verify.mjs the ephemeral-database harness
```
