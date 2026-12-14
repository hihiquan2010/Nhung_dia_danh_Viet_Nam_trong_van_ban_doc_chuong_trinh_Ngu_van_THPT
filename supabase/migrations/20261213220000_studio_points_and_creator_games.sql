alter table public.profiles
  add column if not exists equipped_skin_id text;

alter table public.profiles
  drop constraint if exists profiles_equipped_skin_id_values;

alter table public.profiles
  add constraint profiles_equipped_skin_id_values
  check (
    equipped_skin_id is null
    or equipped_skin_id in (
      'skin-sage',
      'skin-river',
      'skin-sunset',
      'skin-lotus',
      'skin-gold'
    )
  );

create table if not exists public.studio_cosmetics (
  id text primary key check (
    id in (
      'skin-sage',
      'skin-river',
      'skin-sunset',
      'skin-lotus',
      'skin-gold'
    )
  ),
  name text not null check (char_length(name) between 1 and 60),
  description text not null check (char_length(description) between 1 and 160),
  points_price integer not null check (points_price between 1 and 10000),
  enabled boolean not null default true
);

insert into public.studio_cosmetics (id, name, description, points_price)
values
  ('skin-sage', 'Sắc Tre', 'Khung hồ sơ xanh tre dịu mắt.', 60),
  ('skin-river', 'Dòng Sông', 'Viền xanh ngọc lấy cảm hứng từ sông nước.', 90),
  ('skin-sunset', 'Hoàng Hôn', 'Khung cam ấm như nắng cuối ngày.', 120),
  ('skin-lotus', 'Sen Thanh', 'Viền hồng sen nhẹ nhàng.', 150),
  ('skin-gold', 'Ánh Kim', 'Khung vàng nổi bật dành cho người sưu tầm.', 200)
on conflict (id) do update
set name = excluded.name,
    description = excluded.description,
    points_price = excluded.points_price,
    enabled = true;

create table if not exists public.studio_point_wallets (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  points integer not null default 0 check (points between 0 and 2000000000),
  updated_at timestamptz not null default now()
);

create table if not exists public.studio_point_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null check (amount <> 0),
  reason text not null check (
    reason in ('game-reward', 'cosmetic-purchase', 'creator-reward')
  ),
  source_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, source_key)
);

create table if not exists public.studio_cosmetic_inventory (
  user_id uuid not null references public.profiles (id) on delete cascade,
  cosmetic_id text not null references public.studio_cosmetics (id),
  acquired_at timestamptz not null default now(),
  primary key (user_id, cosmetic_id)
);

create table if not exists public.studio_daily_game_claims (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null check (
    game_id in ('football', 'table-tennis', 'basketball', 'wood-stack', 'obstacle')
  ),
  claimed_on date not null,
  points_awarded integer not null default 10 check (points_awarded between 0 and 10),
  primary key (user_id, game_id, claimed_on)
);

create table if not exists public.studio_minigame_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null check (
    game_id in ('football', 'table-tennis', 'basketball', 'wood-stack', 'obstacle')
  ),
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists studio_minigame_sessions_user_started_idx
  on public.studio_minigame_sessions (user_id, started_at desc);

create table if not exists public.creator_games (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 60),
  description text not null check (char_length(description) between 10 and 240),
  theme text not null check (theme in ('field', 'mountain', 'river', 'forest', 'city')),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists creator_games_published_idx
  on public.creator_games (published_at desc)
  where status = 'published';

create index if not exists creator_games_creator_idx
  on public.creator_games (creator_id, updated_at desc);

create table if not exists public.creator_game_sessions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.creator_games (id) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists creator_game_sessions_player_started_idx
  on public.creator_game_sessions (player_id, started_at desc);

create table if not exists public.creator_game_players (
  game_id uuid not null references public.creator_games (id) on delete cascade,
  player_id uuid not null references public.profiles (id) on delete cascade,
  first_played_at timestamptz not null default now(),
  primary key (game_id, player_id)
);

create table if not exists public.creator_weekly_points (
  creator_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  points_awarded integer not null default 0 check (points_awarded between 0 and 250),
  primary key (creator_id, week_start)
);

create table if not exists public.creator_game_milestones (
  game_id uuid not null references public.creator_games (id) on delete cascade,
  milestone integer not null check (milestone > 0),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  points_awarded integer not null check (points_awarded between 0 and 25),
  awarded_at timestamptz not null default now(),
  primary key (game_id, milestone)
);

create or replace function public.studio_is_valid_game_items(p_items jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  item jsonb;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(p_items) < 3 or jsonb_array_length(p_items) > 12 then
    return false;
  end if;

  for item in
    select elements.value
    from jsonb_array_elements(p_items) as elements(value)
  loop
    if jsonb_typeof(item) <> 'string'
      or item #>> '{}' not in ('bamboo', 'rock', 'bird', 'tree', 'lantern') then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

alter table public.studio_cosmetics enable row level security;
alter table public.studio_point_wallets enable row level security;
alter table public.studio_point_ledger enable row level security;
alter table public.studio_cosmetic_inventory enable row level security;
alter table public.studio_daily_game_claims enable row level security;
alter table public.studio_minigame_sessions enable row level security;
alter table public.creator_games enable row level security;
alter table public.creator_game_sessions enable row level security;
alter table public.creator_game_players enable row level security;
alter table public.creator_weekly_points enable row level security;
alter table public.creator_game_milestones enable row level security;

revoke all on table public.studio_cosmetics from anon, authenticated;
revoke all on table public.studio_point_wallets from anon, authenticated;
revoke all on table public.studio_point_ledger from anon, authenticated;
revoke all on table public.studio_cosmetic_inventory from anon, authenticated;
revoke all on table public.studio_daily_game_claims from anon, authenticated;
revoke all on table public.studio_minigame_sessions from anon, authenticated;
revoke all on table public.creator_games from anon, authenticated;
revoke all on table public.creator_game_sessions from anon, authenticated;
revoke all on table public.creator_game_players from anon, authenticated;
revoke all on table public.creator_weekly_points from anon, authenticated;
revoke all on table public.creator_game_milestones from anon, authenticated;

create policy "Enabled studio cosmetics are readable"
  on public.studio_cosmetics for select
  to anon, authenticated
  using (enabled);

create policy "Players can read their studio wallet"
  on public.studio_point_wallets for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Players can read their cosmetic inventory"
  on public.studio_cosmetic_inventory for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Published creator games and own drafts are readable"
  on public.creator_games for select
  to anon, authenticated
  using (
    status = 'published'
    or creator_id = (select auth.uid())
  );

grant select on public.studio_cosmetics to anon, authenticated;
grant select on public.studio_point_wallets to authenticated;
grant select on public.studio_cosmetic_inventory to authenticated;
grant select on public.creator_games to anon, authenticated;

create or replace function public.get_studio_state()
returns table(points integer, equipped_skin_id text, owned_skin_ids text[])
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

  insert into public.studio_point_wallets (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  return query
    select
      wallet.points,
      profile.equipped_skin_id,
      coalesce(
        array_agg(inventory.cosmetic_id) filter (where inventory.cosmetic_id is not null),
        array[]::text[]
      )
    from public.profiles as profile
    join public.studio_point_wallets as wallet on wallet.user_id = profile.id
    left join public.studio_cosmetic_inventory as inventory
      on inventory.user_id = profile.id
    where profile.id = v_user_id
    group by wallet.points, profile.equipped_skin_id;
end;
$$;

create or replace function public.start_minigame_session(p_game_id text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_daily_sessions integer;
  v_session_id uuid;
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;
  if p_game_id is null
    or p_game_id not in ('football', 'table-tennis', 'basketball', 'wood-stack', 'obstacle') then
    raise exception 'invalid_minigame' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  select count(*) into v_daily_sessions
  from public.studio_minigame_sessions as sessions
  where sessions.user_id = v_user_id
    and sessions.started_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  if v_daily_sessions >= 20 then
    raise exception 'minigame_daily_session_limit' using errcode = '22023';
  end if;

  insert into public.studio_minigame_sessions (user_id, game_id)
  values (v_user_id, p_game_id)
  returning id into v_session_id;
  return v_session_id;
end;
$$;

create or replace function public.claim_minigame_reward(p_session_id uuid)
returns table(points_awarded integer, wallet_balance integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date := (statement_timestamp() at time zone 'utc')::date;
  v_game_id text;
  v_started_at timestamptz;
  v_completed_at timestamptz;
  v_claim_count integer;
  v_inserted_game_id text;
  v_old_balance integer;
  v_new_balance integer;
  v_award integer;
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;
  select sessions.game_id, sessions.started_at, sessions.completed_at
  into v_game_id, v_started_at, v_completed_at
  from public.studio_minigame_sessions as sessions
  where sessions.id = p_session_id
    and sessions.user_id = v_user_id
  for update;
  if not found or v_completed_at is not null then
    raise exception 'minigame_session_not_found' using errcode = 'P0002';
  end if;
  if v_started_at > now() - interval '20 seconds'
    or v_started_at < now() - interval '2 hours' then
    raise exception 'minigame_session_invalid' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  update public.studio_minigame_sessions
  set completed_at = now()
  where id = p_session_id;

  select count(*) into v_claim_count
  from public.studio_daily_game_claims as claims
  where claims.user_id = v_user_id
    and claims.claimed_on = v_today;
  if v_claim_count >= 3 then
    select coalesce(wallet.points, 0) into v_new_balance
    from public.studio_point_wallets as wallet
    where wallet.user_id = v_user_id;
    return query select 0, coalesce(v_new_balance, 0);
    return;
  end if;

  insert into public.studio_daily_game_claims as claims (user_id, game_id, claimed_on)
  values (v_user_id, v_game_id, v_today)
  on conflict do nothing
  returning claims.game_id into v_inserted_game_id;

  if v_inserted_game_id is null then
    select coalesce(wallet.points, 0) into v_new_balance
    from public.studio_point_wallets as wallet
    where wallet.user_id = v_user_id;
    return query select 0, coalesce(v_new_balance, 0);
    return;
  end if;

  select coalesce(wallet.points, 0) into v_old_balance
  from public.studio_point_wallets as wallet
  where wallet.user_id = v_user_id;
  v_award := least(10, greatest(0, 2000000000 - coalesce(v_old_balance, 0)));

  if v_award = 0 then
    return query select 0, coalesce(v_old_balance, 0);
    return;
  end if;

  insert into public.studio_point_wallets as wallet (user_id, points)
  values (v_user_id, v_award)
  on conflict (user_id) do update
    set points = wallet.points + v_award,
        updated_at = now()
  returning wallet.points into v_new_balance;

  insert into public.studio_point_ledger (user_id, amount, reason, source_key)
  values (
    v_user_id,
    v_award,
    'game-reward',
    'game:' || v_today::text || ':' || v_game_id
  );

  return query select v_award, v_new_balance;
end;
$$;

create or replace function public.buy_studio_cosmetic(p_cosmetic_id text)
returns table(points integer, purchased boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_price integer;
  v_current_balance integer;
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select cosmetics.points_price into v_price
  from public.studio_cosmetics as cosmetics
  where cosmetics.id = p_cosmetic_id and cosmetics.enabled;
  if v_price is null then
    raise exception 'cosmetic_not_found' using errcode = 'P0002';
  end if;

  insert into public.studio_point_wallets (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  select wallet.points into v_current_balance
  from public.studio_point_wallets as wallet
  where wallet.user_id = v_user_id
  for update;

  if exists (
    select 1 from public.studio_cosmetic_inventory as inventory
    where inventory.user_id = v_user_id
      and inventory.cosmetic_id = p_cosmetic_id
  ) then
    return query select v_current_balance, false;
    return;
  end if;

  if v_current_balance < v_price then
    raise exception 'insufficient_studio_points' using errcode = '22023';
  end if;

  update public.studio_point_wallets as wallet
  set points = wallet.points - v_price, updated_at = now()
  where wallet.user_id = v_user_id
  returning wallet.points into v_current_balance;

  insert into public.studio_cosmetic_inventory (user_id, cosmetic_id)
  values (v_user_id, p_cosmetic_id);

  insert into public.studio_point_ledger (user_id, amount, reason, source_key)
  values (v_user_id, -v_price, 'cosmetic-purchase', 'cosmetic:' || p_cosmetic_id);

  return query select v_current_balance, true;
end;
$$;

create or replace function public.equip_studio_cosmetic(p_cosmetic_id text)
returns text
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

  if p_cosmetic_id is not null and not exists (
    select 1 from public.studio_cosmetic_inventory as inventory
    where inventory.user_id = v_user_id
      and inventory.cosmetic_id = p_cosmetic_id
  ) then
    raise exception 'cosmetic_not_owned' using errcode = '42501';
  end if;

  update public.profiles
  set equipped_skin_id = p_cosmetic_id
  where id = v_user_id;

  return p_cosmetic_id;
end;
$$;

create or replace function public.studio_is_valid_blueprint(
  p_theme text,
  p_items jsonb
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_theme in ('field', 'mountain', 'river', 'forest', 'city')
    and public.studio_is_valid_game_items(p_items);
end;
$$;

create or replace function public.save_creator_game(
  p_game_id uuid,
  p_title text,
  p_description text,
  p_theme text,
  p_items jsonb,
  p_publish boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  saved_game_id uuid;
  active_game_count integer;
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;
  if p_title is null
    or char_length(trim(p_title)) not between 3 and 60
    or p_description is null
    or char_length(trim(p_description)) not between 10 and 240
    or p_title ~ '[[:cntrl:]]'
    or p_description ~ '[[:cntrl:]]'
    or p_theme is null
    or not public.studio_is_valid_blueprint(p_theme, p_items)
    or lower(p_title || ' ' || p_description) ~
      '(đm|đmm|đcm|địt|đụ|lồn|cặc|chó chết|mất dạy|thằng ngu|đồ ngu)' then
    raise exception 'invalid_creator_game' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  if p_game_id is null then
    select count(*) into active_game_count
    from public.creator_games as games
    where games.creator_id = v_user_id;
    if active_game_count >= 5 then
      raise exception 'creator_game_limit_reached' using errcode = '22023';
    end if;

    insert into public.creator_games (
      creator_id, title, description, theme, items, status, published_at
    )
    values (
      v_user_id,
      trim(p_title),
      trim(p_description),
      p_theme,
      p_items,
      case when p_publish then 'published' else 'draft' end,
      case when p_publish then now() else null end
    )
    returning id into saved_game_id;
  else
    update public.creator_games
    set title = trim(p_title),
        description = trim(p_description),
        theme = p_theme,
        items = p_items,
        status = case when p_publish then 'published' else 'draft' end,
        published_at = case
          when p_publish then coalesce(published_at, now())
          else null
        end,
        updated_at = now()
    where id = p_game_id
      and creator_id = v_user_id
    returning id into saved_game_id;
    if saved_game_id is null then
      raise exception 'creator_game_not_found' using errcode = 'P0002';
    end if;
  end if;

  return saved_game_id;
end;
$$;

create or replace function public.get_public_creator_games()
returns table(
  id uuid,
  title text,
  description text,
  theme text,
  items jsonb,
  creator_id uuid,
  creator_name text,
  unique_players bigint,
  published_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    games.id,
    games.title,
    games.description,
    games.theme,
    games.items,
    games.creator_id,
    profiles.display_name,
    count(players.player_id),
    games.published_at
  from public.creator_games as games
  join public.profiles as profiles on profiles.id = games.creator_id
  left join public.creator_game_players as players on players.game_id = games.id
  where games.status = 'published'
  group by games.id, profiles.display_name
  order by games.published_at desc
  limit 50;
$$;

create or replace function public.get_my_creator_games()
returns table(
  id uuid,
  title text,
  description text,
  theme text,
  items jsonb,
  status text,
  unique_players bigint,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    games.id,
    games.title,
    games.description,
    games.theme,
    games.items,
    games.status,
    count(players.player_id),
    games.updated_at
  from public.creator_games as games
  left join public.creator_game_players as players on players.game_id = games.id
  where games.creator_id = (select auth.uid())
  group by games.id
  order by games.updated_at desc
  limit 20;
$$;

create or replace function public.start_creator_game(p_game_id uuid)
returns table(
  session_id uuid,
  game_id uuid,
  title text,
  description text,
  theme text,
  items jsonb,
  creator_id uuid,
  creator_name text,
  unique_players bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  game_row public.creator_games%rowtype;
  v_game_session_id uuid;
  v_daily_sessions integer;
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;
  if p_game_id is null then
    raise exception 'creator_game_not_found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select count(*) into v_daily_sessions
  from public.creator_game_sessions as sessions
  where sessions.player_id = v_user_id
    and sessions.started_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  if v_daily_sessions >= 20 then
    raise exception 'creator_game_daily_limit_reached' using errcode = '22023';
  end if;

  select games.* into game_row
  from public.creator_games as games
  where games.id = p_game_id
    and games.status = 'published';
  if not found then
    raise exception 'creator_game_not_found' using errcode = 'P0002';
  end if;
  if game_row.creator_id = v_user_id then
    raise exception 'cannot_count_own_creator_game' using errcode = '22023';
  end if;

  insert into public.creator_game_sessions (game_id, player_id)
  values (p_game_id, v_user_id)
  returning id into v_game_session_id;

  return query
    select
      v_game_session_id,
      game_row.id,
      game_row.title,
      game_row.description,
      game_row.theme,
      game_row.items,
      game_row.creator_id,
      profiles.display_name,
      (select count(*) from public.creator_game_players as players where players.game_id = game_row.id)
    from public.profiles as profiles
    where profiles.id = game_row.creator_id;
end;
$$;

create or replace function public.complete_creator_game(p_session_id uuid)
returns table(unique_players bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_game_id uuid;
  v_creator_id uuid;
  v_started_at timestamptz;
  v_session_completed_at timestamptz;
  v_player_inserted uuid;
  v_player_count bigint;
  v_week_start date := date_trunc('week', now() at time zone 'utc')::date;
  v_weekly_total integer;
  v_reward integer := 0;
  v_wallet_balance integer;
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;
  if p_session_id is null then
    raise exception 'creator_game_session_not_found' using errcode = 'P0002';
  end if;

  select
    sessions.game_id,
    games.creator_id,
    sessions.started_at,
    sessions.completed_at
  into v_game_id, v_creator_id, v_started_at, v_session_completed_at
  from public.creator_game_sessions as sessions
  join public.creator_games as games on games.id = sessions.game_id
  where sessions.id = p_session_id
    and sessions.player_id = v_user_id
    and games.status = 'published'
  for update of sessions;

  if not found then
    raise exception 'creator_game_session_not_found' using errcode = 'P0002';
  end if;
  if v_session_completed_at is not null then
    select count(*) into v_player_count
    from public.creator_game_players as players
    where players.game_id = v_game_id;
    return query select coalesce(v_player_count, 0);
    return;
  end if;
  if v_started_at > now() - interval '20 seconds'
    or v_started_at < now() - interval '10 minutes' then
    raise exception 'creator_game_session_invalid' using errcode = '22023';
  end if;

  update public.creator_game_sessions
  set completed_at = now()
  where id = p_session_id;

  insert into public.creator_game_players (game_id, player_id)
  values (v_game_id, v_user_id)
  on conflict do nothing
  returning player_id into v_player_inserted;

  select count(*) into v_player_count
  from public.creator_game_players as players
  where players.game_id = v_game_id;

  if v_player_inserted is not null and v_player_count % 10 = 0 then
    perform pg_advisory_xact_lock(hashtextextended(v_creator_id::text, 0));

    insert into public.creator_weekly_points (creator_id, week_start)
    values (v_creator_id, v_week_start)
    on conflict do nothing;

    select weekly.points_awarded into v_weekly_total
    from public.creator_weekly_points as weekly
    where weekly.creator_id = v_creator_id
      and weekly.week_start = v_week_start
    for update;

    insert into public.studio_point_wallets (user_id)
    values (v_creator_id)
    on conflict (user_id) do nothing;

    select wallet.points into v_wallet_balance
    from public.studio_point_wallets as wallet
    where wallet.user_id = v_creator_id
    for update;

    v_reward := least(
      25,
      greatest(0, 250 - v_weekly_total),
      greatest(0, 2000000000 - v_wallet_balance)
    );
    insert into public.creator_game_milestones (
      game_id, milestone, creator_id, week_start, points_awarded
    )
    values (
      v_game_id,
      (v_player_count / 10)::integer,
      v_creator_id,
      v_week_start,
      v_reward
    )
    on conflict do nothing;

    if found and v_reward > 0 then
      update public.creator_weekly_points as weekly
      set points_awarded = weekly.points_awarded + v_reward
      where weekly.creator_id = v_creator_id
            and weekly.week_start = v_week_start;

      insert into public.studio_point_wallets as wallet (user_id, points)
      values (v_creator_id, v_reward)
      on conflict (user_id) do update
            set points = wallet.points + v_reward,
            updated_at = now()
      returning wallet.points into v_wallet_balance;

      insert into public.studio_point_ledger (user_id, amount, reason, source_key)
      values (
            v_creator_id,
            v_reward,
        'creator-reward',
            'creator-game:' || v_game_id::text || ':' || (v_player_count / 10)::text
      );
    end if;
  end if;

  if v_reward = 0 then
    select coalesce(wallet.points, 0) into v_wallet_balance
    from public.studio_point_wallets as wallet
    where wallet.user_id = v_creator_id;
  end if;

  return query select coalesce(v_player_count, 0);
end;
$$;

revoke all on function public.studio_is_valid_game_items(jsonb) from public, anon, authenticated;
revoke all on function public.studio_is_valid_blueprint(text, jsonb) from public, anon, authenticated;
revoke all on function public.get_studio_state() from public, anon, authenticated;
revoke all on function public.start_minigame_session(text) from public, anon, authenticated;
revoke all on function public.claim_minigame_reward(uuid) from public, anon, authenticated;
revoke all on function public.buy_studio_cosmetic(text) from public, anon, authenticated;
revoke all on function public.equip_studio_cosmetic(text) from public, anon, authenticated;
revoke all on function public.save_creator_game(uuid, text, text, text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.get_public_creator_games() from public, anon, authenticated;
revoke all on function public.get_my_creator_games() from public, anon, authenticated;
revoke all on function public.start_creator_game(uuid) from public, anon, authenticated;
revoke all on function public.complete_creator_game(uuid) from public, anon, authenticated;

grant execute on function public.get_studio_state() to authenticated;
grant execute on function public.start_minigame_session(text) to authenticated;
grant execute on function public.claim_minigame_reward(uuid) to authenticated;
grant execute on function public.buy_studio_cosmetic(text) to authenticated;
grant execute on function public.equip_studio_cosmetic(text) to authenticated;
grant execute on function public.save_creator_game(uuid, text, text, text, jsonb, boolean) to authenticated;
grant execute on function public.get_public_creator_games() to anon, authenticated;
grant execute on function public.get_my_creator_games() to authenticated;
grant execute on function public.start_creator_game(uuid) to authenticated;
grant execute on function public.complete_creator_game(uuid) to authenticated;
