-- Ears: phones that get a push notification for every new job (the Loft phone app).
-- The app hands its Expo push token to Loft (/api/app/ear), and Loft saves it through
-- pigeon.add_ear with the pigeon_hands role, which still cannot read or write any table itself.
-- The pigeon (owner role) reads the tokens when it sends alerts, and drops a token that Expo
-- says is no longer registered. Telegram keeps working exactly as before.
-- Safe to run more than once.

create table if not exists pigeon.ears (
  token      text primary key,
  who        text not null,
  platform   text not null default 'other',
  device     text,
  added_at   timestamptz not null default now(),
  seen_at    timestamptz not null default now(),
  last_ok_at timestamptz,
  fails      int not null default 0
);

-- Push tokens are nobody's business but the pigeon's: no read policy for the viewer seat.
alter table pigeon.ears enable row level security;
revoke all on pigeon.ears from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'pigeon_viewer') then
    execute 'revoke all on pigeon.ears from pigeon_viewer';
  end if;
end $$;

create or replace function pigeon.add_ear(p_token text, p_who text, p_platform text, p_device text)
returns void
language plpgsql security definer
set search_path = pg_catalog, pigeon
as $$
begin
  if p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$' then
    raise exception 'not an expo push token';
  end if;
  if coalesce(trim(p_who), '') = '' then
    raise exception 'who is missing';
  end if;
  insert into pigeon.ears (token, who, platform, device)
  values (p_token, p_who, coalesce(nullif(p_platform, ''), 'other'), left(p_device, 80))
  on conflict (token) do update
    set who = excluded.who, platform = excluded.platform, device = excluded.device,
        seen_at = now(), fails = 0;
  -- keep it tidy: at most 10 phones per person, newest first
  delete from pigeon.ears where who = p_who and token in (
    select token from pigeon.ears where who = p_who order by seen_at desc offset 10);
end $$;

create or replace function pigeon.drop_ear(p_token text)
returns void
language sql security definer
set search_path = pg_catalog, pigeon
as $$
  delete from pigeon.ears where token = p_token;
$$;

revoke all on function pigeon.add_ear(text, text, text, text), pigeon.drop_ear(text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'pigeon_hands') then
    execute 'grant execute on function pigeon.add_ear(text, text, text, text), pigeon.drop_ear(text) to pigeon_hands';
  end if;
end $$;
