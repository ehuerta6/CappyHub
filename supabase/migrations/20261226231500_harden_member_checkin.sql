-- Enforce limits on all future writes without rejecting or rewriting older records.
alter table public.event_members
  add constraint event_members_full_name_length_check
    check (pg_catalog.char_length(full_name) <= 120) not valid,
  add constraint event_members_email_length_check
    check (pg_catalog.char_length(email) <= 254) not valid;

create or replace function public.submit_event_member_checkin(
  p_token uuid, p_full_name text, p_email text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.events%rowtype;
  checked_at timestamptz;
  trimmed_name text := pg_catalog.btrim(coalesce(p_full_name, ''), E' \t\n\r');
  trimmed_email text := pg_catalog.btrim(coalesce(p_email, ''), E' \t\n\r');
begin
  if trimmed_name = '' or trimmed_email = '' then
    raise exception 'Name and email are required';
  end if;
  if pg_catalog.char_length(trimmed_name) > 120 then
    raise exception 'Name must be 120 characters or fewer';
  end if;
  if pg_catalog.char_length(trimmed_email) > 254 then
    raise exception 'Email must be 254 characters or fewer';
  end if;
  select * into e from public.events where checkin_token=p_token for update;
  if not found or e.deleted_at is not null or e.status='cancelled' then
    raise exception 'Check-in is unavailable';
  end if;
  if exists(select 1 from public.academic_periods p where e.event_date between p.starts_on and p.ends_on
      and p.ends_on < (pg_catalog.statement_timestamp() at time zone 'America/Denver')::date) then
    raise exception 'Historical period is read-only';
  end if;
  -- Evaluate after acquiring the Event lock, even for a queued submission.
  checked_at := pg_catalog.clock_timestamp();
  if checked_at < e.starts_at - interval '30 minutes'
      or checked_at >= e.ends_at then
    raise exception 'Member check-in is closed';
  end if;
  -- The locked occurrence serializes submissions. Check capacity before
  -- deduplication so the response cannot disclose registered emails.
  if exists (
    select 1 from public.event_members m
    where m.event_id=e.id
      and m.checked_in_at > checked_at - interval '1 minute'
    offset 599
  ) then
    raise exception 'Member check-in rate limit exceeded';
  end if;
  insert into public.event_members(event_id,full_name,email)
    values(e.id,trimmed_name,trimmed_email)
    on conflict(event_id,normalized_email) do nothing;
end;
$$;
revoke all on function public.submit_event_member_checkin(uuid,text,text) from public;
grant execute on function public.submit_event_member_checkin(uuid,text,text) to anon,authenticated;
