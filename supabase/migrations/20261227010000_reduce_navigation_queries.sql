-- Keep the original void RPC callable during rollout. New callers need to
-- know whether a review actually changed the header or dashboard.
create function public.review_page_notifications(p_entity_type text,p_entity_id bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  changed bigint;
  recipient bigint := private.current_active_officer_id();
begin
  if p_entity_type not in ('event','task','point','warning') then
    raise exception 'Invalid notification target';
  end if;
  update public.notifications set reviewed_at=coalesce(reviewed_at,pg_catalog.now()),
    read_at=coalesce(read_at,pg_catalog.now())
  where recipient_officer_id=recipient and entity_type=p_entity_type
    and (reviewed_at is null or read_at is null)
    and priority='important' and case
      when p_entity_type in ('event','task') then entity_id=p_entity_id
      when p_entity_type='point' then p_entity_id=0 or entity_id=p_entity_id
      when p_entity_type='warning' then exists(select 1 from public.officer_warnings w
        where w.id=notifications.entity_id and w.officer_id=p_entity_id)
      else false end;
  get diagnostics changed = row_count;
  return changed;
end;
$$;
revoke all on function public.review_page_notifications(text,bigint) from public,anon,authenticated;
grant execute on function public.review_page_notifications(text,bigint) to authenticated;

create or replace function private.mark_notifications_reviewed(p_entity_type text,p_entity_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.review_page_notifications(p_entity_type,p_entity_id);
end;
$$;

-- Aggregate each relationship separately to avoid multiplying assignment
-- and signup rows. Invoker privileges preserve the caller's existing RLS.
create function public.officer_activity_counts(
  p_officer_ids bigint[], p_today date, p_start date default null, p_end date default null
) returns table (
  officer_id bigint, due bigint, completed bigint, pending bigint,
  upcoming bigint, volunteer bigint, attendee bigint
) language sql stable security invoker set search_path = '' as $$
  with task_counts as (
    select a.officer_id,
      count(*) filter (where t.due_date < p_today) as due,
      count(*) filter (where t.due_date < p_today and a.completed_at is not null
        and a.completion_approval_pending is not true) as completed,
      count(*) filter (where a.completion_approval_pending) as pending,
      count(*) filter (where t.due_date >= p_today) as upcoming
    from public.task_officer_assignments a join public.tasks t on t.id=a.task_id
    where a.officer_id=any(p_officer_ids) and a.removed_at is null
      and t.removed_at is null and t.no_longer_needed_at is null
      and (p_start is null or t.due_date >= p_start)
      and (p_end is null or t.due_date <= p_end)
    group by a.officer_id
  ), event_counts as (
    select s.officer_id,
      count(*) filter (where s.participation_type='volunteer') as volunteer,
      count(*) filter (where s.participation_type='attendee') as attendee
    from public.event_officers s join public.events e on e.id=s.event_id
    where s.officer_id=any(p_officer_ids) and s.removed_at is null
      and e.deleted_at is null and e.status <> 'cancelled'
      and (p_start is null or e.event_date >= p_start)
      and (p_end is null or e.event_date <= p_end)
    group by s.officer_id
  )
  select o.id, coalesce(t.due,0), coalesce(t.completed,0), coalesce(t.pending,0),
    coalesce(t.upcoming,0), coalesce(e.volunteer,0), coalesce(e.attendee,0)
  from public.officers o
  left join task_counts t on t.officer_id=o.id
  left join event_counts e on e.officer_id=o.id
  where o.id=any(p_officer_ids)
  order by o.id
$$;
revoke all on function public.officer_activity_counts(bigint[],date,date,date) from public,anon,authenticated;
grant execute on function public.officer_activity_counts(bigint[],date,date,date) to authenticated;
