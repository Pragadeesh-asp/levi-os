-- ===========================================================================
-- AI side quests, preferences and an AI run log.
--
-- The AI (called from the LEVI OS server, never from the browser) proposes side
-- quests from the player's interests and records. Its output is untrusted, so
-- every rule lives here, not in the prompt:
--   * offers go through offer_side_quests(), which validates each field, caps
--     the reward at 150 XP, and caps offers at 5 per local day;
--   * clients cannot write the tables directly (RLS: read own rows only);
--   * completing a side quest needs evidence and pays out through award_xp()
--     (source 'bonus', source_id = the side quest's id), so it pays exactly once;
--   * ai_runs records each generation and limits them to 20 per local day.
-- All functions use search_path = '' with fully-qualified names.
-- ===========================================================================

create table if not exists public.ai_preferences (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  interests text[] not null default '{}' check (cardinality(interests) <= 20),
  about text check (about is null or char_length(about) <= 1000),
  auto_side_quests boolean not null default true,
  daily_side_quest_count integer not null default 3 check (daily_side_quest_count between 1 and 5),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_type where typname = 'side_quest_status' and typnamespace = 'public'::regnamespace) then
    create type public.side_quest_status as enum ('offered', 'accepted', 'completed', 'declined', 'expired');
  end if;
end $$;

create table if not exists public.side_quests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null check (char_length(trim(description)) between 1 and 600),
  reason text check (reason is null or char_length(reason) <= 300),
  category text not null check (char_length(trim(category)) between 1 and 40),
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  estimate_minutes integer check (estimate_minutes is null or estimate_minutes between 5 and 240),
  xp_reward integer not null check (xp_reward between 10 and 150),
  status public.side_quest_status not null default 'offered',
  offered_on date not null,
  expires_on date not null,
  linked_quest_id uuid references public.quests(id) on delete set null,
  evidence text check (evidence is null or char_length(trim(evidence)) between 1 and 2000),
  completed_at timestamptz,
  model text check (model is null or char_length(model) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_on >= offered_on),
  check ((status = 'completed') = (completed_at is not null and evidence is not null))
);
create index if not exists side_quests_user_offered_idx on public.side_quests (user_id, offered_on desc);
create index if not exists side_quests_user_status_idx on public.side_quests (user_id, status);

create table if not exists public.ai_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('side_quests', 'day_plan', 'week_review')),
  model text check (model is null or char_length(model) <= 120),
  ok boolean not null,
  detail text check (detail is null or char_length(detail) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists ai_runs_user_created_idx on public.ai_runs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.player_time_zone(p_user_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select p.time_zone from public.profiles p
      where p.id = p_user_id and exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p.time_zone)),
    'UTC');
$$;
revoke all on function public.player_time_zone(uuid) from public, anon, authenticated;

create or replace function public.player_local_today(p_user_id uuid)
returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone public.player_time_zone(p_user_id))::date;
$$;
revoke all on function public.player_local_today(uuid) from public, anon, authenticated;

create or replace function public.touch_side_quest()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.touch_side_quest() from public, anon, authenticated;
drop trigger if exists side_quests_touch on public.side_quests;
create trigger side_quests_touch before update on public.side_quests
  for each row execute function public.touch_side_quest();

-- ---------------------------------------------------------------------------
-- Preferences
-- ---------------------------------------------------------------------------
create or replace function public.set_ai_preferences(
  p_interests text[], p_about text, p_auto_side_quests boolean, p_daily_side_quest_count integer
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_clean text[];
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  select coalesce(array_agg(distinct i order by i), '{}') into v_clean
  from (select trim(x) as i from pg_catalog.unnest(coalesce(p_interests, '{}')) as x) t
  where i <> '';
  if cardinality(v_clean) > 20 then raise exception 'Keep it to 20 interests or fewer'; end if;
  if exists (select 1 from pg_catalog.unnest(v_clean) as i where char_length(i) > 40) then
    raise exception 'Each interest must be 40 characters or fewer';
  end if;
  if p_about is not null and char_length(p_about) > 1000 then raise exception 'About you must be 1,000 characters or fewer'; end if;
  if p_daily_side_quest_count is null or p_daily_side_quest_count not between 1 and 5 then
    raise exception 'Side quests per day must be between 1 and 5';
  end if;
  insert into public.ai_preferences (user_id, interests, about, auto_side_quests, daily_side_quest_count, updated_at)
  values (v_user, v_clean, nullif(trim(p_about), ''), coalesce(p_auto_side_quests, true), p_daily_side_quest_count, now())
  on conflict (user_id) do update set
    interests = excluded.interests, about = excluded.about, auto_side_quests = excluded.auto_side_quests,
    daily_side_quest_count = excluded.daily_side_quest_count, updated_at = now();
end $$;

-- ---------------------------------------------------------------------------
-- AI run log (rate limit: 20 generations per local day)
-- ---------------------------------------------------------------------------
create or replace function public.record_ai_run(p_kind text, p_model text, p_ok boolean, p_detail text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date;
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  v_today := public.player_local_today(v_user);
  if (select count(*) from public.ai_runs r where r.user_id = v_user
        and (r.created_at at time zone public.player_time_zone(v_user))::date = v_today) >= 20 then
    raise exception 'The daily AI limit (20 requests) is reached; try again tomorrow';
  end if;
  insert into public.ai_runs (user_id, kind, model, ok, detail)
  values (v_user, p_kind, left(p_model, 120), coalesce(p_ok, false), left(p_detail, 500));
end $$;

-- ---------------------------------------------------------------------------
-- Offers: validated, capped, and old offers expire
-- ---------------------------------------------------------------------------
create or replace function public.offer_side_quests(p_offers jsonb, p_model text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date;
  v_offered_today integer;
  v_inserted integer := 0;
  v_item jsonb;
  v_quest uuid;
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  if p_offers is null or jsonb_typeof(p_offers) <> 'array' or jsonb_array_length(p_offers) = 0 then
    raise exception 'Offers must be a non-empty list';
  end if;
  if jsonb_array_length(p_offers) > 5 then raise exception 'At most 5 side quests can be offered at once'; end if;
  v_today := public.player_local_today(v_user);

  update public.side_quests set status = 'expired'
  where user_id = v_user and status in ('offered', 'accepted') and expires_on < v_today;

  select count(*) into v_offered_today from public.side_quests
  where user_id = v_user and offered_on = v_today;

  for v_item in select * from pg_catalog.jsonb_array_elements(p_offers) loop
    exit when v_offered_today + v_inserted >= 5;
    v_quest := null;
    if (v_item ->> 'linked_quest_id') ~ '^[0-9a-fA-F-]{36}$' then
      select q.id into v_quest from public.quests q
      where q.id = (v_item ->> 'linked_quest_id')::uuid and q.user_id = v_user;
    end if;
    insert into public.side_quests (user_id, title, description, reason, category, difficulty, estimate_minutes,
                                    xp_reward, status, offered_on, expires_on, linked_quest_id, model)
    values (
      v_user,
      left(trim(v_item ->> 'title'), 120),
      left(trim(v_item ->> 'description'), 600),
      nullif(left(trim(coalesce(v_item ->> 'reason', '')), 300), ''),
      left(trim(coalesce(nullif(v_item ->> 'category', ''), 'general')), 40),
      case when v_item ->> 'difficulty' in ('easy', 'medium', 'hard') then v_item ->> 'difficulty' else 'medium' end,
      case when (v_item ->> 'estimate_minutes') ~ '^\d{1,3}$'
           then least(greatest((v_item ->> 'estimate_minutes')::integer, 5), 240) end,
      case v_item ->> 'difficulty' when 'easy' then 30 when 'hard' then 120 else 60 end,
      'offered', v_today, v_today + 2, v_quest, left(p_model, 120)
    );
    v_inserted := v_inserted + 1;
  end loop;
  return v_inserted;
end $$;

-- ---------------------------------------------------------------------------
-- Player decisions
-- ---------------------------------------------------------------------------
create or replace function public.accept_side_quest(p_side_quest_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.side_quests set status = 'accepted'
  where id = p_side_quest_id and user_id = auth.uid() and status = 'offered'
    and expires_on >= public.player_local_today(auth.uid());
  if not found then raise exception 'That side quest is not open to accept'; end if;
end $$;

create or replace function public.decline_side_quest(p_side_quest_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.side_quests set status = 'declined'
  where id = p_side_quest_id and user_id = auth.uid() and status in ('offered', 'accepted');
  if not found then raise exception 'That side quest cannot be declined'; end if;
end $$;

create or replace function public.complete_side_quest(p_side_quest_id uuid, p_evidence text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_row public.side_quests%rowtype;
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  if p_evidence is null or char_length(trim(p_evidence)) not between 1 and 2000 then
    raise exception 'Say what you did (1 to 2,000 characters)';
  end if;
  select * into v_row from public.side_quests where id = p_side_quest_id and user_id = v_user for update;
  if not found then raise exception 'Side quest not found'; end if;
  if v_row.status = 'completed' then return 0; end if;
  if v_row.status not in ('offered', 'accepted') or v_row.expires_on < public.player_local_today(v_user) then
    raise exception 'That side quest is no longer open';
  end if;
  update public.side_quests set status = 'completed', completed_at = now(), evidence = trim(p_evidence)
  where id = p_side_quest_id;
  if public.award_xp(v_user, 'bonus'::public.xp_source, p_side_quest_id, v_row.xp_reward,
                     left('Side quest: ' || v_row.title, 200)) then
    return v_row.xp_reward;
  end if;
  return 0;
end $$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
alter table public.ai_preferences enable row level security;
alter table public.side_quests enable row level security;
alter table public.ai_runs enable row level security;

drop policy if exists "ai preferences are private" on public.ai_preferences;
create policy "ai preferences are private" on public.ai_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "side quests are private" on public.side_quests;
create policy "side quests are private" on public.side_quests
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "ai runs are private" on public.ai_runs;
create policy "ai runs are private" on public.ai_runs
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.ai_preferences, public.side_quests, public.ai_runs from anon, authenticated;
grant select on public.ai_preferences, public.side_quests, public.ai_runs to authenticated;
revoke all on sequence public.ai_runs_id_seq from anon, authenticated;

revoke all on function public.set_ai_preferences(text[], text, boolean, integer) from public, anon;
revoke all on function public.record_ai_run(text, text, boolean, text) from public, anon;
revoke all on function public.offer_side_quests(jsonb, text) from public, anon;
revoke all on function public.accept_side_quest(uuid) from public, anon;
revoke all on function public.decline_side_quest(uuid) from public, anon;
revoke all on function public.complete_side_quest(uuid, text) from public, anon;
grant execute on function public.set_ai_preferences(text[], text, boolean, integer) to authenticated;
grant execute on function public.record_ai_run(text, text, boolean, text) to authenticated;
grant execute on function public.offer_side_quests(jsonb, text) to authenticated;
grant execute on function public.accept_side_quest(uuid) to authenticated;
grant execute on function public.decline_side_quest(uuid) to authenticated;
grant execute on function public.complete_side_quest(uuid, text) to authenticated;
