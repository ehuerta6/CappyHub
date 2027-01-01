-- Preserve old rows for historical reads and source corrections. No legacy
-- removal/restore RPC may be invoked from an authenticated session.
revoke execute on function public.remove_point_transaction(bigint), private.remove_point_transaction(bigint),
  public.remove_participation_award(bigint), private.remove_participation_award(bigint),
  public.delete_warning(bigint), private.delete_warning(bigint),
  public.restore_warning(bigint), private.restore_warning(bigint)
  from public,anon,authenticated;

-- Only the award's eligibility key survives. There is no amount, reason,
-- transaction ID or restorable snapshot. Parent deletion retires the key.
create table private.suppressed_awards(
  officer_id bigint not null references public.officers(id) on delete cascade,
  event_id bigint references public.events(id) on delete cascade,
  slot_id bigint references public.event_time_slots(id) on delete cascade,
  task_id bigint references public.tasks(id) on delete cascade,
  check ((event_id is not null) <> (task_id is not null)),
  unique nulls not distinct(officer_id,event_id,slot_id,task_id)
);
revoke all on private.suppressed_awards from public,anon,authenticated;
create function private.check_award_eligibility() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from private.suppressed_awards s
    where s.officer_id=new.officer_id and s.event_id is not distinct from new.event_id
      and s.slot_id is not distinct from new.event_time_slot_id
      and s.task_id is not distinct from new.task_id) then return null; end if;
  return new;
end;
$$;
revoke all on function private.check_award_eligibility() from public,anon,authenticated;
create trigger check_award_eligibility before insert on public.point_transactions
  for each row when (new.award_type in ('task','participation'))
  execute function private.check_award_eligibility();

-- A suppressed insert returns no ID. Do not report a phantom award or audit
-- an unsuccessful insert in the current or compatibility Event processors.
do $$
declare routine regprocedure; definition text; revised text;
begin
  for routine in select oid::regprocedure from pg_proc where pronamespace='private'::regnamespace
    and proname in ('reconcile_event_participation','reconcile_event_participation_for_roster_legacy',
      'award_selected_event_time_slots_legacy') and prosrc ilike '%insert into public.point_transactions%'
  loop
    definition:=pg_get_functiondef(routine);
    revised:=replace(definition,'returning id into award_id;',
      'returning id into award_id; if award_id is null then continue; end if;');
    if definition=revised then raise exception 'Unexpected award processor %',routine; end if;
    execute revised;
  end loop;
end;
$$;

create function private.delete_point_or_warning(
  p_kind text,p_id bigint,p_apply boolean,p_expected text,p_token text
) returns text language plpgsql security definer set search_path='' as $$
declare
  target bigint; actor bigint:=private.current_active_officer_id();
  pt public.point_transactions; w public.officer_warnings;
  linked bigint[]; impact text; approvals integer; source_event bigint; source_task bigint;
begin
  if actor is null or not private.current_is_admin() then raise exception 'Admin required'; end if;
  if p_apply and p_token is distinct from 'DELETE' then raise exception 'Type DELETE to confirm'; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(421,1);
  if p_kind='point' then
    select officer_id,event_id,task_id into target,source_event,source_task
      from public.point_transactions where id=p_id and removed_at is null;
    perform from public.events where id=source_event for update;
    perform from public.tasks where id=source_task for update;
  elsif p_kind='warning' then
    select officer_id into target from public.officer_warnings where id=p_id and deleted_at is null;
  end if;
  if target is null then raise exception 'Record no longer available'; end if;
  perform from public.officers where id=actor and status='active' and application_role='admin' for share;
  if not found then raise exception 'Admin required'; end if;
  if p_kind='point' then
    select * into pt from public.point_transactions where id=p_id and officer_id=target
      and removed_at is null for update;
    if not found then raise exception 'Record no longer available'; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('warning.threshold:'||target::text,91));
    perform private.assert_event_period_writable(private.point_activity_date(pt));
    select array_agg(warning_id order by warning_id) into linked from public.automatic_warning_point_links
      where point_transaction_id=p_id and released_at is null;
    impact:=format('1 %s Point transaction #%s (%s Points) for %s. %s linked Automatic Warnings deleted. Other Points remain eligible.',
      pt.award_type,p_id,pt.points,(select name from public.officers where id=target),coalesce(cardinality(linked),0));
    if pt.award_type in ('task','participation') then
      impact:=impact||' This automatic award will not be issued again.';
    end if;
  else
    select * into w from public.officer_warnings where id=p_id and officer_id=target
      and deleted_at is null for update;
    if not found then raise exception 'Record no longer available'; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('warning.threshold:'||target::text,91));
    perform private.assert_event_period_writable(w.activity_date);
    select array_agg(point_transaction_id order by point_transaction_id) into linked
      from public.automatic_warning_point_links where warning_id=p_id and released_at is null;
    if w.origin='automatic' then
      perform from public.point_transactions p where p.id=any(linked) order by id for update;
      if coalesce(cardinality(linked),0)<>3 or
        (select count(*) from public.point_transactions p where p.id=any(linked)
          and p.officer_id=target and p.removed_at is null and p.award_type='negative'
          and private.warning_period_key(private.point_activity_date(p))=w.period_key)<>3 then
        raise exception 'Warning group changed';
      end if;
    elsif linked is not null then raise exception 'Warning group changed'; end if;
    select count(*) into approvals from public.warning_approvals where warning_id=p_id;
    impact:=format('1 %s Warning #%s for %s, %s approvals and %s negative Points%s.',
      w.origin,p_id,(select name from public.officers where id=target),approvals,coalesce(cardinality(linked),0),
      coalesce(' (#'||array_to_string(linked,', #')||')',''));
  end if;
  if p_apply then
    if p_expected is distinct from impact then raise exception 'Deletion impact changed; review again'; end if;
    if p_kind='point' then
      if pt.award_type in ('participation','task') then
        insert into private.suppressed_awards values(target,pt.event_id,pt.event_time_slot_id,pt.task_id);
      end if;
      delete from public.point_transactions where id=p_id;
    else
      delete from public.officer_warnings where id=p_id;
      if linked is not null then
        delete from public.point_transactions where id=any(linked);
      else
        perform private.create_automatic_warnings_for_officer(target);
      end if;
    end if;
    perform private.write_audit_log(case when p_kind='point' then 'points.transaction_deleted' else 'warning.deleted' end,
      case when p_kind='point' then 'point_transaction' else 'warning' end,p_id::text,
      jsonb_build_object('officer_id',target,'linked_ids',linked,'permanent',true));
  end if;
  return impact;
end;
$$;
create function public.delete_point_or_warning(
  p_kind text,p_id bigint,p_apply boolean,p_expected text,p_token text
) returns text language sql security invoker set search_path='' as $$
  select private.delete_point_or_warning($1,$2,$3,$4,$5)
$$;
revoke all on function private.delete_point_or_warning(text,bigint,boolean,text,text),
  public.delete_point_or_warning(text,bigint,boolean,text,text) from public,anon,authenticated;
grant execute on function private.delete_point_or_warning(text,bigint,boolean,text,text),
  public.delete_point_or_warning(text,bigint,boolean,text,text) to authenticated;

-- Void history survives, but the old mutation bypasses period and group checks.
revoke execute on function public.void_warning(bigint), private.void_warning(bigint)
  from public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.update_point_transaction(p_transaction_id bigint, p_points numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old_row public.point_transactions; new_row public.point_transactions;
begin
  if not private.current_is_admin() then raise exception 'Admin required'; end if;
  if p_points is null or p_points=0 or
    p_points in ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric) then
    raise exception 'Invalid point value'; end if;
  select * into old_row from public.point_transactions where id=p_transaction_id for update;
  if not found then raise exception 'Point transaction not found'; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(421,1);
  perform private.assert_event_period_writable(private.point_activity_date(old_row));
  if old_row.removed_at is not null then raise exception 'Removed transaction cannot be edited'; end if;
  if old_row.points is distinct from p_points then
    update public.point_transactions set points=p_points,
      updated_at=pg_catalog.clock_timestamp(),updated_by=auth.uid()
      where id=p_transaction_id
      returning * into new_row;
    perform private.write_audit_log('points.transaction_updated','point_transaction',
      p_transaction_id::text,pg_catalog.jsonb_build_object(
        'before',pg_catalog.to_jsonb(old_row),'after',pg_catalog.to_jsonb(new_row),
        'edited_by',auth.uid()));
  end if;
end;
$function$;

revoke all on function public.review_page_notifications(text,bigint) from public,anon,authenticated;
create function public.review_page_notifications(p_entity_type text,p_entity_id bigint,p_period_key text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  changed bigint;
  recipient bigint := private.current_active_officer_id();
begin
  if p_entity_type not in ('event','task','point','warning') then
    raise exception 'Invalid notification target';
  end if;
  if p_entity_type='warning' and p_period_key is null then
    raise exception 'Warning period is required';
  end if;
  update public.notifications set reviewed_at=coalesce(reviewed_at,pg_catalog.now()),
    read_at=coalesce(read_at,pg_catalog.now())
  where recipient_officer_id=recipient and entity_type=p_entity_type
    and (reviewed_at is null or read_at is null)
    and priority='important' and case
      when p_entity_type in ('event','task') then entity_id=p_entity_id
      when p_entity_type='point' then p_entity_id=0 or entity_id=p_entity_id
      when p_entity_type='warning' then href='/officers/'||p_entity_id||'?period='||p_period_key
      else false end;
  get diagnostics changed = row_count;
  return changed;
end;
$$;
revoke all on function public.review_page_notifications(text,bigint,text) from public,anon,authenticated;
grant execute on function public.review_page_notifications(text,bigint,text) to authenticated;
