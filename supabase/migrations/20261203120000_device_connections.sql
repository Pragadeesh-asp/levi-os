-- ===========================================================================
-- Device connections: a read-only "today" for LEVI Command Center.
--
-- Command Center never gets the player's sign-in. The player creates a connection in
-- LEVI OS Settings and pastes its one-time code into Command Center. The code carries a
-- random 244-bit token; only its SHA-256 is stored. today_snapshot() is the single thing
-- the token opens: it reads one day's summary, writes nothing but last_used_at, and stops
-- working as soon as the connection is revoked.
-- ===========================================================================
create table if not exists public.device_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 60),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists device_connections_user_idx on public.device_connections (user_id, created_at desc);

alter table public.device_connections enable row level security;
drop policy if exists "device connections are private" on public.device_connections;
create policy "device connections are private" on public.device_connections
  for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.device_connections from anon, authenticated;
-- Never token_hash: clients have no use for it.
grant select (id, user_id, label, created_at, last_used_at, revoked_at) on public.device_connections to authenticated;

create or replace function public.create_device_connection(p_label text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if v_user is null then raise exception 'Authentication is required'; end if;
  if (select count(*) from public.device_connections d where d.user_id = v_user and d.revoked_at is null) >= 5 then
    raise exception 'Disconnect an old device first (5 at most)';
  end if;
  insert into public.device_connections (user_id, label, token_hash)
  values (v_user, left(trim(coalesce(nullif(trim(p_label), ''), 'Command Center')), 60),
          encode(sha256(convert_to(v_token, 'UTF8')), 'hex'));
  return v_token;
end $$;

create or replace function public.revoke_device_connection(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.device_connections set revoked_at = now()
  where id = p_id and user_id = auth.uid() and revoked_at is null;
  if not found then raise exception 'That connection is not active'; end if;
end $$;

create or replace function public.today_snapshot(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_today date;
begin
  update public.device_connections set last_used_at = now()
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and revoked_at is null
  returning user_id into v_user;
  if v_user is null then raise exception 'This device is not connected' using errcode = '28000'; end if;
  v_today := public.player_local_today(v_user);
  return jsonb_build_object(
    'date', v_today,
    'level', (select s.level from public.player_stats s where s.user_id = v_user),
    'total_xp', (select s.total_xp from public.player_stats s where s.user_id = v_user),
    'missions', coalesce((select jsonb_agg(jsonb_build_object('title', m.title, 'status', m.status, 'priority', m.priority)
        order by m.position, m.created_at) from public.daily_missions m where m.user_id = v_user and m.mission_date = v_today), '[]'::jsonb),
    'habits', coalesce((select jsonb_agg(jsonb_build_object('name', h.name, 'done', coalesce(l.completed, false)) order by h.name)
        from public.habits h left join public.habit_logs l on l.habit_id = h.id and l.log_date = v_today
        where h.user_id = v_user and h.archived_at is null
          and (h.schedule_weekdays is null or extract(isodow from v_today)::smallint = any (h.schedule_weekdays))), '[]'::jsonb),
    'side_quests', coalesce((select jsonb_agg(jsonb_build_object('title', q.title, 'xp', q.xp_reward) order by q.created_at)
        from public.side_quests q where q.user_id = v_user and q.status in ('offered', 'accepted') and q.expires_on >= v_today), '[]'::jsonb)
  );
end $$;

revoke all on function public.create_device_connection(text) from public, anon;
revoke all on function public.revoke_device_connection(uuid) from public, anon;
revoke all on function public.today_snapshot(text) from public;
grant execute on function public.create_device_connection(text) to authenticated;
grant execute on function public.revoke_device_connection(uuid) to authenticated;
-- The token is the credential, so Command Center calls this without a session.
grant execute on function public.today_snapshot(text) to anon, authenticated;
