-- ===========================================================================
-- Money and lists.
--   * list_items      things to buy, watch and read
--   * money_entries   spending and income, in minor units (paise), one currency
--   * money_budgets   an optional monthly limit per category
--   * savings_goals / savings_deposits   targets; what is saved is always the
--                     sum of the deposits, never a typed-in balance
--
-- Rules that live here, not in the app:
--   * every row is private to its owner (RLS), and anon has no access at all;
--   * a list item is finished only through finish_list_item(), which can also
--     record what was paid, in the same transaction;
--   * XP is paid once per finished book or article (with a takeaway) and once
--     per reached savings goal. Spending never earns XP.
-- All functions use search_path = '' with fully-qualified names.
-- ===========================================================================

create table if not exists public.list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('buy', 'watch', 'read')),
  title text not null check (char_length(trim(title)) between 1 and 200),
  format text check (format is null
    or (kind = 'watch' and format in ('film', 'series', 'video'))
    or (kind = 'read' and format in ('book', 'article'))),
  priority text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  status text not null default 'planned' check (status in ('planned', 'active', 'done')),
  note text check (note is null or char_length(note) <= 500),
  url text check (url is null or (char_length(url) <= 1000 and url ~* '^https?://')),
  price_minor bigint check (price_minor is null or (kind = 'buy' and price_minor between 1 and 1000000000000)),
  progress_current integer not null default 0 check (progress_current between 0 and 100000),
  progress_total integer check (progress_total is null or progress_total between 1 and 100000),
  finished_on date,
  takeaway text check (takeaway is null or char_length(trim(takeaway)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (progress_total is null or progress_current <= progress_total),
  check ((status = 'done') = (finished_on is not null))
);
create index if not exists list_items_user_kind_idx on public.list_items (user_id, kind, status, created_at desc);

create table if not exists public.money_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('expense', 'income')),
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  category text not null check (category = lower(trim(category)) and char_length(category) between 1 and 40),
  note text check (note is null or char_length(trim(note)) between 1 and 200),
  entry_date date not null check (entry_date between date '2000-01-01' and date '2100-12-31'),
  list_item_id uuid references public.list_items(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists money_entries_user_date_idx on public.money_entries (user_id, entry_date desc, created_at desc);
create unique index if not exists money_entries_list_item_idx on public.money_entries (list_item_id) where list_item_id is not null;

create table if not exists public.money_budgets (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category text not null check (category = lower(trim(category)) and char_length(category) between 1 and 40),
  limit_minor bigint not null check (limit_minor between 1 and 1000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, category)
);

create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  target_minor bigint not null check (target_minor between 1 and 1000000000000),
  target_date date check (target_date is null or target_date between date '2000-01-01' and date '2100-12-31'),
  reached_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists savings_goals_user_idx on public.savings_goals (user_id, created_at);

create table if not exists public.savings_deposits (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  amount_minor bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 1000000000000),
  saved_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists savings_deposits_goal_idx on public.savings_deposits (goal_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
drop trigger if exists list_items_set_updated_at on public.list_items;
create trigger list_items_set_updated_at before update on public.list_items
  for each row execute function public.set_updated_at();
drop trigger if exists money_entries_set_updated_at on public.money_entries;
create trigger money_entries_set_updated_at before update on public.money_entries
  for each row execute function public.set_updated_at();
drop trigger if exists money_budgets_set_updated_at on public.money_budgets;
create trigger money_budgets_set_updated_at before update on public.money_budgets
  for each row execute function public.set_updated_at();
drop trigger if exists savings_goals_set_updated_at on public.savings_goals;
create trigger savings_goals_set_updated_at before update on public.savings_goals
  for each row execute function public.set_updated_at();

-- What earned XP stays on record, like missions and habits.
create or replace function public.assert_money_list_xp_kept()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.xp_ledger x where x.user_id = old.user_id and x.source_id = old.id) then
    raise exception 'This earned XP, so it stays on your record';
  end if;
  return old;
end $$;
revoke all on function public.assert_money_list_xp_kept() from public, anon, authenticated;
drop trigger if exists list_items_keep_awarded on public.list_items;
create trigger list_items_keep_awarded before delete on public.list_items
  for each row execute function public.assert_money_list_xp_kept();
drop trigger if exists savings_goals_keep_awarded on public.savings_goals;
create trigger savings_goals_keep_awarded before delete on public.savings_goals
  for each row execute function public.assert_money_list_xp_kept();

-- ---------------------------------------------------------------------------
-- Finishing and reopening a list item
-- ---------------------------------------------------------------------------
create or replace function public.finish_list_item(p_item_id uuid, p_takeaway text default null, p_paid_minor bigint default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_item public.list_items%rowtype;
  v_today date;
  v_takeaway text := nullif(trim(coalesce(p_takeaway, '')), '');
  v_xp integer;
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  select * into v_item from public.list_items where id = p_item_id and user_id = v_user for update;
  if not found then raise exception 'That item was not found'; end if;
  if v_item.status = 'done' then return 0; end if;
  if v_takeaway is not null and char_length(v_takeaway) > 2000 then raise exception 'Keep the takeaway to 2,000 characters'; end if;
  if p_paid_minor is not null and v_item.kind <> 'buy' then raise exception 'Only things to buy have a price'; end if;
  v_today := public.player_local_today(v_user);

  update public.list_items set status = 'done', finished_on = v_today, takeaway = coalesce(v_takeaway, takeaway),
    progress_current = coalesce(progress_total, progress_current)
  where id = p_item_id;

  if p_paid_minor is not null then
    insert into public.money_entries (user_id, kind, amount_minor, category, note, entry_date, list_item_id)
    values (v_user, 'expense', p_paid_minor, 'shopping', trim(v_item.title), v_today, p_item_id);
  end if;

  if v_item.kind = 'read' and v_takeaway is not null then
    v_xp := case when v_item.format = 'article' then 20 else 100 end;
    if public.award_xp(v_user, 'bonus'::public.xp_source, p_item_id, v_xp, left('Finished reading: ' || v_item.title, 200)) then
      return v_xp;
    end if;
  end if;
  return 0;
end $$;

-- Back on the list. The spending recorded with it is removed; XP already earned stays, and
-- finishing it again never pays twice.
create or replace function public.reopen_list_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.list_items set status = 'planned', finished_on = null
  where id = p_item_id and user_id = auth.uid() and status = 'done';
  if not found then raise exception 'That item is not finished'; end if;
  delete from public.money_entries where list_item_id = p_item_id and user_id = auth.uid();
end $$;

-- ---------------------------------------------------------------------------
-- Savings
-- ---------------------------------------------------------------------------
create or replace function public.add_saving(p_goal_id uuid, p_amount_minor bigint)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_goal public.savings_goals%rowtype;
  v_saved numeric;
  v_today date;
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  if p_amount_minor is null or p_amount_minor = 0 then raise exception 'Enter an amount'; end if;
  -- The lock makes two devices saving at once see each other's deposit.
  select * into v_goal from public.savings_goals where id = p_goal_id and user_id = v_user for update;
  if not found then raise exception 'That savings goal was not found'; end if;
  select coalesce(sum(d.amount_minor), 0) + p_amount_minor into v_saved
  from public.savings_deposits d where d.goal_id = p_goal_id;
  if v_saved < 0 then raise exception 'You can''t take out more than you saved'; end if;
  v_today := public.player_local_today(v_user);
  insert into public.savings_deposits (goal_id, amount_minor, saved_on) values (p_goal_id, p_amount_minor, v_today);
  if v_saved >= v_goal.target_minor and v_goal.reached_on is null then
    update public.savings_goals set reached_on = v_today where id = p_goal_id;
    if public.award_xp(v_user, 'milestone'::public.xp_source, p_goal_id, 200, left('Savings goal reached: ' || v_goal.name, 200)) then
      return 200;
    end if;
  end if;
  return 0;
end $$;

-- ---------------------------------------------------------------------------
-- Reading: totals come from the database, so long histories never get cut off
-- ---------------------------------------------------------------------------
create or replace function public.money_totals(p_from date, p_to date)
returns table (month date, kind text, category text, total_minor bigint, entries integer)
language sql stable security invoker set search_path = '' as $$
  select date_trunc('month', e.entry_date)::date, e.kind, e.category, sum(e.amount_minor)::bigint, count(*)::integer
  from public.money_entries e
  where e.user_id = auth.uid() and e.entry_date between p_from and p_to
  group by 1, 2, 3
  order by 1, 2, 4 desc, 3;
$$;

create or replace view public.savings_progress with (security_invoker = true) as
select g.id, g.user_id, g.name, g.target_minor, g.target_date, g.reached_on, g.created_at,
  coalesce((select sum(d.amount_minor) from public.savings_deposits d where d.goal_id = g.id), 0)::bigint as saved_minor
from public.savings_goals g;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
alter table public.list_items enable row level security;
alter table public.money_entries enable row level security;
alter table public.money_budgets enable row level security;
alter table public.savings_goals enable row level security;
alter table public.savings_deposits enable row level security;

drop policy if exists "list items are private" on public.list_items;
create policy "list items are private" on public.list_items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "money entries are private" on public.money_entries;
create policy "money entries are private" on public.money_entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "money budgets are private" on public.money_budgets;
create policy "money budgets are private" on public.money_budgets for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "savings goals are private" on public.savings_goals;
create policy "savings goals are private" on public.savings_goals for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "savings deposits follow owned goals" on public.savings_deposits;
create policy "savings deposits follow owned goals" on public.savings_deposits for select to authenticated
  using (exists (select 1 from public.savings_goals g where g.id = goal_id and g.user_id = (select auth.uid())));

revoke all on public.list_items, public.money_entries, public.money_budgets, public.savings_goals,
  public.savings_deposits, public.savings_progress from anon, authenticated;
grant select on public.list_items, public.money_entries, public.money_budgets, public.savings_goals,
  public.savings_deposits, public.savings_progress to authenticated;
grant delete on public.list_items, public.money_entries, public.money_budgets, public.savings_goals to authenticated;
-- Only the columns a person types. finished_on, takeaway, reached_on and list_item_id belong to the functions.
grant insert (kind, title, format, priority, note, url, price_minor, progress_total) on public.list_items to authenticated;
grant update (title, format, priority, status, note, url, price_minor, progress_current, progress_total) on public.list_items to authenticated;
grant insert (kind, amount_minor, category, note, entry_date) on public.money_entries to authenticated;
grant update (kind, amount_minor, category, note, entry_date) on public.money_entries to authenticated;
grant insert (category, limit_minor) on public.money_budgets to authenticated;
grant update (category, limit_minor) on public.money_budgets to authenticated;
grant insert (name, target_minor, target_date) on public.savings_goals to authenticated;
grant update (name, target_minor, target_date) on public.savings_goals to authenticated;

revoke all on function public.finish_list_item(uuid, text, bigint) from public, anon;
revoke all on function public.reopen_list_item(uuid) from public, anon;
revoke all on function public.add_saving(uuid, bigint) from public, anon;
revoke all on function public.money_totals(date, date) from public, anon;
grant execute on function public.finish_list_item(uuid, text, bigint) to authenticated;
grant execute on function public.reopen_list_item(uuid) to authenticated;
grant execute on function public.add_saving(uuid, bigint) to authenticated;
grant execute on function public.money_totals(date, date) to authenticated;
