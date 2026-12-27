begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();

-- Permit a clock-relative fixture at any CI hour, including across Denver
-- midnight. These two scheduling checks are restored by the test rollback.
alter table events drop constraint events_local_hours_check,
  drop constraint events_same_denver_date_check;
insert into events(id,name,description,location,event_type_id,event_date,starts_at,ends_at)
 select -5021,'Public attendance','Synthetic','Campus',(select id from event_types where name='Meeting'),
   (t at time zone 'America/Denver')::date,t,t+interval '1 hour'
 from (select clock_timestamp()+interval '31 minutes' as t) fixture;
select set_config('event.attendance_test_token',(select checkin_token::text from events where id=-5021),true);
set local role anon;
select throws_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'Early','early@example.test')$$,
 'P0001','Member check-in is closed','public Member check-in rejects submissions more than 30 minutes early');
reset role;
update events set starts_at=t,ends_at=t+interval '1 hour',event_date=(t at time zone 'America/Denver')::date
 from (select clock_timestamp()+interval '30 minutes' as t) fixture where id=-5021;
set local role anon;
select lives_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'  Maria  ','  MARIA@example.test ')$$,
 'a public member can check in from 30 minutes before the Event');
select lives_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'Different name','maria@EXAMPLE.test')$$,
 'case and whitespace variants return generic success');
select throws_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'Invalid','test@')$$,
 '23514',null,'malformed Member emails are rejected');
reset role;
select is((select count(*) from event_members where event_id=-5021),1::bigint,'normalized Member email counts once');
select is((select full_name from event_members where event_id=-5021),'Maria','duplicate keeps the original name');

set local role anon;
select throws_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,repeat('x',121),'long@example.test')$$,
 'P0001','Name must be 120 characters or fewer','RPC rejects oversized names');
select throws_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'Long',repeat('e',250)||'@a.co')$$,
 'P0001','Email must be 254 characters or fewer','RPC rejects oversized emails');
reset role;
select throws_ok($$insert into event_members(event_id,full_name,email) values(-5021,repeat('x',121),'long@example.test')$$,
 '23514',null,'table enforces the name limit on direct writes');
select throws_ok($$insert into event_members(event_id,full_name,email) values(-5021,'Long',repeat('e',250)||'@a.co')$$,
 '23514',null,'table enforces the email limit on direct writes');

update events set starts_at=t,ends_at=t+interval '1 hour',event_date=(t at time zone 'America/Denver')::date
 from (select clock_timestamp()-interval '10 minutes' as t) fixture where id=-5021;
set local role authenticated;
select lives_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,repeat('x',120),repeat('e',249)||'@a.co')$$,
 'authenticated Member can check in during the Event at both length limits');
reset role;

savepoint burst;
insert into event_members(event_id,full_name,email)
  select -5021,'Guest','guest'||n||'@example.test' from generate_series(1,597) n;
set local role anon;
select lives_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'Last','last@example.test')$$,
 'allows 600 check-ins within one minute');
select throws_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'Again','last@example.test')$$,
 'P0001','Member check-in rate limit exceeded','capacity response does not disclose registered emails');
select throws_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'Extra','extra@example.test')$$,
 'P0001','Member check-in rate limit exceeded','bounds new check-ins through the public RPC');
reset role;
select is((select count(*) from event_members where event_id=-5021),600::bigint,'rejected check-in stores nothing');
update event_members set checked_in_at=clock_timestamp()-interval '61 seconds' where email='last@example.test';
set local role anon;
select lives_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'Extra','extra@example.test')$$,
 'capacity returns as earlier check-ins expire');
rollback to burst;

update events set starts_at=t-interval '1 hour',ends_at=t,event_date=((t-interval '1 hour') at time zone 'America/Denver')::date
 from (select clock_timestamp() as t) fixture where id=-5021;
set local role authenticated;
select throws_ok($$select public.submit_event_member_checkin(current_setting('event.attendance_test_token')::uuid,'Late','late@example.test')$$,
 'P0001','Member check-in is closed','authenticated Member check-in closes at Event end');
reset role;
select is((select count(*) from event_members where event_id=-5021),2::bigint,'only valid submissions were stored');
select * from finish();
rollback;
