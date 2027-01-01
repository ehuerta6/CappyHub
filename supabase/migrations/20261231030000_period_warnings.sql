-- The date is owned by the activity. Period IDs are only a derived lookup key.
-- Outside configured coverage keep each side distinct, including no coverage.
create function private.warning_period_key(p_date date) returns text
language sql stable security definer set search_path='' as $$
  select coalesce(
    (select id::text from public.academic_periods where p_date between starts_on and ends_on),
    case when exists(select from public.academic_periods where starts_on>p_date) then 'before'
         when exists(select from public.academic_periods) then 'after'
         else 'unconfigured' end)
$$;
create function private.point_activity_date(p public.point_transactions) returns date
language sql stable security definer set search_path='' as $$
  select case
    when p.event_id is not null then (select event_date from public.events where id=p.event_id)
    when p.award_type='task' then (select due_date from public.tasks where id=p.task_id)
    else (p.created_at at time zone 'America/Denver')::date end
$$;
revoke all on function private.warning_period_key(date),
  private.point_activity_date(public.point_transactions) from public,anon,authenticated;

alter table public.officer_warnings add column activity_date date, add column period_key text;
-- Metadata backfill must not notify recipients or erase legacy groups.
alter table public.officer_warnings disable trigger warning_notifications;
update public.officer_warnings w set activity_date=coalesce(
  (select max(private.point_activity_date(p)) from public.automatic_warning_point_links l
   join public.point_transactions p on p.id=l.point_transaction_id where l.warning_id=w.id),
  (w.created_at at time zone 'America/Denver')::date);
update public.officer_warnings set period_key=private.warning_period_key(activity_date);
update public.notifications n set href='/officers/'||w.officer_id||'?period='||
  case when w.period_key ~ '^[0-9]+$' then w.period_key else 'none' end
from public.officer_warnings w
where n.entity_type='warning' and n.entity_id=w.id
  and n.href='/officers/'||w.officer_id;
alter table public.officer_warnings enable trigger warning_notifications;
alter table public.officer_warnings alter column activity_date set not null,
  alter column period_key set not null;
create index officer_warning_active_period_idx on public.officer_warnings(officer_id,period_key)
  where status='approved' and deleted_at is null and voided_at is null;

-- The cap is checked at activation as well as in the manual and voting RPCs.
create function private.set_warning_period() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(421,1);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('warning.threshold:'||new.officer_id::text,91));
  if new.origin='manual' or new.activity_date is null then
    new.activity_date:=(new.created_at at time zone 'America/Denver')::date;
  end if;
  new.period_key:=private.warning_period_key(new.activity_date);
  if new.status='approved' and new.deleted_at is null and new.voided_at is null
    and (tg_op='INSERT' or old.status<>'approved' or old.deleted_at is not null or old.voided_at is not null)
    and (select count(*) from public.officer_warnings where officer_id=new.officer_id
      and period_key=new.period_key and status='approved' and deleted_at is null and voided_at is null)>=3 then
    raise exception 'Officer already has 3 active Warnings';
  end if;
  return new;
end;
$$;
revoke all on function private.set_warning_period() from public,anon,authenticated;
create trigger set_warning_period before insert or update on public.officer_warnings
  for each row execute function private.set_warning_period();

create or replace function private.create_automatic_warnings_for_officer(p_officer_id bigint)
returns integer language plpgsql security definer set search_path='' as $$
declare
  created_count integer:=0;
  created_warning_id bigint;
  candidate record;
  invalid_ids bigint[];
begin
  if current_setting('cappy.seed_loading',true)='on'
    or current_setting('cappy.warning_points_mutation',true)='on' then return 0; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(421,1);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('warning.threshold:'||p_officer_id::text,91));
  perform 1 from public.officers where id=p_officer_id for update;
  if not found then return 0; end if;

  -- Keep intact groups and corrected reasons. Only split groups, inactive
  -- Points or a newly full destination period can displace an Automatic Warning.
  with groups as (
    select w.id,w.origin,w.created_at,
      case when w.origin='manual' then w.activity_date else max(private.point_activity_date(p)) end as activity,
      w.origin='manual' or (count(p.id)=3 and
        count(distinct private.warning_period_key(private.point_activity_date(p)))=1) as valid
    from public.officer_warnings w
    left join public.automatic_warning_point_links l on l.warning_id=w.id and l.released_at is null
    left join public.point_transactions p on p.id=l.point_transaction_id and p.removed_at is null
      and p.award_type='negative' and p.officer_id=w.officer_id
    where w.officer_id=p_officer_id and w.status='approved' and w.deleted_at is null and w.voided_at is null
    group by w.id
  ), ranked as (
    select *, row_number() over(partition by private.warning_period_key(activity)
      order by valid desc,origin='manual' desc,created_at,id) as slot from groups
  )
  select array_agg(id) into invalid_ids from ranked where not valid or slot>3;
  if invalid_ids is not null then
    if current_setting('cappy.warning_backfill',true)='on' then
      raise exception 'Review legacy Warning groups before enabling period attribution';
    end if;
    if exists(select from public.officer_warnings where id=any(invalid_ids) and origin='manual') then
      raise exception 'A period cannot contain more than three active manual Warnings';
    end if;
    delete from public.officer_warnings where id=any(invalid_ids);
    perform private.write_audit_log('warning.groups_invalidated','officer',p_officer_id::text,
      jsonb_build_object('warning_ids',invalid_ids));
  end if;

  with attributed as (
    select w.id,coalesce((select max(private.point_activity_date(p))
       from public.automatic_warning_point_links l join public.point_transactions p on p.id=l.point_transaction_id
       where l.warning_id=w.id and l.released_at is null),w.activity_date) as activity
    from public.officer_warnings w where w.officer_id=p_officer_id
  )
  update public.officer_warnings w set activity_date=a.activity
    from attributed a where w.id=a.id and
      (w.activity_date<>a.activity or w.period_key<>private.warning_period_key(a.activity));

  for candidate in
    with eligible as (
      select p.id,p.created_at,private.point_activity_date(p) as activity
      from public.point_transactions p where p.officer_id=p_officer_id and p.award_type='negative'
        and p.removed_at is null and not exists(select from public.automatic_warning_point_links l
          where l.point_transaction_id=p.id and l.released_at is null)
    ), ordered as (
      select *,private.warning_period_key(activity) as bucket,
        (row_number() over(partition by private.warning_period_key(activity) order by created_at,id)-1)/3 as group_no
      from eligible
    )
    select bucket,group_no,array_agg(id order by created_at,id) as ids,max(activity) as activity
    from ordered group by bucket,group_no having count(*)=3 order by bucket,group_no
  loop
    continue when (select count(*) from public.officer_warnings w where w.officer_id=p_officer_id
      and w.period_key=candidate.bucket and w.status='approved' and w.voided_at is null and w.deleted_at is null)>=3;
    insert into public.officer_warnings(officer_id,reason,status,origin,activity_date)
      values(p_officer_id,'Three active negative Points','approved','automatic',candidate.activity)
      returning id into created_warning_id;
    insert into public.automatic_warning_point_links(warning_id,point_transaction_id)
      select created_warning_id,unnest(candidate.ids);
    perform private.write_audit_log('warning.automatic_created','warning',created_warning_id::text,
      jsonb_build_object('warning_id',created_warning_id,'officer_id',p_officer_id,
        'negative_point_ids',candidate.ids,'origin','automatic'));
    created_count:=created_count+1;
  end loop;
  return created_count;
end;
$$;

drop trigger negative_point_grouping on public.point_transactions;
create or replace function private.negative_point_grouping_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op<>'INSERT' and old.award_type='negative' then
    perform private.create_automatic_warnings_for_officer(old.officer_id);
  end if;
  if tg_op<>'DELETE' and new.award_type='negative'
    and (tg_op='INSERT' or old.award_type<>'negative' or old.officer_id<>new.officer_id) then
    perform private.create_automatic_warnings_for_officer(new.officer_id);
  end if;
  return null;
end;
$$;
create trigger negative_point_grouping after insert or delete or
  update of removed_at,event_id,created_at,officer_id,award_type on public.point_transactions
  for each row execute function private.negative_point_grouping_trigger();

create function private.reclassify_warnings() returns trigger
language plpgsql security definer set search_path='' as $$
declare target bigint;
begin
  if tg_table_name='events' then
    for target in select distinct officer_id from public.point_transactions
      where event_id=new.id and award_type='negative' and removed_at is null order by officer_id
    loop
      perform private.create_automatic_warnings_for_officer(target);
    end loop;
  else
    for target in select officer_id from public.officer_warnings
      union select officer_id from public.point_transactions where award_type='negative' and removed_at is null
      order by 1
    loop
      perform private.create_automatic_warnings_for_officer(target);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function private.reclassify_warnings() from public,anon,authenticated;
create trigger reclassify_event_warnings after update of event_date on public.events
  for each row when (old.event_date is distinct from new.event_date)
  execute function private.reclassify_warnings();
create trigger reclassify_period_warnings after insert or update of starts_on,ends_on or delete on public.academic_periods
  for each statement execute function private.reclassify_warnings();

create or replace view public.point_history with (security_invoker=true) as
  select p.id,p.officer_id,p.event_id,p.points,p.reason,p.award_type,
    p.created_by,p.created_at,p.removed_at,p.removed_by,p.updated_at,p.updated_by,p.task_id,
    o.name as officer_name,e.name as event_name,
    creator.name as created_by_name,remover.name as removed_by_name,
    t.title as task_title,
    pg_catalog.concat_ws(' ',o.name,p.reason,e.name,t.title) as search_text,
    e.event_date as event_date,
    case
      when e.id is not null then e.event_date
      when p.award_type='task' and t.id is not null then t.due_date
      else (p.created_at at time zone 'America/Denver')::date
    end as activity_date,
    p.created_by_officer_id,p.updated_by_officer_id,p.removed_by_officer_id,
    updater.name as updated_by_name,p.participation_superseded_at,
    p.participation_schedule_suspended,
    (p.removed_at is not null and not p.slot_selection_removed and p.award_type='participation'
      and p.participation_superseded_at is null
      and (p.removed_by is not null or p.removed_by_officer_id is not null)) as premature_confirmation_available,
    p.participation_attendance_withdrawn
  from public.point_transactions p
  join public.officers o on o.id=p.officer_id
  left join public.events e on e.id=p.event_id
  left join public.tasks t on t.id=p.task_id
  left join public.officers creator on creator.id=p.created_by_officer_id
    or (p.created_by_officer_id is null and creator.auth_user_id=p.created_by)
  left join public.officers remover on remover.id=p.removed_by_officer_id
    or (p.removed_by_officer_id is null and remover.auth_user_id=p.removed_by)
  left join public.officers updater on updater.id=p.updated_by_officer_id
    or (p.updated_by_officer_id is null and updater.auth_user_id=p.updated_by);

create or replace function private.add_negative_point(
  p_officer_id bigint,p_event_id bigint default null,p_task_id bigint default null,p_reason text default null
) returns bigint language plpgsql security definer set search_path = '' as $$
declare saved_id bigint;
begin
  if not private.current_is_admin() then raise exception 'Admin required'; end if;
  if not exists(select 1 from public.officers where id=p_officer_id and status='active') then
    raise exception 'Target officer is not active';
  end if;
  if p_event_id is not null and p_task_id is not null then
    raise exception 'A negative Point can link to an Event or a Task, not both';
  end if;
  if p_reason is null or p_reason !~ '[^[:space:]]' then raise exception 'Reason required'; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(421,1);
  if p_event_id is not null and not exists(select 1 from public.events where id=p_event_id for share) then
    raise exception 'Event not found';
  end if;
  if p_task_id is not null and not exists(select 1 from public.tasks where id=p_task_id) then
    raise exception 'Task not found';
  end if;
  if p_event_id is not null then
    perform private.assert_event_period_writable((select event_date from public.events where id=p_event_id));
  end if;
  insert into public.point_transactions(officer_id,event_id,task_id,points,reason,award_type,created_by)
    values(p_officer_id,p_event_id,p_task_id,-1,pg_catalog.btrim(p_reason),'negative',auth.uid())
    returning id into saved_id;
  perform private.write_audit_log('points.negative_created','point_transaction',saved_id::text,
    pg_catalog.jsonb_build_object('transaction_id',saved_id,'officer_id',p_officer_id,
      'event_id',p_event_id,'task_id',p_task_id,'points',-1,'reason',pg_catalog.btrim(p_reason)));
  return saved_id;
end;
$$;

create or replace function private.create_warning(p_officer_id bigint,p_reason text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare saved_id bigint; target public.officers;
begin
  if not private.current_is_admin() then raise exception 'Admin required'; end if;
  if p_reason is null or p_reason !~ '[^[:space:]]' then raise exception 'Warning reason is required'; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(421,1);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('warning.threshold:'||p_officer_id::text,91));
  select * into target from public.officers where id=p_officer_id for update;
  if not found then raise exception 'Officer not found'; end if;
  insert into public.officer_warnings(officer_id,reason,status,origin)
    values(p_officer_id,pg_catalog.btrim(p_reason),'approved','manual') returning id into saved_id;
  perform private.write_audit_log('warning.created','warning',saved_id::text,
    pg_catalog.jsonb_build_object('warning_id',saved_id,'officer_id',p_officer_id,
      'officer_name',target.name,'reason',pg_catalog.btrim(p_reason),'status','approved',
      'management','direct_admin','origin','manual'));
  return saved_id;
end;
$$;

-- Keep the legacy approval RPC inside the same serialized Warning-cap path as
-- direct creation and automatic grouping.
create or replace function private.decide_warning(p_warning_id bigint,p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  warning public.officer_warnings;
  approval public.warning_approvals;
  actor_id bigint := private.current_active_officer_id();
  target_officer_id bigint;
  resulting_status text;
begin
  if actor_id is null then raise exception 'Unauthorized'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'Invalid warning decision';
  end if;
  -- Acquire the period lock before any row locks so boundary reclassification
  -- cannot hold the period lock while waiting for this Warning.
  perform pg_catalog.pg_advisory_xact_lock_shared(421,1);
  select officer_id into target_officer_id from public.officer_warnings where id=p_warning_id;
  if not found then raise exception 'Warning not found'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('warning.threshold:'||target_officer_id::text,91));
  perform 1 from public.officers where id=target_officer_id for update;
  select * into warning from public.officer_warnings where id=p_warning_id for update;
  if not found then raise exception 'Warning not found'; end if;
  perform private.assert_event_period_writable(warning.activity_date);
  if warning.voided_at is not null then raise exception 'This warning is voided'; end if;
  if warning.deleted_at is not null then raise exception 'This warning is deleted'; end if;
  if warning.status<>'pending' then raise exception 'This warning is already closed'; end if;
  select * into approval from public.warning_approvals
    where warning_id=p_warning_id and approver_officer_id=actor_id for update;
  if not found then raise exception 'You are not an approver for this warning'; end if;
  if approval.decision<>'pending' then
    raise exception 'This approval has already been decided'; end if;
  update public.warning_approvals set decision=p_decision,decided_at=pg_catalog.now()
    where warning_id=p_warning_id and approver_officer_id=actor_id;
  if exists(select 1 from public.warning_approvals
      where warning_id=p_warning_id and decision='rejected') then
    resulting_status := 'rejected';
  elsif not exists(select 1 from public.warning_approvals
      where warning_id=p_warning_id and decision<>'approved') then
    resulting_status := 'approved';
  else
    resulting_status := 'pending';
  end if;
  update public.officer_warnings set status=resulting_status where id=p_warning_id;
  perform private.write_audit_log(
    case when p_decision='approved' then 'warning.approved_by_approver'
      else 'warning.rejected_by_approver' end,
    'warning',p_warning_id::text,
    pg_catalog.jsonb_build_object('warning_id',p_warning_id,
      'officer_id',warning.officer_id,'approver_id',auth.uid(),
      'approver_officer_id',actor_id,
      'decision',p_decision,'status',resulting_status));
end;
$$;
create or replace function private.update_warning(p_warning_id bigint,p_reason text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  warning public.officer_warnings;
  target_officer_id bigint;
begin
  if not private.current_is_admin() then raise exception 'Admin required'; end if;
  if p_reason is null or p_reason !~ '[^[:space:]]' then
    raise exception 'Warning reason is required';
  end if;
  -- set_warning_period() also takes this lock. Take it before locking the row
  -- so an Academic Period edit can never wait on a row held by a lock waiter.
  perform pg_catalog.pg_advisory_xact_lock_shared(421,1);
  select officer_id into target_officer_id from public.officer_warnings where id=p_warning_id;
  if not found then raise exception 'Warning not found'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('warning.threshold:'||target_officer_id::text,91));
  select * into warning from public.officer_warnings
    where id=p_warning_id and officer_id=target_officer_id for update;
  if not found then raise exception 'Warning not found'; end if;
  perform private.assert_event_period_writable(warning.activity_date);
  if warning.reason is distinct from pg_catalog.btrim(p_reason) then
    update public.officer_warnings set reason=pg_catalog.btrim(p_reason)
      where id=p_warning_id;
    perform private.write_audit_log('warning.updated','warning',p_warning_id::text,
      pg_catalog.jsonb_build_object('warning_id',p_warning_id,
        'officer_id',warning.officer_id,
        'before',pg_catalog.jsonb_build_object('reason',warning.reason),
        'after',pg_catalog.jsonb_build_object('reason',pg_catalog.btrim(p_reason))));
  end if;
  return warning.officer_id;
end;
$$;

create or replace function private.notify_warning_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target_id bigint; warning_id bigint; key text; count_active integer;
  group_ids bigint[]; leader record;
begin
  if pg_catalog.current_setting('cappy.seed_loading',true)='on'
    or current_setting('cappy.warning_backfill',true)='on' then
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  target_id:=case when tg_op='DELETE' then old.officer_id else new.officer_id end;
  warning_id:=case when tg_op='DELETE' then old.id else new.id end;
  key:='warning.changed:'||warning_id||':'||pg_catalog.clock_timestamp()::text;
  -- Period backfills and boundary changes only refresh derived attribution.
  -- They must not look like a Warning was edited to its recipient.
  if tg_op<>'UPDATE' or
      (pg_catalog.to_jsonb(old)-'activity_date'-'period_key') is distinct from
      (pg_catalog.to_jsonb(new)-'activity_date'-'period_key') then
  perform private.create_notification(target_id,
    'warning.changed',
    case when tg_op='DELETE' or new.voided_at is not null or new.deleted_at is not null
      then 'Warning removed' else 'Warning updated' end,
    case when tg_op='DELETE' or new.voided_at is not null or new.deleted_at is not null
      then 'A Warning was removed from your record.' else 'A Warning on your record changed.' end,
    'warning',warning_id,'/officers/'||target_id||'?period='||
      case when (case when tg_op='DELETE' then old.period_key else new.period_key end) ~ '^[0-9]+$'
        then (case when tg_op='DELETE' then old.period_key else new.period_key end) else 'none' end,
    'important',key||':'||target_id);
  end if;
  if (tg_op='INSERT' or tg_op='UPDATE') and new.status='approved'
    and new.voided_at is null and new.deleted_at is null
    and (tg_op='INSERT' or old.status<>'approved' or old.voided_at is not null or old.deleted_at is not null
      or old.period_key<>new.period_key) then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('warning.threshold:'||target_id::text,91));
    select count(*),array_agg(id order by id) into count_active,group_ids
      from public.officer_warnings where officer_id=target_id and period_key=new.period_key
        and status='approved' and voided_at is null and deleted_at is null;
    if count_active=3 then
      for leader in select o.id from public.officers o join public.positions p on p.id=o.position_id
        where o.status='active' and (o.application_role='admin' or p.code in
          ('lead','president','vice_president_operations','vice_president_academics'))
      loop
        perform private.create_notification(leader.id,'warning.threshold','Officer reached 3 active Warnings',
          'Review the Officer record.','warning',warning_id,'/officers/'||target_id||
          case when new.period_key ~ '^[0-9]+$' then '?period='||new.period_key else '?period=none' end,'important',
          'warning.threshold:'||group_ids::text||':'||leader.id);
      end loop;
    end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function private.notify_warning_changes() from public,anon,authenticated;

-- Preserve legacy rows. Stop for owner review if an existing live group
-- would require destruction. Populate missing groups without sending notices.
do $$
declare target bigint;
begin
  perform set_config('cappy.warning_backfill','on',true);
  for target in select officer_id from public.officer_warnings
    union select officer_id from public.point_transactions where award_type='negative' and removed_at is null
    order by 1
  loop
    perform private.create_automatic_warnings_for_officer(target);
  end loop;
  perform set_config('cappy.warning_backfill','off',true);
end;
$$;
