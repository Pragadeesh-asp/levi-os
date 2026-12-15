-- ===========================================================================
-- Check-ins with Levi: sleep, movement, feelings, small things done, the day's main goal.
--   * check_ins       one row per thing told to Levi
--   * levi_settings   how Levi talks to this player, and what it may do
--
-- Rules that live here, not in the app:
--   * every kind has its own required columns, and nothing else may be filled in;
--   * a day has at most one sleep and one main goal; the goal is an ordinary mission;
--   * feelings never touch XP: nothing here writes to the ledger;
--   * AI help is off until the player turns it on;
--   * every row is private to its owner (RLS), and anon has no access at all.
-- Only adds two tables; nothing that exists is changed.
-- ===========================================================================

create table if not exists public.check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('sleep', 'move', 'feel', 'did', 'goal')),
  entry_date date not null check (entry_date between date '2000-01-01' and date '2100-12-31'),
  -- sleep: minutes after midnight, and how long
  bed_minute integer check (bed_minute between 0 and 1439),
  wake_minute integer check (wake_minute between 0 and 1439),
  quality integer check (quality between 1 and 3),
  -- sleep and move
  minutes integer check (minutes between 1 and 1440),
  -- move
  activity text check (activity in ('walk', 'jog', 'run', 'cycle', 'swim', 'gym', 'yoga', 'sport', 'dance')),
  meters integer check (meters between 1 and 1000000),
  steps integer check (steps between 1 and 200000),
  -- feel
  part text check (part in ('body', 'mind', 'day', 'spend')),
  score integer check (score between -3 and 3),
  reasons text[] not null default '{}' check (cardinality(reasons) <= 12),
  -- did, feel
  note text check (note = btrim(note) and char_length(note) between 1 and 300),
  -- goal
  mission_id uuid references public.daily_missions(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint check_ins_sleep check (kind <> 'sleep' or (minutes is not null or bed_minute is not null or wake_minute is not null)),
  constraint check_ins_move check ((kind = 'move') = (activity is not null)),
  constraint check_ins_feel check ((kind = 'feel') = (score is not null) and (kind = 'feel') = (part is not null)),
  constraint check_ins_did check (kind <> 'did' or note is not null),
  constraint check_ins_goal check ((kind = 'goal') = (mission_id is not null)),
  constraint check_ins_only check (
    (kind = 'sleep' or (bed_minute is null and wake_minute is null and quality is null))
    and (kind = 'move' or (meters is null and steps is null))
    and (kind in ('sleep', 'move') or minutes is null)
    and (kind = 'feel' or cardinality(reasons) = 0)
    and (kind in ('did', 'feel') or note is null))
);
create unique index if not exists check_ins_one_a_day on public.check_ins (user_id, entry_date, kind) where kind in ('sleep', 'goal');
create index if not exists check_ins_user_day_idx on public.check_ins (user_id, entry_date desc, created_at desc);
create index if not exists check_ins_mission_idx on public.check_ins (mission_id) where mission_id is not null;

create table if not exists public.levi_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  style text not null default 'friendly' check (style in ('friendly', 'genz', 'calm', 'coach', 'roast', 'straight')),
  tease integer not null default 1 check (tease between 0 and 2),
  simple_words boolean not null default false,
  bed_minute integer not null default 1380 check (bed_minute between 0 and 1439),
  wake_minute integer not null default 420 check (wake_minute between 0 and 1439),
  ai_help boolean not null default false,
  -- What the player answered to "did you mean?", so Levi asks only once.
  taught jsonb not null default '{}' check (jsonb_typeof(taught) = 'object' and pg_column_size(taught) < 16000),
  created_at timestamptz not null default now()
);

-- A goal can only point at one of the player's own missions.
create or replace function public.check_in_goal_is_mine()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.mission_id is not null and not exists (select 1 from public.daily_missions m where m.id = new.mission_id and m.user_id = new.user_id) then
    raise exception 'That mission does not exist';
  end if;
  return new;
end $$;
revoke all on function public.check_in_goal_is_mine() from public, anon, authenticated;
drop trigger if exists check_ins_goal_is_mine on public.check_ins;
create trigger check_ins_goal_is_mine before insert on public.check_ins for each row execute function public.check_in_goal_is_mine();

alter table public.check_ins enable row level security;
alter table public.levi_settings enable row level security;
drop policy if exists "check-ins are private" on public.check_ins;
create policy "check-ins are private" on public.check_ins for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "levi settings are private" on public.levi_settings;
create policy "levi settings are private" on public.levi_settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.check_ins, public.levi_settings from anon, authenticated;
grant select, insert, delete on public.check_ins to authenticated;
grant update (reasons) on public.check_ins to authenticated;
grant select, insert, update on public.levi_settings to authenticated;
