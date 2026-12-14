create table if not exists public.studio_characters (
  id text primary key check (
    id in (
      'character-reader',
      'character-explorer',
      'character-poet',
      'character-bamboo',
      'character-lotus',
      'character-starlight'
    )
  ),
  name text not null check (char_length(name) between 1 and 60),
  description text not null check (char_length(description) between 1 and 160),
  points_price integer not null check (points_price between 0 and 10000),
  is_default boolean not null default false,
  enabled boolean not null default true,
  check ((is_default and points_price = 0) or (not is_default and points_price > 0))
);

insert into public.studio_characters (id, name, description, points_price, is_default)
values
  ('character-reader', 'Người đọc', 'Nhân vật mặc định yêu sách và khám phá tri thức.', 0, true),
  ('character-explorer', 'Nhà thám hiểm', 'Nhân vật mặc định sẵn sàng khám phá vùng đất mới.', 0, true),
  ('character-poet', 'Thi sĩ', 'Nhân vật mặc định mang cảm hứng văn chương.', 0, true),
  ('character-bamboo', 'Lữ khách tre', 'Nhân vật sưu tầm lấy cảm hứng từ sắc tre Việt.', 80, false),
  ('character-lotus', 'Sứ giả sen', 'Nhân vật sưu tầm với điểm nhấn hoa sen.', 120, false),
  ('character-starlight', 'Người giữ sao', 'Nhân vật sưu tầm dành cho người chơi bền bỉ.', 180, false)
on conflict (id) do update
set name = excluded.name,
    description = excluded.description,
    points_price = excluded.points_price,
    is_default = excluded.is_default,
    enabled = true;

alter table public.profiles
  add column if not exists equipped_character_id text;

update public.profiles
set equipped_character_id = 'character-reader'
where equipped_character_id is null;

alter table public.profiles
  alter column equipped_character_id set default 'character-reader',
  alter column equipped_character_id set not null;

alter table public.profiles
  drop constraint if exists profiles_equipped_character_id_values;

alter table public.profiles
  add constraint profiles_equipped_character_id_values
  check (
    equipped_character_id in (
      'character-reader',
      'character-explorer',
      'character-poet',
      'character-bamboo',
      'character-lotus',
      'character-starlight'
    )
  );

create table if not exists public.studio_character_inventory (
  user_id uuid not null references public.profiles (id) on delete cascade,
  character_id text not null references public.studio_characters (id),
  acquired_at timestamptz not null default now(),
  primary key (user_id, character_id)
);

alter table public.studio_characters enable row level security;
alter table public.studio_character_inventory enable row level security;

revoke all on table public.studio_characters from anon, authenticated;
revoke all on table public.studio_character_inventory from anon, authenticated;

create policy "Enabled studio characters are readable"
  on public.studio_characters for select
  to anon, authenticated
  using (enabled);

create policy "Players can read their character inventory"
  on public.studio_character_inventory for select
  to authenticated
  using ((select auth.uid()) = user_id);

grant select on public.studio_characters to anon, authenticated;
grant select on public.studio_character_inventory to authenticated;

create or replace function public.enforce_owned_studio_character()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if new.equipped_character_id is not distinct from old.equipped_character_id
    or v_user_id is null then
    return new;
  end if;

  if not exists (
    select 1
    from public.studio_characters as characters
    where characters.id = new.equipped_character_id
      and (
        (characters.is_default and characters.enabled)
        or exists (
          select 1
          from public.studio_character_inventory as inventory
          where inventory.user_id = v_user_id
            and inventory.character_id = characters.id
        )
      )
  ) then
    raise exception 'character_not_owned' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_enforce_owned_studio_character on public.profiles;
create trigger profiles_enforce_owned_studio_character
  before update of equipped_character_id on public.profiles
  for each row execute function public.enforce_owned_studio_character();

create or replace function public.get_studio_character_state()
returns table(equipped_character_id text, owned_character_ids text[])
language sql
stable
security definer
set search_path = ''
as $$
  select
    profile.equipped_character_id,
    coalesce(
      array_agg(
        characters.id
        order by characters.is_default desc, characters.points_price, characters.id
      ) filter (where characters.id is not null),
      array[]::text[]
    )
  from public.profiles as profile
  left join public.studio_characters as characters
    on characters.enabled
    and (
      characters.is_default
      or exists (
        select 1
        from public.studio_character_inventory as inventory
        where inventory.user_id = profile.id
          and inventory.character_id = characters.id
      )
    )
  where profile.id = auth.uid()
  group by profile.equipped_character_id;
$$;

create or replace function public.buy_studio_character(p_character_id text)
returns table(points integer, purchased boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_price integer;
  v_is_default boolean;
  v_current_balance integer;
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id and email_confirmed_at is not null
  ) then
    raise exception 'verified_account_required' using errcode = '42501';
  end if;

  select characters.points_price, characters.is_default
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

  select wallet.points into v_current_balance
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
    raise exception 'insufficient_studio_points' using errcode = '22023';
  end if;

  update public.studio_point_wallets as wallet
  set points = wallet.points - v_price, updated_at = now()
  where wallet.user_id = v_user_id
  returning wallet.points into v_current_balance;

  insert into public.studio_character_inventory (user_id, character_id)
  values (v_user_id, p_character_id);

  insert into public.studio_point_ledger (user_id, amount, reason, source_key)
  values (v_user_id, -v_price, 'cosmetic-purchase', 'character:' || p_character_id);

  return query select v_current_balance, true;
end;
$$;

create or replace function public.equip_studio_character(p_character_id text)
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

  if p_character_id is null or not exists (
    select 1
    from public.studio_characters as characters
    where characters.id = p_character_id
      and (
        (characters.is_default and characters.enabled)
        or exists (
          select 1
          from public.studio_character_inventory as inventory
          where inventory.user_id = v_user_id
            and inventory.character_id = characters.id
        )
      )
  ) then
    raise exception 'character_not_owned' using errcode = '42501';
  end if;

  update public.profiles
  set equipped_character_id = p_character_id
  where id = v_user_id;

  return p_character_id;
end;
$$;

revoke all on function public.enforce_owned_studio_character() from public, anon, authenticated;
revoke all on function public.get_studio_character_state() from public, anon, authenticated;
revoke all on function public.buy_studio_character(text) from public, anon, authenticated;
revoke all on function public.equip_studio_character(text) from public, anon, authenticated;

grant execute on function public.get_studio_character_state() to authenticated;
grant execute on function public.buy_studio_character(text) to authenticated;
grant execute on function public.equip_studio_character(text) to authenticated;
