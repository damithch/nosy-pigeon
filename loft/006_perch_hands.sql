-- The perch's hands: one place that knows what a tap means.
-- Telegram (coo), the polling fallback in pigeon.py and the loft window (dashboard)
-- all call these functions instead of writing to the tables themselves.
--
-- A new role, pigeon_hands, may run these functions and nothing else: it cannot
-- read, insert, update or delete any table directly. Its password is set separately
-- and never kept in the repo:
--   alter role pigeon_hands with login password '...';

-- Done or Pass. Done also starts an application (summarised later); Pass drops it.
-- Returns false when the crumb isn't in the loft, so nothing was saved.
create or replace function pigeon.peck(p_fp text, p_who text, p_verdict text)
returns boolean
language plpgsql security definer
set search_path = pg_catalog, pigeon
as $$
begin
  if p_verdict not in ('done', 'pass') then
    raise exception 'unknown verdict';
  end if;
  if coalesce(trim(p_who), '') = '' then
    raise exception 'who is missing';
  end if;
  insert into pigeon.pecks (fp, who, verdict)
  select p_fp, p_who, p_verdict where exists (select 1 from pigeon.crumbs where fp = p_fp)
  on conflict (fp, who) do update set verdict = excluded.verdict, at = now();
  if not found then
    return false;
  end if;
  if p_verdict = 'done' then
    insert into pigeon.applications (fp, who, title, org, link)
    select fp, p_who, title, org, link from pigeon.crumbs where fp = p_fp
    on conflict (fp, who) do nothing;
  else
    delete from pigeon.applications where fp = p_fp and who = p_who;
  end if;
  return true;
end $$;

-- Undo a tap: forget the verdict and any application it started.
create or replace function pigeon.unpeck(p_fp text, p_who text)
returns void
language sql security definer
set search_path = pg_catalog, pigeon
as $$
  delete from pigeon.pecks where fp = p_fp and who = p_who;
  delete from pigeon.applications where fp = p_fp and who = p_who;
$$;

-- How an application went: interview | offer | rejected | applied.
-- Picking the status it already has clears it back to 'applied' (same as the Telegram buttons).
-- 'waiting' only notes that the perch was asked, so the evening nudge waits a while.
-- Returns the status now stored, or null when there is no such application.
create or replace function pigeon.set_status(p_fp text, p_who text, p_status text)
returns text
language plpgsql security definer
set search_path = pg_catalog, pigeon
as $$
declare now_status text;
begin
  if p_status = 'waiting' then
    update pigeon.applications set nudged_at = now()
    where fp = p_fp and who = p_who returning status into now_status;
    return now_status;
  end if;
  if p_status not in ('applied', 'interview', 'offer', 'rejected') then
    raise exception 'unknown status';
  end if;
  update pigeon.applications
  set status = case when status = p_status then 'applied' else p_status end,
      status_at = now(), updated_at = now()
  where fp = p_fp and who = p_who
  returning status into now_status;
  return now_status;
end $$;

-- only the owner and the hands may call them
revoke all on function pigeon.peck(text, text, text), pigeon.unpeck(text, text),
                       pigeon.set_status(text, text, text) from public, anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'pigeon_hands') then
    create role pigeon_hands nologin;
  end if;
end $$;

grant usage on schema pigeon to pigeon_hands;
grant execute on function pigeon.peck(text, text, text), pigeon.unpeck(text, text),
                          pigeon.set_status(text, text, text) to pigeon_hands;
