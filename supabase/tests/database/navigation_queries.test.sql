begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();

select ok(not has_function_privilege('anon','public.review_page_notifications(text,bigint)','execute')
  and not has_function_privilege('anon','public.officer_activity_counts(bigint[],date,date,date)','execute'),
  'anonymous users cannot query activity or review notifications');
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000009901','nav@example.test');
insert into officers(id,name,utep_email,position_id,status,auth_user_id)
select -9901,'Test Officer','nav@example.test',id,'active','00000000-0000-4000-8000-000000009901'
from positions where code='officer';
insert into officers(id,name,utep_email,position_id,status)
select -9902,'Second Officer','nav2@example.test',id,'active' from positions where code='officer';
insert into tasks(id,title,description,task_type,branch_id,due_date,points,created_by)
select n,'Test task','Synthetic','Post',b.id,d,1,-9901 from branches b cross join
  (values (-9901,date '2027-01-01'),(-9902,date '2027-01-02'),(-9903,date '2027-01-03')) v(n,d)
where b.name='intro';
insert into task_officer_assignments(task_id,officer_id,assigned_by)
values(-9901,-9901,-9901),(-9902,-9901,-9901),(-9903,-9901,-9901);
update task_officer_assignments set completed_at=now() where task_id=-9901;
insert into events(id,name,description,location,event_type_id,event_date,starts_at,ends_at)
select -9901,'Test Event','Synthetic','Campus',id,'2027-01-02','2027-01-02 09:00-07','2027-01-02 11:00-07'
from event_types where name='Meeting';
insert into event_officers(event_id,officer_id,participation_type) values(-9901,-9901,'volunteer');
insert into notifications(recipient_officer_id,kind,title,entity_type,entity_id,href,dedupe_key)
values(-9901,'point.changed','Synthetic','point',9901,'/points','nav-1'),
      (-9902,'point.changed','Synthetic','point',9901,'/points','nav-2');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009901',true);
select results_eq($$select * from public.officer_activity_counts(array[-9901]::bigint[],'2027-01-02','2027-01-01','2027-01-02')$$,
  $$select -9901::bigint,1::bigint,1::bigint,0::bigint,1::bigint,1::bigint,0::bigint$$,
  'inclusive period, due before today, no multiplication across joins');
select is((select upcoming from public.officer_activity_counts(array[-9901]::bigint[],'2027-01-02')),2::bigint,'all periods include later tasks');
select is(public.review_page_notifications('point',9901,null),1::bigint,'only the caller reviews a matching notification');
select is(public.review_page_notifications('point',9901),0::bigint,'previous app can still review notifications without duplicate writes');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000009902',true);
select is((select count(*) from public.officer_activity_counts(array[-9901]::bigint[],current_date)),0::bigint,'unlinked account sees no activity');
select is(public.review_page_notifications('point',9901,null),0::bigint,'unlinked account cannot review');
reset role;
select ok((select read_at is null and reviewed_at is null from notifications where dedupe_key='nav-2'),'other recipient is unchanged');
select * from finish();
rollback;
