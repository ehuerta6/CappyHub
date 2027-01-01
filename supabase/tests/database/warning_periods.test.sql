begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();

insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000041701','period-warning-admin@example.test');
insert into officers(id,name,utep_email,position_id,application_role,auth_user_id) values
 (-41701,'Period Admin','period-warning-admin@example.test',(select id from positions where code='officer'),'admin','00000000-0000-4000-8000-000000041701'),
 (-41702,'Period Target','period-warning-target@example.test',(select id from positions where code='officer'),'officer',null),
 (-41703,'Future Period Target','future-period-target@example.test',(select id from positions where code='officer'),'officer',null);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000041701',true);

insert into officer_warnings(officer_id,reason,status,created_at)
values (-41702,'Denver night','approved','2024-01-12 05:59Z');
select is((select period_key from officer_warnings where officer_id=-41702),'unconfigured',
 'Warning exists with no configured periods');
insert into academic_periods(id,name,starts_on,ends_on) values
 (41701,'Fall','2023-08-16','2024-01-11'),(41702,'Spring','2024-01-12','2024-08-15');
select is((select period_key from officer_warnings where officer_id=-41702),'41701',
 'adding periods attributes earlier Warnings by Denver creation date');

insert into tasks(id,title,description,task_type,branch_id,due_date,points,created_by)
values(-41701,'January Task','Synthetic','Post',(select id from branches where name='intro'),'2024-02-02',2,-41701);
insert into events(id,name,description,location,event_type_id,event_date,starts_at,ends_at,status)
values(-41701,'Winter Event','Details','Campus',(select id from event_types where name='Meeting'),
 '2024-01-12','2024-01-12 16:00Z','2024-01-12 17:00Z','past');
insert into point_transactions(id,officer_id,points,reason,award_type,task_id,event_id,created_at) values
 (-41701,-41702,-1,'Task context','negative',-41701,null,'2024-01-11 23:00Z'),
 (-41702,-41702,-1,'Second negative','negative',null,null,'2024-01-10 20:00Z'),
 (-41703,-41702,-1,'Linked Event','negative',null,-41701,'2024-01-09 20:00Z');
select is((select activity_date from point_history where id=-41701),date '2024-01-11',
 'manual Task-linked negative uses creation date');
select is((select activity_date from point_history where id=-41703),date '2024-01-12',
 'Event-linked negative uses Event date');
select is((select count(*) from officer_warnings where origin='automatic'),0::bigint,
 'two Fall and one Spring negative cannot form an Automatic Warning');

update events set event_date='2024-01-11',starts_at='2024-01-11 16:00Z',ends_at='2024-01-11 17:00Z' where id=-41701;
select is((select period_key from officer_warnings where origin='automatic'),'41701',
 'moving the Event across a boundary completes a Fall group');
select move_academic_period_boundary(41701,41702,'2024-01-11','2024-01-10');
select is((select count(*) from officer_warnings where origin='automatic'),0::bigint,
 'moving a boundary splits an invalidated group');
select is((select count(*) from point_transactions where officer_id=-41702),3::bigint,
 'boundary changes preserve all three Points');
select move_academic_period_boundary(41701,41702,'2024-01-10','2024-01-11');

insert into officer_warnings(officer_id,reason,status,created_at) values
 (-41702,'Spring manual','approved','2024-01-12 08:00Z');
select is((select count(*) from notifications where kind='warning.threshold'),0::bigint,
 'three across periods do not notify leadership');
insert into officer_warnings(officer_id,reason,status,created_at) values
 (-41702,'Fall third','approved','2024-01-09 20:00Z');
select is((select count(*) from notifications where kind='warning.threshold' and recipient_officer_id=-41701),1::bigint,
 'mixed third in one period sends leadership notice exactly once');
select throws_ok($$insert into officer_warnings(officer_id,reason,status,created_at)
 values(-41702,'Fourth Fall','approved','2024-01-09 21:00Z')$$,
 'P0001','Officer already has 3 active Warnings','period cap rejects fourth Warning');
insert into point_transactions(officer_id,points,reason,award_type,created_at)
select -41702,-1,'Extra Fall negative','negative','2024-01-08 19:00Z' from generate_series(1,3);
select is((select count(*) from officer_warnings where period_key='41701'),3::bigint,
 'more negatives cannot generate a fourth Warning');
select is((select count(*) from officer_warnings where period_key='41702'),1::bigint,
 'Spring count stays independent');
insert into officer_warnings(officer_id,reason,status,created_at) values
 (-41703,'Future warning one','approved','2099-01-08 20:00Z'),
 (-41703,'Future warning two','approved','2099-01-09 20:00Z'),
 (-41703,'Future warning three','approved','2099-01-10 20:00Z');
select is((select count(*) from notifications where kind='warning.threshold'
 and recipient_officer_id=-41701 and href='/officers/-41703?period=none'),1::bigint,
 'future Warning threshold link preserves the out-of-range period filter');
select throws_ok($$select update_warning((select id from officer_warnings where reason='Spring manual'),'changed')$$,
 'P0001','Historical period is read-only','historical reason edit rejected');
set local role authenticated;
select throws_ok($$select delete_point_or_warning('point',-41701,false,'','')$$,
 'P0001','Historical period is read-only','historical Point cannot be deleted');
select throws_ok($$select update_point_transaction(-41701,-1)$$,
 'P0001','Historical period is read-only','historical Point cannot be edited');
select throws_ok($$select delete_point_or_warning('warning',(select id from officer_warnings where reason='Spring manual'),false,'','')$$,
 'P0001','Historical period is read-only','historical Warning cannot be deleted');
reset role;
select * from finish();
rollback;
