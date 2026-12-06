-- ===========================================================================
-- Split bills: "spent 600 on dinner, split with Arun and Priya".
--   * money_shares   what someone owes you for a bill you paid, until they pay back
--
-- Rules that live here, not in the app:
--   * a split is saved only through split_bill(), which records your own share as
--     spending and everyone else's share as owed, in one transaction;
--   * shares split the total evenly; whatever cannot be split evenly is yours;
--   * deleting the spending deletes what was owed for it;
--   * a share can only be marked paid back (or not), never edited into something else;
--   * every row is private to its owner (RLS), and anon has no access at all.
-- Splitting never earns XP. All functions use search_path = '' with fully-qualified names.
-- ===========================================================================

create table if not exists public.money_shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_id uuid not null references public.money_entries(id) on delete cascade,
  person text not null check (person = trim(person) and char_length(person) between 1 and 60),
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  settled_on date check (settled_on is null or settled_on between date '2000-01-01' and date '2100-12-31'),
  created_at timestamptz not null default now()
);
create index if not exists money_shares_user_open_idx on public.money_shares (user_id, settled_on, created_at desc);
create index if not exists money_shares_entry_idx on public.money_shares (entry_id);

create or replace function public.split_bill(
  p_total_minor bigint,
  p_people text[],
  p_category text default 'other',
  p_note text default null,
  p_date date default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date;
  v_date date;
  v_people text[];
  v_count integer;
  v_share bigint;
  v_mine bigint;
  v_category text := lower(trim(coalesce(p_category, '')));
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_entry uuid;
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  if p_total_minor is null or p_total_minor < 1 or p_total_minor > 1000000000000 then raise exception 'Enter the amount of the bill'; end if;
  -- Names are trimmed; blanks and repeats (in any letter case) are dropped.
  select array_agg(name order by first_seen) into v_people
  from (
    select min(trim(p)) as name, min(ord) as first_seen
    from unnest(coalesce(p_people, '{}'::text[])) with ordinality as t(p, ord)
    where trim(coalesce(p, '')) <> ''
    group by lower(trim(p))
  ) named;
  v_count := coalesce(array_length(v_people, 1), 0);
  if v_count = 0 then raise exception 'Say who you split it with'; end if;
  if v_count > 20 then raise exception 'Split with at most 20 people'; end if;
  if exists (select 1 from unnest(v_people) n where char_length(n) > 60) then raise exception 'Keep each name to 60 characters'; end if;
  v_share := p_total_minor / (v_count + 1);
  if v_share < 1 then raise exception 'That amount is too small to split'; end if;
  v_mine := p_total_minor - v_share * v_count;
  if v_category = '' then v_category := 'other'; end if;
  if char_length(v_category) > 40 then raise exception 'Keep the category to 40 characters'; end if;
  if v_note is not null and char_length(v_note) > 200 then raise exception 'Keep the note to 200 characters'; end if;
  v_today := public.player_local_today(v_user);
  v_date := coalesce(p_date, v_today);
  if v_date > v_today then raise exception 'A bill cannot be in the future'; end if;
  if v_date < date '2000-01-01' then raise exception 'That date is too long ago'; end if;

  insert into public.money_entries (user_id, kind, amount_minor, category, note, entry_date)
  values (v_user, 'expense', v_mine, v_category, v_note, v_date)
  returning id into v_entry;

  insert into public.money_shares (user_id, entry_id, person, amount_minor)
  select v_user, v_entry, n, v_share from unnest(v_people) n;

  return v_entry;
end $$;

alter table public.money_shares enable row level security;
drop policy if exists "money shares are private" on public.money_shares;
create policy "money shares are private" on public.money_shares for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.money_shares from anon, authenticated;
grant select, delete on public.money_shares to authenticated;
grant update (settled_on) on public.money_shares to authenticated;

revoke all on function public.split_bill(bigint, text[], text, text, date) from public, anon;
grant execute on function public.split_bill(bigint, text[], text, text, date) to authenticated;
