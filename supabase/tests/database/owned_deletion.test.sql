begin;
alter table public.events alter column checkin_token drop default;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();

insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000040201','negative-admin@example.test'),
 ('00000000-0000-4000-8000-000000040202','negative-target@example.test'),
 ('00000000-0000-4000-8000-000000040203','negative-second@example.test');
insert into officers(id,name,utep_email,position_id,application_role,status,auth_user_id) values
 (-40201,'Negative Admin','negative-admin@example.test',(select id from positions where code='officer'),'admin','active','00000000-0000-4000-8000-000000040201'),
 (-40202,'Negative Target','negative-target@example.test',(select id from positions where code='officer'),'officer','active','00000000-0000-4000-8000-000000040202'),
 (-40203,'Negative Second','negative-second@example.test',(select id from positions where code='officer'),'officer','active','00000000-0000-4000-8000-000000040203'),
 (-40204,'Warning threshold transition','warning-transition@example.test',(select id from positions where code='officer'),'officer','active',null);

insert into events(id,name,description,location,event_type_id,event_date,starts_at,ends_at,status)
values(-40201,'Participation type processing','Synthetic test event','Campus',
 (select id from event_types where name='Meeting'),'2099-01-01',
 ('2099-01-01 10:00'::timestamp at time zone 'America/Denver'),
 ('2099-01-01 12:00'::timestamp at time zone 'America/Denver'),'upcoming');
insert into event_branches(event_id,branch_id)
select -40201,id from branches where name='intro';
insert into tasks(id,title,description,task_type,branch_id,due_date,points,created_by)
values(-40201,'Missed commitment task','Synthetic','Post',(select id from branches where name='intro'),
 current_date+2,2,-40201);

insert into task_events(task_id,event_id) values(-40201,-40201);
insert into point_transactions(id,officer_id,points,reason,award_type,event_id,task_id)
values (-501,-40202,-1,'Event negative','negative',-40201,null),
       (-502,-40202,-1,'Independent','negative',null,null),
       (-503,-40202,-1,'Task context','negative',null,-40201),
       (-504,-40202,2,'Award','task',null,-40201);
select is((select count(*) from officer_warnings where officer_id=-40202),1::bigint,'fixture forms a group');
select ok(not has_table_privilege('authenticated','public.events','DELETE'),'no direct delete');
savepoint before_delete;
delete from events where id=-40201;
select is((select count(*) from officer_warnings where officer_id=-40202),0::bigint,'dependent Warning invalidated');
select is((select count(*) from point_transactions where officer_id=-40202),3::bigint,'only Event Point removed');
select ok(exists(select from tasks where id=-40201) and not exists(select from task_events where task_id=-40201),'only join removed');
rollback to before_delete;
select is((select count(*) from automatic_warning_point_links where point_transaction_id in (-501,-502,-503)),3::bigint,'rollback restores links');
select private.create_notification(-40201,'task.changed','Task updated','Details changed',
 'task',-40201,'/tasks/-40201','important','owned-deletion:task');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000040201',true);
set local role authenticated;
select * from permanent_occurrence_delete('task',-40201,'occurrence',0,0,
 (select impact from permanent_occurrence_delete('task',-40201,'occurrence',0,0,'','',false)),'DELETE',true);
select ok(exists(select from notifications where dedupe_key='owned-deletion:task'
  and reviewed_at is not null and read_at is null and href='/tasks'),
  'retained inbox entry no longer requires review or links to a missing Task');
reset role;
select ok(not exists(select from point_transactions where id=-504) and exists(select from point_transactions where id=-503 and task_id is null),'Task award deleted, contextual Point unlinked');
select ok(exists(select from events where id=-40201),'Event survives');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000040201',true);
set local role authenticated;
select * from permanent_occurrence_delete('event',-40201,'occurrence',0,0,
 (select impact from permanent_occurrence_delete('event',-40201,'occurrence',0,0,'','',false)),'DELETE',true);
select ok(retry_deleted_calendar_event(-40201),'late publication reopens cleanup');
select ok(not has_function_privilege('authenticated','public.complete_calendar_deletion(bigint,bigint)','EXECUTE'),'browser roles cannot claim Google completion');
reset role;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claim.role','service_role',true);
set local role service_role;
select ok(not complete_calendar_deletion(-40201,1),'stale removal cannot clear a later failure');
select ok(auth.uid() is null,'server has no Officer session');
select ok(complete_calendar_deletion(-40201,2),'trusted sync can clear a confirmed removal');
select ok(not complete_calendar_deletion(-40201,2),'a receipt can only be completed once');
select * from finish();
rollback;
