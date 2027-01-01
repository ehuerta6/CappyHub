-- Keep prior archives, batch receipts and suspended awards intact. Disable old
-- public actions, including aliases. Schedule shortening remains an edit.
revoke execute on function private.delete_event(bigint), public.delete_event(bigint),
  private.remove_event(bigint), public.remove_event(bigint),
  private.restore_deleted_event(bigint), public.restore_deleted_event(bigint),
  private.restore_event_archive(bigint), public.restore_event_archive(bigint),
  private.remove_task(bigint), public.remove_task(bigint),
  private.restore_task(bigint), public.restore_task(bigint),
  private.mutate_recurring_event_lifecycle(bigint,text,text,uuid,bigint,integer),
  public.mutate_recurring_event_lifecycle(bigint,text,text,uuid,bigint,integer),
  private.mutate_recurring_task_lifecycle(bigint,text,text,uuid,bigint,integer),
  public.mutate_recurring_task_lifecycle(bigint,text,text,uuid,bigint,integer)
  from public, anon, authenticated;

-- Close the old remove operation in every wrapper of the two edit engines.
do $$
declare routine regprocedure; definition text;
begin
  foreach routine in array array[
    'private.mutate_recurring_event(bigint,text,text,uuid,bigint,integer,jsonb,text,date[])'::regprocedure,
    'private.mutate_recurring_task(bigint,text,text,uuid,bigint,integer,jsonb,text,date[])'::regprocedure
  ] loop
    definition := pg_get_functiondef(routine);
    if position('p_operation not in (''edit'',''remove''' in definition)=0 then
      raise exception 'Expected recurrence operation guard in %',routine;
    end if;
    execute replace(definition,'p_operation not in (''edit'',''remove''','p_operation not in (''edit''');
  end loop;
end;
$$;

-- Only schedule identity survives. Edits can create descendant series, so
-- check their ancestors when an occurrence is inserted or remapped.
create table private.deleted_schedule_keys (
  domain text not null,
  series_id bigint not null,
  recurrence_key date not null,
  primary key(domain,series_id,recurrence_key)
);
create function private.guard_deleted_schedule_key() returns trigger
language plpgsql security definer set search_path='' as $$
declare ancestor bigint:=new.recurrence_series_id;
begin
  while ancestor is not null loop
    if exists(select from private.deleted_schedule_keys k where k.domain=tg_argv[0]
      and k.series_id=ancestor and k.recurrence_key=new.recurrence_key) then
      raise exception 'Schedule would recreate a removed occurrence';
    end if;
    if tg_argv[0]='event' then
      select parent_series_id into ancestor from public.event_series where id=ancestor;
    else
      select parent_series_id into ancestor from public.task_series where id=ancestor;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.guard_deleted_schedule_key() from public, anon, authenticated;
create trigger guard_deleted_event_schedule_key before insert or update of recurrence_series_id,recurrence_key
  on public.events for each row execute function private.guard_deleted_schedule_key('event');
create trigger guard_deleted_task_schedule_key before insert or update of recurrence_series_id,recurrence_key
  on public.tasks for each row execute function private.guard_deleted_schedule_key('task');

-- The external entry has a deterministic ID. Recovery needs neither an Event
-- snapshot nor any roster, title or Point information.
create table private.calendar_deletions (
  event_id bigint primary key,
  event_date date not null,
  branches bigint[] not null,
  pending boolean not null default true,
  revision bigint not null default 1
);
revoke all on private.calendar_deletions, private.deleted_schedule_keys from public, anon, authenticated;

create function private.pending_calendar_deletions()
returns table(event_id bigint,event_date date,revision bigint)
language sql stable security definer set search_path='' as $$
  select d.event_id,d.event_date,d.revision from private.calendar_deletions d
  where private.current_active_officer_id() is not null and private.can_manage_branches(d.branches)
    and d.pending and not exists(select from public.academic_periods p
      where d.event_date between p.starts_on and p.ends_on
      and p.ends_on<(statement_timestamp() at time zone 'America/Denver')::date)
  order by d.event_date,d.event_id
$$;
create function public.pending_calendar_deletions()
returns table(event_id bigint,event_date date,revision bigint)
language sql security definer set search_path='' as $$
  select * from private.pending_calendar_deletions()
$$;
create function private.complete_calendar_deletion(p_event_id bigint,p_revision bigint)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.role() <> 'service_role' then raise exception 'Trusted Calendar sync required'; end if;
  update private.calendar_deletions d set pending=false where d.event_id=p_event_id and d.revision=p_revision
    and exists(select from private.pending_calendar_deletions() p where p.event_id=p_event_id);
  return found;
end;
$$;
create function public.complete_calendar_deletion(p_event_id bigint,p_revision bigint)
returns boolean language sql security definer set search_path='' as $$
  select private.complete_calendar_deletion(p_event_id,p_revision)
$$;

-- A publication that raced deletion may finish after the first removal.
-- Only reopen a real receipt for the same authorized scope.
create function private.retry_deleted_calendar_event(p_event_id bigint)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update private.calendar_deletions d set pending=true,revision=d.revision+1 where d.event_id=p_event_id
    and private.current_active_officer_id() is not null and
      (private.current_is_admin() or private.current_is_event_executive() or private.current_is_lead());
  return found and exists(select from private.pending_calendar_deletions() p where p.event_id=p_event_id);
end;
$$;
create function public.retry_deleted_calendar_event(p_event_id bigint)
returns boolean language sql security invoker set search_path='' as $$
  select private.retry_deleted_calendar_event(p_event_id)
$$;
revoke all on function public.retry_deleted_calendar_event(bigint), private.retry_deleted_calendar_event(bigint)
  from public,anon,authenticated;
grant execute on function public.retry_deleted_calendar_event(bigint), private.retry_deleted_calendar_event(bigint)
  to authenticated;

create function private.permanent_occurrence_delete(
  p_domain text,p_selected_id bigint,p_scope text,p_series_id bigint,p_revision integer,
  p_expected text,p_token text,p_apply boolean
) returns table(impact text,affected_ids bigint[])
language plpgsql security definer set search_path='' as $$
declare
  previous_day date; boundary date; last_day date; ids bigint[]; per_occurrence text; item record;
begin
  if private.current_active_officer_id() is null then raise exception 'Unauthorized'; end if;
  if p_domain is null or p_domain not in ('event','task') or p_scope is null or
    p_scope not in ('occurrence','following','series') or
    (p_series_id is null and p_scope<>'occurrence') then raise exception 'Invalid recurrence scope'; end if;
  if p_apply and p_token is distinct from 'DELETE' then raise exception 'Type DELETE to confirm'; end if;
  -- Match period edits: acquire the shared period advisory lock before row
  -- locks. AccessShare reads below are compatible with an in-flight update.
  perform pg_catalog.pg_advisory_xact_lock_shared(421,1);
  if p_series_id is not null then
    if p_domain='event' then
      select ends_on into last_day from public.event_series
        where id=p_series_id and revision=p_revision and not retired for update;
    else
      select ends_on into last_day from public.task_series
        where id=p_series_id and revision=p_revision and not retired for update;
    end if;
    if not found then raise exception 'Series changed; reload and try again'; end if;
  end if;
  if p_domain='event' then
    select recurrence_key into boundary from public.events where id=p_selected_id
      and recurrence_series_id is not distinct from p_series_id and deleted_at is null for update;
    if not found then raise exception 'Event not found'; end if;
    for item in select * from public.events e where deleted_at is null and
      (id=p_selected_id or (recurrence_series_id=p_series_id and recurrence_key<=last_day and
       (p_scope='series' or (p_scope='following' and recurrence_key>=boundary))))
      order by recurrence_key,id for update loop
      if not private.can_manage_event(item.id) then raise exception 'Event outside branch scope'; end if;
      perform private.assert_event_period_writable(item.event_date);
      ids:=array_append(ids,item.id);
    end loop;
    perform from public.event_officers where event_id=any(ids) for update;
    perform from public.event_time_slots where event_id=any(ids) for update;
    perform from public.event_members where event_id=any(ids) for update;
    perform from public.event_time_slot_officers where event_id=any(ids) for update;
    perform from public.task_events where event_id=any(ids) for update;
    perform from public.point_transactions where event_id=any(ids) order by id for update;
    select string_agg(format('%s (%s) — %s Point transactions',e.name,e.event_date,
        (select count(*) from public.point_transactions where event_id=e.id)), '; ' order by e.recurrence_key,e.id)
      into per_occurrence from public.events e where id=any(ids);
    impact:=format('%s Events, %s signups, %s Time Slots, %s shift signups, %s member check-ins, %s Task links and %s Point transactions (%s). %s.',
      cardinality(ids),(select count(*) from public.event_officers where event_id=any(ids)),
      (select count(*) from public.event_time_slots where event_id=any(ids)),
      (select count(*) from public.event_time_slot_officers where event_id=any(ids)),
      (select count(*) from public.event_members where event_id=any(ids)),
      (select count(*) from public.task_events where event_id=any(ids)),
      (select count(*) from public.point_transactions where event_id=any(ids)),
      (select coalesce(string_agg(format('%s=%s',id,points),',' order by id),'none')
       from public.point_transactions where event_id=any(ids)),per_occurrence);
    if private.current_is_admin() then
      impact:=impact||format(' %s Automatic Warnings invalidated.',(
        select count(distinct l.warning_id) from public.automatic_warning_point_links l
        join public.point_transactions p on p.id=l.point_transaction_id
        where l.released_at is null and p.event_id=any(ids)));
    else
      impact:=impact||' Linked negative Points may affect Automatic Warnings.';
    end if;
  else
    select recurrence_key into boundary from public.tasks where id=p_selected_id
      and recurrence_series_id is not distinct from p_series_id and removed_at is null for update;
    if not found then raise exception 'Task not found'; end if;
    for item in select * from public.tasks where removed_at is null and
      (id=p_selected_id or (recurrence_series_id=p_series_id and recurrence_key<=last_day and
       (p_scope='series' or (p_scope='following' and recurrence_key>=boundary))))
      order by recurrence_key,id for update loop
      if not private.can_manage_branches(array[item.branch_id]) then raise exception 'Task outside branch scope'; end if;
      perform private.assert_event_period_writable(item.due_date);
      ids:=array_append(ids,item.id);
    end loop;
    perform from public.task_officer_assignments where task_id=any(ids) for update;
    perform from public.task_events where task_id=any(ids) for update;
    perform from public.point_transactions where task_id=any(ids) order by id for update;
    select string_agg(format('%s (%s) — %s Point awards',t.title,t.due_date,
        (select count(*) from public.point_transactions where task_id=t.id and award_type='task')), '; ' order by t.recurrence_key,t.id)
      into per_occurrence from public.tasks t where id=any(ids);
    impact:=format('%s Tasks, %s assignments including %s completions, %s Event links and %s automatic Point awards (%s). %s.',
      cardinality(ids),(select count(*) from public.task_officer_assignments where task_id=any(ids)),
      (select count(*) from public.task_officer_assignments where task_id=any(ids) and completed_at is not null),
      (select count(*) from public.task_events where task_id=any(ids)),
      (select count(*) from public.point_transactions where task_id=any(ids) and award_type='task'),
      (select coalesce(string_agg(format('%s=%s',id,points),',' order by id),'none')
       from public.point_transactions where task_id=any(ids)),per_occurrence);
  end if;
  affected_ids:=ids;
  if p_apply then
    if impact is distinct from p_expected then raise exception 'Deletion impact changed; review again'; end if;
    if p_domain='event' then
      insert into private.calendar_deletions(event_id,event_date,branches)
        select e.id,e.event_date,array(select branch_id from public.event_branches where event_id=e.id)
          from public.events e where e.id=any(ids);
      insert into private.deleted_schedule_keys
        select 'event',recurrence_series_id,recurrence_key from public.events where id=any(ids) and recurrence_series_id is not null;
      delete from public.events where id=any(ids);
      select max(recurrence_key) into previous_day from public.events
        where recurrence_series_id=p_series_id and recurrence_key<=last_day;
      update public.event_series set revision=revision+1,
        retired=previous_day is null or p_scope='series',
        ends_on=case when p_scope='following' then coalesce(previous_day,ends_on) else ends_on end,
        recurrence_rule=case when p_scope='following' and previous_day is not null then
          regexp_replace(recurrence_rule,';(COUNT=[0-9]+|UNTIL=[0-9]{8})$',';UNTIL='||to_char(previous_day,'YYYYMMDD'))
          else recurrence_rule end where id=p_series_id;
    else
      insert into private.deleted_schedule_keys
        select 'task',recurrence_series_id,recurrence_key from public.tasks where id=any(ids) and recurrence_series_id is not null;
      delete from public.tasks where id=any(ids);
      select max(recurrence_key) into previous_day from public.tasks
        where recurrence_series_id=p_series_id and recurrence_key<=last_day;
      update public.task_series set revision=revision+1,
        retired=previous_day is null or p_scope='series',
        ends_on=case when p_scope='following' then coalesce(previous_day,ends_on) else ends_on end,
        recurrence_rule=case when p_scope='following' and previous_day is not null then
          regexp_replace(recurrence_rule,';(COUNT=[0-9]+|UNTIL=[0-9]{8})$',';UNTIL='||to_char(previous_day,'YYYYMMDD'))
          else recurrence_rule end where id=p_series_id;
    end if;
    -- Retain inbox history and unread state without leaving dead action links.
    update public.notifications set href=case p_domain when 'task' then '/tasks' else '/events' end,
      reviewed_at=coalesce(reviewed_at,pg_catalog.now())
      where entity_type=p_domain and entity_id=any(ids);
    perform private.write_audit_log(p_domain||'.deleted',p_domain,p_selected_id::text,
      jsonb_build_object('scope',p_scope,'series_id',p_series_id,'affected_occurrence_ids',ids,'permanent',true));
  end if;
  return next;
end;
$$;
create function public.permanent_occurrence_delete(
  p_domain text,p_selected_id bigint,p_scope text,p_series_id bigint,p_revision integer,
  p_expected text,p_token text,p_apply boolean
) returns table(impact text,affected_ids bigint[])
language sql security invoker set search_path='' as $$
  select * from private.permanent_occurrence_delete(p_domain,p_selected_id,p_scope,nullif(p_series_id,0),p_revision,p_expected,p_token,p_apply)
$$;
revoke all on function public.permanent_occurrence_delete(text,bigint,text,bigint,integer,text,text,boolean),
  private.permanent_occurrence_delete(text,bigint,text,bigint,integer,text,text,boolean),
  public.pending_calendar_deletions(),private.pending_calendar_deletions(),
  public.complete_calendar_deletion(bigint,bigint),private.complete_calendar_deletion(bigint,bigint) from public,anon,authenticated;
grant execute on function public.permanent_occurrence_delete(text,bigint,text,bigint,integer,text,text,boolean),
  private.permanent_occurrence_delete(text,bigint,text,bigint,integer,text,text,boolean),
  public.pending_calendar_deletions(),private.pending_calendar_deletions(),
  public.complete_calendar_deletion(bigint,bigint),private.complete_calendar_deletion(bigint,bigint) to authenticated;
revoke all on function public.complete_calendar_deletion(bigint,bigint),
  private.complete_calendar_deletion(bigint,bigint) from authenticated;
grant execute on function public.complete_calendar_deletion(bigint,bigint),
  private.complete_calendar_deletion(bigint,bigint) to service_role;
grant execute on function public.pending_calendar_deletions() to service_role;

-- Keep the old signature through rollout. A stale client cannot supply impact
-- confirmation, so it must refresh before another destructive operation.
revoke execute on function public.delete_event_member(bigint,bigint) from public,anon,authenticated;
create function public.delete_event_member(
  p_event_id bigint,p_member_id bigint,p_expected text,p_token text,p_apply boolean
) returns text language plpgsql security definer set search_path='' as $$
declare impact text;
begin
  perform private.assert_event_attendance_manager(p_event_id);
  select format('1 Member check-in for %s (%s).',full_name,email) into impact
    from public.event_members where id=p_member_id and event_id=p_event_id for update;
  if not found then raise exception 'Member check-in not found'; end if;
  if p_apply then
    if p_token is distinct from 'DELETE' or impact is distinct from p_expected then
      raise exception 'Deletion impact changed; review again';
    end if;
    delete from public.event_members where id=p_member_id and event_id=p_event_id;
    perform private.write_audit_log('event.member_deleted','event',p_event_id::text,
      jsonb_build_object('member_id',p_member_id,'permanent',true));
  end if;
  return impact;
end;
$$;
revoke all on function public.delete_event_member(bigint,bigint,text,text,boolean) from public,anon;
grant execute on function public.delete_event_member(bigint,bigint,text,text,boolean) to authenticated;
