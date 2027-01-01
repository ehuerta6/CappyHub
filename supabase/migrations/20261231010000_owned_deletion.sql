-- Keep legacy rows intact. Only a subsequent authorized DELETE follows these edges.
alter table public.event_branches
  drop constraint event_branches_event_id_fkey,
  add constraint event_branches_event_id_fkey foreign key (event_id) references public.events(id) on delete cascade;
alter table public.event_officers
  drop constraint event_officers_event_id_fkey,
  add constraint event_officers_event_id_fkey foreign key (event_id) references public.events(id) on delete cascade;
alter table public.event_time_slots
  drop constraint event_time_slots_event_id_fkey,
  add constraint event_time_slots_event_id_fkey foreign key (event_id) references public.events(id) on delete cascade;
alter table public.presentation_slots
  drop constraint presentation_slots_event_id_fkey,
  add constraint presentation_slots_event_id_fkey foreign key (event_id) references public.events(id) on delete cascade;
alter table public.task_events
  drop constraint task_events_event_id_fkey,
  add constraint task_events_event_id_fkey foreign key (event_id) references public.events(id) on delete cascade;
alter table public.point_transactions
  drop constraint point_transactions_event_id_fkey,
  add constraint point_transactions_event_id_fkey foreign key (event_id) references public.events(id) on delete cascade;
alter table public.task_events
  drop constraint task_events_task_id_fkey,
  add constraint task_events_task_id_fkey foreign key (task_id) references public.tasks(id) on delete cascade;
alter table public.task_officer_assignments
  drop constraint task_officer_assignments_task_id_fkey,
  add constraint task_officer_assignments_task_id_fkey foreign key (task_id) references public.tasks(id) on delete cascade;

-- Check these cross-links at statement end, after sibling cascades have completed.
-- Removing an individual slot or signup must still respect its references.
alter table public.presentation_slots drop constraint presentation_slots_presenter_signup_fkey,
  add constraint presentation_slots_presenter_signup_fkey foreign key(event_id,officer_id)
  references public.event_officers(event_id,officer_id) deferrable initially immediate;
alter table public.point_transactions drop constraint point_transactions_event_slot_fkey,
  add constraint point_transactions_event_slot_fkey foreign key(event_time_slot_id,event_id)
  references public.event_time_slots(id,event_id) deferrable initially immediate;
alter table public.event_time_slot_officers drop constraint event_time_slot_officers_slot_fkey,
  add constraint event_time_slot_officers_slot_fkey foreign key(slot_id,event_id)
  references public.event_time_slots(id,event_id) deferrable initially immediate;

-- Keep request identity for retries without requiring a surviving occurrence.
alter table private.event_time_slot_recurrence_mutations
  drop constraint event_time_slot_recurrence_mutations_selected_id_fkey;

-- Task references on independent adjustments are context only.
create function private.detach_task_points() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from public.point_transactions where task_id=old.id and award_type='task';
  update public.point_transactions set task_id=null where task_id=old.id;
  return old;
end;
$$;
revoke all on function private.detach_task_points() from public, anon, authenticated;
create trigger detach_task_points before delete on public.tasks
for each row execute function private.detach_task_points();

-- Only live links invalidate a group. Historical released links cannot invalidate
-- a different group. Warning deletion itself cascades to links, never to Points.
alter table public.automatic_warning_point_links
  drop constraint automatic_warning_point_links_point_transaction_id_fkey,
  add constraint automatic_warning_point_links_point_transaction_id_fkey
  foreign key(point_transaction_id) references public.point_transactions(id) on delete cascade;
create function private.invalidate_deleted_point_group() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from public.officer_warnings w using public.automatic_warning_point_links l
    where l.point_transaction_id=old.id and l.released_at is null
      and w.id=l.warning_id and w.origin='automatic' and w.officer_id=old.officer_id;
  return old;
end;
$$;
revoke all on function private.invalidate_deleted_point_group() from public, anon, authenticated;
create trigger invalidate_deleted_point_group before delete on public.point_transactions
for each row when (old.award_type='negative') execute function private.invalidate_deleted_point_group();
