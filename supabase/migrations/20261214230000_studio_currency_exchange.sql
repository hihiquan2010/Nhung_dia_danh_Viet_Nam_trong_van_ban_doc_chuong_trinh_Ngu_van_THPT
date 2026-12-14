alter table public.studio_point_wallets
  add column if not exists store_currency numeric(12, 2) not null default 0
  check (store_currency between 0 and 20000000);

alter table public.studio_cosmetics
  drop constraint if exists studio_cosmetics_points_price_check;

alter table public.studio_cosmetics
  alter column points_price type numeric(10, 2)
  using (points_price::numeric / 100);

alter table public.studio_cosmetics
  rename column points_price to currency_price;

alter table public.studio_cosmetics
  add constraint studio_cosmetics_currency_price_check
  check (currency_price between 0.01 and 100);

alter table public.studio_characters
  drop constraint if exists studio_characters_points_price_check;

alter table public.studio_characters
  alter column points_price type numeric(10, 2)
  using (points_price::numeric / 100);

alter table public.studio_characters
  rename column points_price to currency_price;

alter table public.studio_characters
  add constraint studio_characters_currency_price_check
  check (currency_price between 0 and 100);

alter table public.studio_point_ledger
  drop constraint if exists studio_point_ledger_reason_check;

alter table public.studio_point_ledger
  add constraint studio_point_ledger_reason_check
  check (
    reason in (
      'game-reward',
      'cosmetic-purchase',
      'creator-reward',
      'currency-exchange'
    )
  );

create table if not exists public.studio_currency_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(12, 2) not null check (amount <> 0),
  reason text not null check (
    reason in ('points-exchange', 'cosmetic-purchase', 'character-purchase')
  ),
  source_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, source_key)
);

alter table public.studio_currency_ledger enable row level security;
revoke all on table public.studio_currency_ledger from public, anon, authenticated;

drop function if exists public.get_studio_state();
create function public.get_studio_state()
returns table(
  points integer,
  store_currency numeric,
  equipped_skin_id text,
  owned_skin_ids text[]
)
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
      wallet.store_currency,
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
    group by wallet.points, wallet.store_currency, profile.equipped_skin_id;
end;
$$;

create or replace function public.exchange_studio_points(p_points integer)
returns table(points integer, store_currency numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_exchange_id uuid;
  v_current_points integer;
  v_current_currency numeric(12, 2);
  v_currency_awarded numeric(12, 2);
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;

  if p_points is null or p_points < 1 then
    raise exception 'invalid_exchange_amount' using errcode = '22023';
  end if;

  v_currency_awarded := p_points::numeric / 100;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  insert into public.studio_point_wallets (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  select wallet.points, wallet.store_currency
  into v_current_points, v_current_currency
  from public.studio_point_wallets as wallet
  where wallet.user_id = v_user_id
  for update;

  if v_current_points < p_points then
    raise exception 'insufficient_studio_points' using errcode = '22023';
  end if;
  if v_current_currency + v_currency_awarded > 20000000 then
    raise exception 'studio_currency_limit' using errcode = '22023';
  end if;

  v_exchange_id := gen_random_uuid();
  update public.studio_point_wallets as wallet
  set points = wallet.points - p_points,
      store_currency = wallet.store_currency + v_currency_awarded,
      updated_at = now()
  where wallet.user_id = v_user_id
  returning wallet.points, wallet.store_currency
  into v_current_points, v_current_currency;

  insert into public.studio_point_ledger (user_id, amount, reason, source_key)
  values (
    v_user_id,
    -p_points,
    'currency-exchange',
    'exchange:' || v_exchange_id::text
  );

  insert into public.studio_currency_ledger (user_id, amount, reason, source_key)
  values (
    v_user_id,
    v_currency_awarded,
    'points-exchange',
    'exchange:' || v_exchange_id::text
  );

  return query select v_current_points, v_current_currency;
end;
$$;

drop function if exists public.buy_studio_cosmetic(text);
create function public.buy_studio_cosmetic(p_cosmetic_id text)
returns table(store_currency numeric, purchased boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_price numeric(10, 2);
  v_current_balance numeric(12, 2);
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select cosmetics.currency_price into v_price
  from public.studio_cosmetics as cosmetics
  where cosmetics.id = p_cosmetic_id and cosmetics.enabled;
  if v_price is null then
    raise exception 'cosmetic_not_found' using errcode = 'P0002';
  end if;

  insert into public.studio_point_wallets (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  select wallet.store_currency into v_current_balance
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
    raise exception 'insufficient_store_currency' using errcode = '22023';
  end if;

  update public.studio_point_wallets as wallet
  set store_currency = wallet.store_currency - v_price,
      updated_at = now()
  where wallet.user_id = v_user_id
  returning wallet.store_currency into v_current_balance;

  insert into public.studio_cosmetic_inventory (user_id, cosmetic_id)
  values (v_user_id, p_cosmetic_id);

  insert into public.studio_currency_ledger (user_id, amount, reason, source_key)
  values (v_user_id, -v_price, 'cosmetic-purchase', 'cosmetic:' || p_cosmetic_id);

  return query select v_current_balance, true;
end;
$$;

drop function if exists public.buy_studio_character(text);
create function public.buy_studio_character(p_character_id text)
returns table(store_currency numeric, purchased boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_price numeric(10, 2);
  v_is_default boolean;
  v_current_balance numeric(12, 2);
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;

  select characters.currency_price, characters.is_default
  into v_price, v_is_default
  from public.studio_characters as characters
  where characters.id = p_character_id and characters.enabled;
  if v_price is null then
    raise exception 'character_not_found' using errcode = 'P0002';
  end if;
  if v_is_default then
    raise exception 'character_is_free' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  insert into public.studio_point_wallets (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  select wallet.store_currency into v_current_balance
  from public.studio_point_wallets as wallet
  where wallet.user_id = v_user_id
  for update;

  if exists (
    select 1 from public.studio_character_inventory as inventory
    where inventory.user_id = v_user_id
      and inventory.character_id = p_character_id
  ) then
    return query select v_current_balance, false;
    return;
  end if;

  if v_current_balance < v_price then
    raise exception 'insufficient_store_currency' using errcode = '22023';
  end if;

  update public.studio_point_wallets as wallet
  set store_currency = wallet.store_currency - v_price,
      updated_at = now()
  where wallet.user_id = v_user_id
  returning wallet.store_currency into v_current_balance;

  insert into public.studio_character_inventory (user_id, character_id)
  values (v_user_id, p_character_id);

  insert into public.studio_currency_ledger (user_id, amount, reason, source_key)
  values (v_user_id, -v_price, 'character-purchase', 'character:' || p_character_id);

  return query select v_current_balance, true;
end;
$$;

revoke all on function public.get_studio_state() from public, anon, authenticated;
revoke all on function public.exchange_studio_points(integer) from public, anon, authenticated;
revoke all on function public.buy_studio_cosmetic(text) from public, anon, authenticated;
revoke all on function public.buy_studio_character(text) from public, anon, authenticated;

grant execute on function public.get_studio_state() to authenticated;
grant execute on function public.exchange_studio_points(integer) to authenticated;
grant execute on function public.buy_studio_cosmetic(text) to authenticated;
grant execute on function public.buy_studio_character(text) to authenticated;
