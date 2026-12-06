-- ===========================================================================
-- Personal setup: everyone's own spending categories, and the first-time welcome.
--   * spending_categories   the player's own categories: a name, a picture, a colour and
--                           the extra words that mean it ("fuel" for petrol)
--   * profiles.onboarded_at when the player finished (or skipped) the welcome questions
--
-- Rules that live here, not in the app:
--   * a category name is stored one way only (trimmed, lower case) and is unique per player;
--   * renaming a category renames it on every entry and limit that uses it, in one transaction,
--     and refuses to merge into a name that is already taken;
--   * every row is private to its owner (RLS), and anon has no access at all.
-- Accounts that already exist count as set up, so nobody is sent through the welcome twice.
-- All functions use search_path = '' with fully-qualified names.
-- ===========================================================================

alter table public.profiles add column if not exists onboarded_at timestamptz;
update public.profiles set onboarded_at = coalesce(onboarded_at, now());
grant select (onboarded_at) on public.profiles to authenticated;

create table if not exists public.spending_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (name = lower(btrim(name)) and char_length(name) between 1 and 40),
  icon text not null default 'tag' check (icon ~ '^[a-z]{2,12}$'),
  color text not null default '#8f8df7' check (color ~ '^#[0-9a-f]{6}$'),
  words text[] not null default '{}' check (cardinality(words) <= 20),
  pinned boolean not null default true,
  position integer not null default 0 check (position between 0 and 1000),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
create index if not exists spending_categories_user_idx on public.spending_categories (user_id, position);

alter table public.spending_categories enable row level security;
drop policy if exists "spending categories are private" on public.spending_categories;
create policy "spending categories are private" on public.spending_categories for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.spending_categories from anon, authenticated;
grant select, insert, delete on public.spending_categories to authenticated;
grant update (icon, color, words, pinned, position) on public.spending_categories to authenticated;

-- Renames a category everywhere it is used. The name itself is only changed here.
create or replace function public.rename_spending_category(p_id uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old text;
  v_new text := lower(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')));
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  if char_length(v_new) not between 1 and 40 then raise exception 'A category name must be 1 to 40 characters'; end if;
  select name into v_old from public.spending_categories where id = p_id and user_id = v_user for update;
  if v_old is null then raise exception 'That category no longer exists'; end if;
  if v_old = v_new then return; end if;
  if exists (select 1 from public.spending_categories where user_id = v_user and name = v_new) then
    raise exception 'You already have a category called %', v_new;
  end if;
  if exists (select 1 from public.money_budgets where user_id = v_user and category = v_new) then
    raise exception 'A spending limit already uses the name %', v_new;
  end if;
  update public.spending_categories set name = v_new where id = p_id;
  update public.money_entries set category = v_new where user_id = v_user and category = v_old;
  update public.money_budgets set category = v_new where user_id = v_user and category = v_old;
end $$;

-- Marks the welcome questions as done (or skipped).
create or replace function public.finish_welcome()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication is required'; end if;
  update public.profiles set onboarded_at = coalesce(onboarded_at, now()) where id = auth.uid();
end $$;

revoke all on function public.rename_spending_category(uuid, text) from public, anon;
grant execute on function public.rename_spending_category(uuid, text) to authenticated;
revoke all on function public.finish_welcome() from public, anon;
grant execute on function public.finish_welcome() to authenticated;
