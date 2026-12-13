create table if not exists public.minigame_presence (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

create index if not exists minigame_presence_last_seen_idx
  on public.minigame_presence (last_seen_at desc);

create table if not exists public.minigame_matches (
  id uuid primary key default gen_random_uuid(),
  game_id text not null check (
    game_id in ('football', 'table-tennis', 'basketball', 'wood-stack', 'obstacle')
  ),
  seed bigint not null check (seed between 0 and 2147483647),
  player_one_id uuid not null references auth.users (id) on delete cascade,
  player_two_id uuid references auth.users (id) on delete cascade,
  status text not null default 'waiting'
    check (status in ('waiting', 'active', 'completed', 'cancelled')),
  player_one_score integer not null default 0
    check (player_one_score between 0 and 2000000000),
  player_two_score integer not null default 0
    check (player_two_score between 0 and 2000000000),
  player_one_finished boolean not null default false,
  player_two_finished boolean not null default false,
  winner_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint minigame_matches_distinct_players
    check (player_two_id is null or player_one_id <> player_two_id),
  constraint minigame_matches_winner_is_player
    check (winner_id is null or winner_id in (player_one_id, player_two_id)),
  constraint minigame_matches_player_count_matches_status
    check (
      (status = 'waiting' and player_two_id is null)
      or (status = 'active' and player_two_id is not null)
      or status in ('completed', 'cancelled')
    )
);

create unique index if not exists minigame_matches_one_waiting_match_per_player
  on public.minigame_matches (player_one_id)
  where status = 'waiting';

create index if not exists minigame_matches_player_one_status_idx
  on public.minigame_matches (player_one_id, status, updated_at desc);

create index if not exists minigame_matches_player_two_status_idx
  on public.minigame_matches (player_two_id, status, updated_at desc)
  where player_two_id is not null;

create index if not exists minigame_matches_expiring_idx
  on public.minigame_matches (updated_at)
  where status in ('waiting', 'active');

alter table public.minigame_presence enable row level security;
revoke all on table public.minigame_presence from anon, authenticated;

alter table public.minigame_matches enable row level security;
revoke all on table public.minigame_matches from anon, authenticated;
grant select on table public.minigame_matches to authenticated;

drop policy if exists "Players can read their own minigame matches"
  on public.minigame_matches;
create policy "Players can read their own minigame matches"
  on public.minigame_matches for select
  to authenticated
  using (
    (select auth.uid()) = player_one_id
    or (select auth.uid()) = player_two_id
  );

create or replace function public.get_minigame_online_players()
returns table(user_id uuid, display_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  insert into public.minigame_presence (user_id, last_seen_at)
  values (v_user_id, now())
  on conflict on constraint minigame_presence_pkey do update
    set last_seen_at = excluded.last_seen_at
    where public.minigame_presence.last_seen_at < now() - interval '10 seconds';

  delete from public.minigame_presence
  where last_seen_at < now() - interval '1 day';

  return query
    select presence.user_id, profiles.display_name
    from public.minigame_presence as presence
    join public.profiles as profiles on profiles.id = presence.user_id
    where presence.last_seen_at > now() - interval '45 seconds'
    order by presence.user_id = v_user_id desc, profiles.display_name
    limit 100;
end;
$$;

create or replace function public.join_minigame_queue(p_game_id text)
returns table(
  match_id uuid,
  game_id text,
  seed bigint,
  status text,
  opponent_id uuid,
  opponent_name text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_match public.minigame_matches%rowtype;
  v_candidate public.minigame_matches%rowtype;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  if p_game_id is null
    or p_game_id not in ('football', 'table-tennis', 'basketball', 'wood-stack', 'obstacle') then
    raise exception 'invalid_minigame' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  delete from public.minigame_matches as matches
  where matches.status in ('completed', 'cancelled')
    and matches.updated_at < now() - interval '30 days';

  update public.minigame_matches as matches
  set status = 'cancelled', updated_at = now()
  where matches.status = 'waiting'
    and matches.created_at < now() - interval '2 minutes';

  update public.minigame_matches as matches
  set status = 'cancelled', updated_at = now()
  where matches.status = 'active'
    and matches.updated_at < now() - interval '30 minutes';

  select matches.* into v_match
  from public.minigame_matches as matches
  where matches.status = 'active'
    and v_user_id in (matches.player_one_id, matches.player_two_id)
  order by matches.created_at desc
  limit 1
  for update;

  if found then
    return query
      select
        matches.id,
        matches.game_id,
        matches.seed,
        matches.status,
        case
          when matches.player_one_id = v_user_id then matches.player_two_id
          else matches.player_one_id
        end,
        profiles.display_name
      from public.minigame_matches as matches
      left join public.profiles as profiles
        on profiles.id = case
          when matches.player_one_id = v_user_id then matches.player_two_id
          else matches.player_one_id
        end
      where matches.id = v_match.id;
    return;
  end if;

  select matches.* into v_match
  from public.minigame_matches as matches
  where matches.player_one_id = v_user_id
    and matches.status = 'waiting'
  limit 1
  for update;

  if found and v_match.game_id = p_game_id then
    return query
      select matches.id, matches.game_id, matches.seed, matches.status, null::uuid, null::text
      from public.minigame_matches as matches
      where matches.id = v_match.id;
    return;
  elsif found then
    update public.minigame_matches
    set status = 'cancelled', updated_at = now()
    where id = v_match.id;
  end if;

  select matches.* into v_candidate
  from public.minigame_matches as matches
  where matches.game_id = p_game_id
    and matches.status = 'waiting'
    and matches.player_one_id <> v_user_id
  order by matches.created_at
  limit 1
  for update skip locked;

  if found then
    update public.minigame_matches
    set player_two_id = v_user_id,
        status = 'active',
        updated_at = now()
    where id = v_candidate.id
    returning * into v_match;

    return query
      select
        matches.id,
        matches.game_id,
        matches.seed,
        matches.status,
        matches.player_one_id,
        profiles.display_name
      from public.minigame_matches as matches
      join public.profiles as profiles on profiles.id = matches.player_one_id
      where matches.id = v_match.id;
    return;
  end if;

  insert into public.minigame_matches (game_id, seed, player_one_id)
  values (p_game_id, floor(random() * 2147483647)::bigint, v_user_id)
  returning * into v_match;

  return query
    select matches.id, matches.game_id, matches.seed, matches.status, null::uuid, null::text
    from public.minigame_matches as matches
    where matches.id = v_match.id;
end;
$$;

create or replace function public.leave_minigame_queue(p_match_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_match_id is null then
    raise exception 'invalid_match' using errcode = '22023';
  end if;

  update public.minigame_matches
  set status = 'cancelled', updated_at = now()
  where id = p_match_id
    and player_one_id = v_user_id
    and player_two_id is null
    and status = 'waiting';

  return found;
end;
$$;

create or replace function public.get_minigame_match(p_match_id uuid)
returns table(
  match_id uuid,
  game_id text,
  seed bigint,
  status text,
  player_one_id uuid,
  player_two_id uuid,
  player_one_name text,
  player_two_name text,
  player_one_score integer,
  player_two_score integer,
  player_one_finished boolean,
  player_two_finished boolean,
  winner_id uuid,
  player_one_online boolean,
  player_two_online boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_match_id is null then
    raise exception 'invalid_match' using errcode = '22023';
  end if;

  return query
    select
      matches.id,
      matches.game_id,
      matches.seed,
      matches.status,
      matches.player_one_id,
      matches.player_two_id,
      player_one.display_name,
      player_two.display_name,
      matches.player_one_score,
      matches.player_two_score,
      matches.player_one_finished,
      matches.player_two_finished,
      matches.winner_id,
      coalesce(player_one_presence.last_seen_at > now() - interval '45 seconds', false),
      coalesce(player_two_presence.last_seen_at > now() - interval '45 seconds', false)
    from public.minigame_matches as matches
    join public.profiles as player_one on player_one.id = matches.player_one_id
    left join public.profiles as player_two on player_two.id = matches.player_two_id
    left join public.minigame_presence as player_one_presence
      on player_one_presence.user_id = matches.player_one_id
    left join public.minigame_presence as player_two_presence
      on player_two_presence.user_id = matches.player_two_id
    where matches.id = p_match_id
      and v_user_id in (matches.player_one_id, matches.player_two_id);
end;
$$;

create or replace function public.submit_minigame_match_result(
  p_match_id uuid,
  p_score integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_match public.minigame_matches%rowtype;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_match_id is null
    or p_score is null
    or p_score < 0
    or p_score > 2000000000 then
    raise exception 'invalid_match_result' using errcode = '22023';
  end if;

  select matches.* into v_match
  from public.minigame_matches as matches
  where matches.id = p_match_id
    and v_user_id in (matches.player_one_id, matches.player_two_id)
  for update;

  if not found then
    raise exception 'match_not_found' using errcode = 'P0002';
  end if;
  if v_match.status = 'completed' then
    return v_match.status;
  end if;
  if v_match.status <> 'active' then
    raise exception 'match_not_active' using errcode = '22023';
  end if;

  if v_match.player_one_id = v_user_id and not v_match.player_one_finished then
    update public.minigame_matches
    set player_one_score = p_score,
        player_one_finished = true,
        updated_at = now()
    where id = p_match_id
    returning * into v_match;
  elsif v_match.player_two_id = v_user_id and not v_match.player_two_finished then
    update public.minigame_matches
    set player_two_score = p_score,
        player_two_finished = true,
        updated_at = now()
    where id = p_match_id
    returning * into v_match;
  end if;

  if v_match.player_one_finished and v_match.player_two_finished then
    update public.minigame_matches
    set status = 'completed',
        winner_id = case
          when player_one_score > player_two_score then player_one_id
          when player_two_score > player_one_score then player_two_id
          else null
        end,
        updated_at = now()
    where id = p_match_id
    returning * into v_match;
  end if;

  return v_match.status;
end;
$$;

revoke all on function public.get_minigame_online_players() from public, anon, authenticated;
revoke all on function public.join_minigame_queue(text) from public, anon, authenticated;
revoke all on function public.leave_minigame_queue(uuid) from public, anon, authenticated;
revoke all on function public.get_minigame_match(uuid) from public, anon, authenticated;
revoke all on function public.submit_minigame_match_result(uuid, integer) from public, anon, authenticated;

grant execute on function public.get_minigame_online_players() to authenticated;
grant execute on function public.join_minigame_queue(text) to authenticated;
grant execute on function public.leave_minigame_queue(uuid) to authenticated;
grant execute on function public.get_minigame_match(uuid) to authenticated;
grant execute on function public.submit_minigame_match_result(uuid, integer) to authenticated;

drop policy if exists "Match participants can receive live minigame updates"
  on realtime.messages;
create policy "Match participants can receive live minigame updates"
  on realtime.messages for select
  to authenticated
  using (
    extension = 'broadcast'
    and exists (
      select 1
      from public.minigame_matches as matches
      where realtime.topic() = 'minigame-match:' || matches.id::text
        and (select auth.uid()) in (matches.player_one_id, matches.player_two_id)
        and matches.status = 'active'
    )
  );

drop policy if exists "Match participants can send live minigame updates"
  on realtime.messages;
create policy "Match participants can send live minigame updates"
  on realtime.messages for insert
  to authenticated
  with check (
    extension = 'broadcast'
    and exists (
      select 1
      from public.minigame_matches as matches
      where realtime.topic() = 'minigame-match:' || matches.id::text
        and (select auth.uid()) in (matches.player_one_id, matches.player_two_id)
        and matches.status = 'active'
    )
  );
