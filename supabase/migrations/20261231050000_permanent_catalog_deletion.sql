-- Inactive catalog records retain their historical IDs and availability.
-- Retirement of a Branch or a custom Position remains a separate operation.
-- Keep legacy signatures for a later contract release. Stale clients must
-- refresh instead of silently switching a reversible action to a hard delete.
revoke execute on function public.delete_branch(bigint), public.restore_branch(bigint),
  public.delete_position(bigint), public.restore_position(bigint),
  public.delete_event_type(bigint), public.restore_event_type(bigint),
  public.delete_event_location(bigint), public.restore_event_location(bigint),
  public.delete_task_type(bigint), public.restore_task_type(bigint) from public,anon,authenticated;
revoke execute on function private.delete_branch(bigint), private.restore_branch(bigint),
  private.delete_position(bigint), private.restore_position(bigint),
  private.delete_event_type(bigint), private.restore_event_type(bigint),
  private.delete_event_location(bigint), private.restore_event_location(bigint),
  private.delete_task_type(bigint), private.restore_task_type(bigint) from public,anon,authenticated;

alter table public.events drop constraint events_location_id_fkey,
  add constraint events_location_id_fkey foreign key (location_id)
  references public.event_locations(id) on delete restrict;

-- Lock the current Admin and target through the check and (when requested)
-- deletion. The FK restrictions remain authoritative for competing writes.
create function private.preview_catalog_delete(p_catalog text, p_id bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare
  label text;
  machine_code text;
  refs bigint;
begin
  perform 1 from public.officers where auth_user_id = auth.uid()
    and status = 'active' and application_role = 'admin' for share;
  if not found then raise exception 'Admin required'; end if;
  case p_catalog
    when 'branch' then
      select name into label from public.branches where id=p_id and is_active for update;
      refs := (select count(*) from public.officer_branches where branch_id=p_id)
        + (select count(*) from public.event_branches where branch_id=p_id)
        + (select count(*) from public.tasks where branch_id=p_id)
        + (select count(*) from public.event_notification_targets where branch_id=p_id)
        + (select count(*) from public.task_notification_targets where branch_id=p_id);
    when 'position' then
      select name,code into label,machine_code from public.positions where id=p_id and is_active for update;
      if private.required_position(machine_code) then raise exception 'Required positions cannot be deleted'; end if;
      refs := (select count(*) from public.officers where position_id=p_id)
        + (select count(*) from public.event_notification_targets where position_id=p_id)
        + (select count(*) from public.task_notification_targets where position_id=p_id);
    when 'event_type' then
      select name into label from public.event_types where id=p_id and available_for_new_events for update;
      refs := (select count(*) from public.events where event_type_id=p_id);
    when 'task_type' then
      select name into label from public.task_types where id=p_id and available_for_new_tasks for update;
      refs := (select count(*) from public.tasks where task_type=label);
    when 'event_location' then
      select name into label from public.event_locations where id=p_id and is_active for update;
      refs := (select count(*) from public.events where location_id=p_id);
    else raise exception 'Invalid catalog';
  end case;
  if label is null then raise exception 'Catalog value unavailable' using errcode='40001'; end if;
  if refs > 0 then
    raise exception 'Cannot delete this value. Existing references: %',refs using errcode='23503';
  end if;
  return pg_catalog.format('Delete 1 %s (%s) · #%s. Existing references: %s.',
    pg_catalog.replace(p_catalog,'_',' '),label,p_id,refs);
end;
$$;

create function private.delete_catalog_value(p_catalog text, p_id bigint, p_impact text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.preview_catalog_delete(p_catalog,p_id) is distinct from p_impact then
    raise exception 'Catalog value changed' using errcode='40001';
  end if;
  case p_catalog
    when 'branch' then delete from public.branches where id=p_id;
    when 'position' then delete from public.positions where id=p_id;
    when 'event_type' then delete from public.event_types where id=p_id;
    when 'event_location' then delete from public.event_locations where id=p_id;
    when 'task_type' then delete from public.task_types where id=p_id;
  end case;
  if not found then raise exception 'Catalog value unavailable' using errcode='40001'; end if;
  perform private.write_audit_log(p_catalog||'.deleted', p_catalog, p_id::text,
    pg_catalog.jsonb_build_object('permanent',true));
end;
$$;

create function public.preview_catalog_delete(p_catalog text, p_id bigint)
returns text language sql security invoker set search_path = '' as $$
  select private.preview_catalog_delete(p_catalog,p_id)
$$;
create function public.delete_catalog_value(p_catalog text, p_id bigint, p_impact text)
returns void language sql security invoker set search_path = '' as $$
  select private.delete_catalog_value(p_catalog,p_id,p_impact)
$$;
revoke all on function public.preview_catalog_delete(text,bigint),private.preview_catalog_delete(text,bigint),
  public.delete_catalog_value(text,bigint,text),private.delete_catalog_value(text,bigint,text)
  from public,anon,authenticated;
grant execute on function public.preview_catalog_delete(text,bigint),private.preview_catalog_delete(text,bigint),
  public.delete_catalog_value(text,bigint,text),private.delete_catalog_value(text,bigint,text)
  to authenticated;
create or replace function private.create_event_location(p_name text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare saved_id bigint; normalized text; active boolean;
begin
  if not private.current_is_admin() then raise exception 'Admin required'; end if;
  if p_name is null or p_name !~ '[^[:space:]]' then raise exception 'Location is required'; end if;
  p_name:=pg_catalog.btrim(p_name);
  normalized:=pg_catalog.lower(pg_catalog.regexp_replace(p_name,'[[:space:]]+',' ','g'));
  insert into public.event_locations(name) values(p_name)
    on conflict(normalized_name) do nothing returning id into saved_id;
  if saved_id is null then
    select id,is_active into saved_id,active from public.event_locations where normalized_name=normalized for update;
    if not active then raise exception 'Location is unavailable'; end if;
  else
    perform private.write_audit_log('event_location.created','event_location',saved_id::text,
      pg_catalog.jsonb_build_object('name',p_name));
  end if;
  return saved_id;
end;
$$;
create or replace function private.change_cappy_phrase(
  p_group text, p_expected_revision bigint, p_id bigint, p_operation text, p_text text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  old_row public.cappy_phrases;
  new_row public.cappy_phrases;
begin
  perform private.lock_cappy_phrase_group(p_group, p_expected_revision);
  if p_operation is null or p_operation not in ('update','delete') then
    raise exception 'Invalid phrase operation';
  end if;

  if p_operation = 'delete' then
    delete from public.cappy_phrases
    where id = p_id and phrase_group = p_group and is_active
    returning * into old_row;
    if not found then raise exception 'Phrase not found'; end if;

    update private.cappy_phrase_groups set revision = revision + 1 where phrase_group = p_group;
    perform private.write_audit_log('cappy_phrase.deleted',
      'cappy_phrase', p_id::text, pg_catalog.jsonb_build_object('permanent',true,'phrase_group',p_group));
    return;
  end if;

  select * into old_row from public.cappy_phrases
    where id = p_id and phrase_group = p_group and is_active;
  if not found then raise exception 'Phrase not found'; end if;

  update public.cappy_phrases set
    text = private.trim_cappy_phrase(p_text)
  where id = p_id returning * into new_row;
  if new_row is not distinct from old_row then return; end if;

  update private.cappy_phrase_groups set revision = revision + 1 where phrase_group = p_group;
  perform private.write_audit_log('cappy_phrase.updated',
    'cappy_phrase', p_id::text, pg_catalog.jsonb_build_object('before',old_row,'after',new_row));
end;
$$;
