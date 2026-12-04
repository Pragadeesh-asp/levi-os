-- ===========================================================================
-- Places, journal and learning.
--   * places / place_visits     where you go, at most one visit per place and day
--   * journal_entries           one entry per day: mood, gratitude, what you learned
--   * learning_subjects / study_logs / learning_cards   what you study, and short
--                               questions that come back after growing gaps
--
-- XP: 10 for a visit (three a day at most), 10 for the day's journal entry, 15 for
-- clearing the day's questions. Study time alone earns nothing, like focus sessions.
-- Journal text is private writing: it can always be deleted, the ledger never holds
-- any of it, and deleting and rewriting a day never pays twice.
-- All functions use search_path = '' with fully-qualified names.
-- ===========================================================================

create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  kind text not null default 'other' check (kind in ('faith', 'learning', 'fitness', 'nature', 'family', 'service', 'other')),
  goal_per_week smallint check (goal_per_week is null or goal_per_week between 1 and 7),
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null))
);
create index if not exists places_user_idx on public.places (user_id, created_at);

create table if not exists public.place_visits (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places(id) on delete cascade,
  visit_date date not null,
  note text check (note is null or char_length(trim(note)) between 1 and 1000),
  created_at timestamptz not null default now(),
  unique (place_id, visit_date)
);

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date date not null,
  mood smallint check (mood is null or mood between 1 and 5),
  grateful text check (grateful is null or char_length(grateful) between 1 and 2000),
  learned text check (learned is null or char_length(learned) between 1 and 2000),
  body text check (body is null or char_length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, entry_date),
  check (num_nonnulls(mood, grateful, learned, body) > 0)
);

create table if not exists public.learning_subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists learning_subjects_user_idx on public.learning_subjects (user_id, created_at);

create table if not exists public.study_logs (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.learning_subjects(id) on delete cascade,
  study_date date not null check (study_date between date '2000-01-01' and date '2100-12-31'),
  minutes integer not null check (minutes between 1 and 960),
  note text check (note is null or char_length(trim(note)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists study_logs_subject_date_idx on public.study_logs (subject_id, study_date desc);

create table if not exists public.learning_cards (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.learning_subjects(id) on delete cascade,
  question text not null check (char_length(trim(question)) between 1 and 500),
  answer text not null check (char_length(trim(answer)) between 1 and 2000),
  step smallint not null default 0 check (step between 0 and 7),
  due_on date not null,
  last_reviewed_on date,
  reviews integer not null default 0 check (reviews >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists learning_cards_subject_due_idx on public.learning_cards (subject_id, due_on);

drop trigger if exists places_set_updated_at on public.places;
create trigger places_set_updated_at before update on public.places
  for each row execute function public.set_updated_at();
drop trigger if exists journal_entries_set_updated_at on public.journal_entries;
create trigger journal_entries_set_updated_at before update on public.journal_entries
  for each row execute function public.set_updated_at();
drop trigger if exists learning_subjects_set_updated_at on public.learning_subjects;
create trigger learning_subjects_set_updated_at before update on public.learning_subjects
  for each row execute function public.set_updated_at();
drop trigger if exists learning_cards_set_updated_at on public.learning_cards;
create trigger learning_cards_set_updated_at before update on public.learning_cards
  for each row execute function public.set_updated_at();

-- A place with visits is archived, not deleted: its visits earned XP.
create or replace function public.assert_place_unvisited()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.place_visits v where v.place_id = old.id) then
    raise exception 'This place has visits, so hide it instead of deleting it';
  end if;
  return old;
end $$;
revoke all on function public.assert_place_unvisited() from public, anon, authenticated;
drop trigger if exists places_keep_visited on public.places;
create trigger places_keep_visited before delete on public.places
  for each row execute function public.assert_place_unvisited();

-- ---------------------------------------------------------------------------
-- Visits
-- ---------------------------------------------------------------------------
create or replace function public.check_in(p_place_id uuid, p_date date default null, p_note text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date;
  v_date date;
  v_name text;
  v_visit uuid;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_that_day integer;
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  -- One player's check-ins run one after another, so the daily limit cannot be raced.
  perform 1 from public.profiles p where p.id = v_user for update;
  select p.name into v_name from public.places p where p.id = p_place_id and p.user_id = v_user and p.archived_at is null;
  if not found then raise exception 'That place was not found'; end if;
  if v_note is not null and char_length(v_note) > 1000 then raise exception 'Keep the note to 1,000 characters'; end if;
  v_today := public.player_local_today(v_user);
  v_date := coalesce(p_date, v_today);
  if v_date > v_today then raise exception 'A visit can''t be in the future'; end if;
  if v_date < v_today - 30 then raise exception 'Add visits from the last 30 days only'; end if;

  insert into public.place_visits (place_id, visit_date, note) values (p_place_id, v_date, v_note)
  on conflict (place_id, visit_date) do nothing returning id into v_visit;
  if v_visit is null then
    -- Already there that day: a new note joins the old one.
    if v_note is not null then
      update public.place_visits set note = left(concat_ws(E'\n', note, v_note), 1000) where place_id = p_place_id and visit_date = v_date;
    end if;
    return 0;
  end if;

  select count(*) into v_that_day from public.place_visits v join public.places p on p.id = v.place_id
  where p.user_id = v_user and v.visit_date = v_date;
  if v_that_day <= 3 and public.award_xp(v_user, 'bonus'::public.xp_source, v_visit, 10, left('Visited ' || v_name, 200)) then
    return 10;
  end if;
  return 0;
end $$;

create or replace function public.undo_visit(p_visit_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_award public.xp_ledger%rowtype;
begin
  perform 1 from public.place_visits v join public.places p on p.id = v.place_id
  where v.id = p_visit_id and p.user_id = auth.uid() for update of v;
  if not found then raise exception 'That visit was not found'; end if;
  select * into v_award from public.xp_ledger x where x.user_id = auth.uid() and x.source = 'bonus' and x.source_id = p_visit_id;
  if found then perform public.adjust_xp(v_award.id, -v_award.amount, 'Visit removed'); end if;
  delete from public.place_visits where id = p_visit_id;
end $$;

-- Each place's totals and visits per week (weeks start on Monday) for the last two years.
create or replace function public.place_summary()
returns table (place_id uuid, total integer, last_visit date, weeks jsonb)
language sql stable security invoker set search_path = '' as $$
  select p.id,
    (select count(*)::integer from public.place_visits v where v.place_id = p.id),
    (select max(v.visit_date) from public.place_visits v where v.place_id = p.id),
    coalesce((select jsonb_object_agg(w.week, w.visits) from (
      select date_trunc('week', v.visit_date::timestamp)::date as week, count(*)::integer as visits
      from public.place_visits v where v.place_id = p.id and v.visit_date > current_date - 735 group by 1) w), '{}'::jsonb)
  from public.places p where p.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Journal
-- ---------------------------------------------------------------------------
create or replace function public.journal_award(p_user uuid, p_date date)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  -- The award belongs to the day, not to the row, so rewriting a day never pays twice.
  if p_date >= public.player_local_today(p_user) - 1
     and public.award_xp(p_user, 'bonus'::public.xp_source, public.deterministic_uuid('journal:' || p_user || ':' || p_date), 10, 'Journal entry') then
    return 10;
  end if;
  return 0;
end $$;
revoke all on function public.journal_award(uuid, date) from public, anon, authenticated;

-- p_expected is the updated_at the writer started from (null for a new day). When another
-- device has changed the day since, nothing is overwritten.
create or replace function public.save_journal(
  p_date date, p_mood integer, p_grateful text, p_learned text, p_body text, p_expected timestamptz default null
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_current timestamptz;
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  if p_date is null or p_date > public.player_local_today(v_user) then raise exception 'A journal entry can''t be in the future'; end if;
  if p_date < date '2000-01-01' then raise exception 'Choose a later date'; end if;
  select j.updated_at into v_current from public.journal_entries j where j.user_id = v_user and j.entry_date = p_date for update;
  if found then
    if v_current is distinct from p_expected then raise exception 'This day was changed somewhere else' using errcode = '40001'; end if;
    update public.journal_entries set mood = p_mood, grateful = nullif(trim(p_grateful), ''), learned = nullif(trim(p_learned), ''),
      body = nullif(trim(p_body), '') where user_id = v_user and entry_date = p_date;
  else
    insert into public.journal_entries (user_id, entry_date, mood, grateful, learned, body)
    values (v_user, p_date, p_mood, nullif(trim(p_grateful), ''), nullif(trim(p_learned), ''), nullif(trim(p_body), ''))
    on conflict (user_id, entry_date) do nothing;
    if not found then raise exception 'This day was changed somewhere else' using errcode = '40001'; end if;
  end if;
  return public.journal_award(v_user, p_date);
end $$;

-- Quick add: one line joins what the day already says.
create or replace function public.append_journal(p_date date, p_field text, p_text text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_text text := nullif(trim(coalesce(p_text, '')), '');
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  if v_text is null then raise exception 'Write something first'; end if;
  if p_field is null or p_field not in ('grateful', 'learned', 'body') then raise exception 'Unknown journal field'; end if;
  if p_date is null or p_date > public.player_local_today(v_user) then raise exception 'A journal entry can''t be in the future'; end if;
  insert into public.journal_entries as j (user_id, entry_date, grateful, learned, body)
  values (v_user, p_date, case p_field when 'grateful' then v_text end, case p_field when 'learned' then v_text end, case p_field when 'body' then v_text end)
  on conflict (user_id, entry_date) do update set
    grateful = case p_field when 'grateful' then concat_ws(E'\n', j.grateful, v_text) else j.grateful end,
    learned = case p_field when 'learned' then concat_ws(E'\n', j.learned, v_text) else j.learned end,
    body = case p_field when 'body' then concat_ws(E'\n', j.body, v_text) else j.body end;
  return public.journal_award(v_user, p_date);
end $$;

-- ---------------------------------------------------------------------------
-- Learning
-- ---------------------------------------------------------------------------
create or replace function public.add_card(p_subject_id uuid, p_question text, p_answer text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.learning_subjects s where s.id = p_subject_id and s.user_id = auth.uid() and s.archived_at is null) then
    raise exception 'That subject was not found';
  end if;
  insert into public.learning_cards (subject_id, question, answer, due_on)
  values (p_subject_id, trim(p_question), trim(p_answer), public.player_local_today(auth.uid()) + 1)
  returning id into v_id;
  return v_id;
end $$;

-- Gaps between reviews: 1, 3, 7, 14, 30, 60, 120, 240 days. "again" starts over.
create or replace function public.review_card(p_card_id uuid, p_result text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_card public.learning_cards%rowtype;
  v_today date;
  v_step integer;
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  if p_result is null or p_result not in ('again', 'good', 'easy') then raise exception 'Unknown answer'; end if;
  select c.* into v_card from public.learning_cards c join public.learning_subjects s on s.id = c.subject_id
  where c.id = p_card_id and s.user_id = v_user and s.archived_at is null for update of c;
  if not found then raise exception 'That question was not found'; end if;
  v_today := public.player_local_today(v_user);
  -- A second tap, or another device, must not push it further away.
  if v_card.due_on > v_today then return 0; end if;
  v_step := case p_result when 'again' then 0 when 'good' then least(v_card.step + 1, 7) else least(v_card.step + 2, 7) end;
  update public.learning_cards set step = v_step, reviews = reviews + 1, last_reviewed_on = v_today,
    due_on = v_today + (array[1, 3, 7, 14, 30, 60, 120, 240])[v_step + 1]
  where id = p_card_id;
  if not exists (select 1 from public.learning_cards c join public.learning_subjects s on s.id = c.subject_id
                 where s.user_id = v_user and s.archived_at is null and c.due_on <= v_today)
     and public.award_xp(v_user, 'bonus'::public.xp_source, public.deterministic_uuid('cards:' || v_user || ':' || v_today), 15, 'Reviewed every question due') then
    return 15;
  end if;
  return 0;
end $$;

create or replace function public.learning_summary(p_today date)
returns table (subject_id uuid, cards integer, due integer, known integer, minutes_week integer, minutes_total integer, last_studied date)
language sql stable security invoker set search_path = '' as $$
  select s.id,
    (select count(*)::integer from public.learning_cards c where c.subject_id = s.id),
    (select count(*)::integer from public.learning_cards c where c.subject_id = s.id and c.due_on <= p_today),
    (select count(*)::integer from public.learning_cards c where c.subject_id = s.id and c.step >= 4),
    (select coalesce(sum(l.minutes), 0)::integer from public.study_logs l where l.subject_id = s.id
       and l.study_date between date_trunc('week', p_today::timestamp)::date and p_today),
    (select coalesce(sum(l.minutes), 0)::integer from public.study_logs l where l.subject_id = s.id),
    (select max(l.study_date) from public.study_logs l where l.subject_id = s.id)
  from public.learning_subjects s where s.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
alter table public.places enable row level security;
alter table public.place_visits enable row level security;
alter table public.journal_entries enable row level security;
alter table public.learning_subjects enable row level security;
alter table public.study_logs enable row level security;
alter table public.learning_cards enable row level security;

drop policy if exists "places are private" on public.places;
create policy "places are private" on public.places for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "journal is private" on public.journal_entries;
create policy "journal is private" on public.journal_entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "subjects are private" on public.learning_subjects;
create policy "subjects are private" on public.learning_subjects for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "visits follow owned places" on public.place_visits;
create policy "visits follow owned places" on public.place_visits for select to authenticated
  using (exists (select 1 from public.places p where p.id = place_id and p.user_id = (select auth.uid())));
drop policy if exists "study logs follow owned subjects" on public.study_logs;
create policy "study logs follow owned subjects" on public.study_logs for all to authenticated
  using (exists (select 1 from public.learning_subjects s where s.id = subject_id and s.user_id = (select auth.uid())))
  with check (exists (select 1 from public.learning_subjects s where s.id = subject_id and s.user_id = (select auth.uid())));
drop policy if exists "cards follow owned subjects" on public.learning_cards;
create policy "cards follow owned subjects" on public.learning_cards for all to authenticated
  using (exists (select 1 from public.learning_subjects s where s.id = subject_id and s.user_id = (select auth.uid())))
  with check (exists (select 1 from public.learning_subjects s where s.id = subject_id and s.user_id = (select auth.uid())));

revoke all on public.places, public.place_visits, public.journal_entries, public.learning_subjects,
  public.study_logs, public.learning_cards from anon, authenticated;
grant select on public.places, public.place_visits, public.journal_entries, public.learning_subjects,
  public.study_logs, public.learning_cards to authenticated;
grant delete on public.places, public.journal_entries, public.learning_subjects, public.study_logs, public.learning_cards to authenticated;
grant insert (name, kind, goal_per_week) on public.places to authenticated;
grant update (name, kind, goal_per_week, latitude, longitude, archived_at) on public.places to authenticated;
grant insert (name) on public.learning_subjects to authenticated;
grant update (name, archived_at) on public.learning_subjects to authenticated;
grant insert (subject_id, study_date, minutes, note) on public.study_logs to authenticated;
grant update (question, answer) on public.learning_cards to authenticated;

revoke all on function public.check_in(uuid, date, text), public.undo_visit(uuid), public.place_summary(),
  public.save_journal(date, integer, text, text, text, timestamptz), public.append_journal(date, text, text),
  public.add_card(uuid, text, text), public.review_card(uuid, text), public.learning_summary(date) from public, anon;
grant execute on function public.check_in(uuid, date, text), public.undo_visit(uuid), public.place_summary(),
  public.save_journal(date, integer, text, text, text, timestamptz), public.append_journal(date, text, text),
  public.add_card(uuid, text, text), public.review_card(uuid, text), public.learning_summary(date) to authenticated;
