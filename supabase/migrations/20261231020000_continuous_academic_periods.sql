-- Statement-level validation permits explicit paired changes without exposing a gap.
-- Refuse legacy gaps rather than silently changing anyone's attribution.
create function private.assert_period_continuity() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select from (
      select starts_on, lag(ends_on) over (order by starts_on) as previous_end
      from public.academic_periods
    ) periods where starts_on > previous_end + 1
  ) then
    raise exception 'Academic periods must be consecutive' using errcode='23514';
  end if;
end;
$$;
revoke all on function private.assert_period_continuity() from public, anon, authenticated;

alter table public.academic_periods
  drop constraint academic_periods_no_overlap,
  add constraint academic_periods_no_overlap exclude using gist
    (daterange(starts_on, ends_on, '[]') with &&) deferrable initially immediate;
select private.assert_period_continuity();

create function private.guard_period_continuity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_when='BEFORE' then
    -- Readers in a fixed snapshot could miss a preceding writer's commit.
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'Period changes require read committed isolation';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(421, 1);
  else
    perform private.assert_period_continuity();
  end if;
  return null;
end;
$$;
revoke all on function private.guard_period_continuity() from public, anon, authenticated;
create trigger lock_period_changes before insert or update or delete on public.academic_periods
  for each statement execute function private.guard_period_continuity();
create trigger check_period_changes after insert or update or delete on public.academic_periods
  for each statement execute function private.guard_period_continuity();

create function private.move_academic_period_boundary(
  p_first_id bigint, p_second_id bigint, p_expected_end date, p_new_end date
) returns void language plpgsql security definer set search_path = '' as $$
declare
  earlier public.academic_periods;
  later public.academic_periods;
  prior public.academic_periods;
begin
  if not private.current_is_admin() then raise exception 'Admin required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(421, 1);
  select * into earlier from public.academic_periods where id=p_first_id for update;
  select * into later from public.academic_periods where id=p_second_id for update;
  if earlier.id is null or later.id is null or earlier.ends_on is distinct from p_expected_end
    or later.starts_on <> earlier.ends_on+1 then
    raise exception 'Period boundary changed';
  end if;
  if p_new_end is null or p_new_end < earlier.starts_on or p_new_end >= later.ends_on then
    raise exception 'Period dates are invalid';
  end if;
  if earlier.ends_on = p_new_end then return; end if;
  update public.academic_periods set
    starts_on=case when id=later.id then p_new_end+1 else starts_on end,
    ends_on=case when id=earlier.id then p_new_end else ends_on end,
    updated_at=pg_catalog.now()
  where id in (earlier.id,later.id);
  foreach prior in array array[earlier,later] loop
    perform private.write_audit_log('academic_period.updated','academic_period',prior.id::text,
      pg_catalog.jsonb_build_object('before',pg_catalog.to_jsonb(prior),
        'after',(select pg_catalog.to_jsonb(p) from public.academic_periods p where id=prior.id)));
  end loop;
end;
$$;
create function public.move_academic_period_boundary(
  p_first_id bigint, p_second_id bigint, p_expected_end date, p_new_end date
) returns void language sql security invoker set search_path = '' as $$
  select private.move_academic_period_boundary($1,$2,$3,$4)
$$;
revoke all on function private.move_academic_period_boundary(bigint,bigint,date,date),
 public.move_academic_period_boundary(bigint,bigint,date,date) from public,anon,authenticated;
grant execute on function private.move_academic_period_boundary(bigint,bigint,date,date),
 public.move_academic_period_boundary(bigint,bigint,date,date) to authenticated;
