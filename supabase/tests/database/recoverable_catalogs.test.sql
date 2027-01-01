begin;
alter table public.events alter column checkin_token drop default;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000033701','catalog-admin@example.test'),
 ('00000000-0000-4000-8000-000000033702','catalog-officer@example.test'),
 ('00000000-0000-4000-8000-000000033703','catalog-inactive@example.test'),
 ('00000000-0000-4000-8000-000000033704','catalog-unlinked@example.test');
insert into positions(id,name,is_active) values(-33701,'Historical custom Position',true),(-33702,'Legacy retired Position',false);
insert into branches(id,name,is_active) values(-33701,'Historical catalog Branch',true),(-33702,'Legacy retired Branch',false);
insert into event_types(id,name,available_for_new_events) values(-33701,'Historical catalog Type',true),(-33702,'Legacy unavailable Type',false);
insert into event_locations(id,name) values(-33701,'Historical catalog Location');
insert into officers(id,name,utep_email,position_id,application_role,status,auth_user_id) values
 (-33701,'Catalog Admin','catalog-admin@example.test',(select id from positions where code='officer'),'admin','active','00000000-0000-4000-8000-000000033701'),
 (-33702,'Catalog Officer','catalog-officer@example.test',-33701,'officer','active','00000000-0000-4000-8000-000000033702'),
 (-33703,'Inactive Catalog Admin','catalog-inactive@example.test',(select id from positions where code='officer'),'admin','inactive','00000000-0000-4000-8000-000000033703');
insert into officer_branches(officer_id,branch_id) values(-33702,-33701);
insert into events(id,name,description,event_type_id,location,event_date,starts_at,ends_at)
 values(-33701,'Historical catalog Event','Synthetic history',-33701,'Historical catalog Location','2099-09-20','2099-09-20 09:00-06','2099-09-20 10:00-06');
insert into event_branches(event_id,branch_id) values(-33701,-33701);
insert into tasks(id,title,description,task_type,branch_id,due_date,points,created_by)
 values(-33701,'Historical catalog Task','Synthetic history','Flyer',-33701,'2099-09-20',3,-33701);
create temp table catalog_before as select
 (select to_jsonb(e) from events e where id=-33701) event_row,
 (select to_jsonb(t) from tasks t where id=-33701) task_row,
 (select to_jsonb(o) from officers o where id=-33702) officer_row;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000033701',true);
set local role authenticated;
select throws_ok($$select preview_catalog_delete('position',-33701)$$,'23503',null,'Referenced custom Position is protected');
select throws_ok($$select preview_catalog_delete('branch',-33701)$$,'23503','Cannot delete this value. Existing references: 3','Actual Branch references block deletion');
select throws_ok($$select delete_catalog_value('event_type',-33701,'stale')$$,'23503',null,'Referenced Event Type is protected');
select throws_ok($$select delete_catalog_value('event_location',-33701,'stale')$$,'23503',null,'Referenced location is protected');
select throws_ok($$select preview_catalog_delete('branch',-33702)$$,'40001',null,'Inactive historical rows remain outside the deletion workflow');
reset role;
select is((select count(*) from audit_logs where action in ('position.deleted','branch.deleted','event_type.deleted','event_location.deleted') and actor_officer_id=-33701),0::bigint,'blocked operations create no deletion records');
select is((select to_jsonb(e) from events e where id=-33701),(select event_row from catalog_before),'Delete never mutates historical Event/FK/text');
select is((select to_jsonb(t) from tasks t where id=-33701),(select task_row from catalog_before),'Delete never mutates historical Task');
select is((select to_jsonb(o) from officers o where id=-33702),(select officer_row from catalog_before),'Delete never mutates Officer identity or role');
select is((select branch_id from officer_branches where officer_id=-33702),-33701::bigint,'Officer membership retained');
select is((select branch_id from event_branches where event_id=-33701),-33701::bigint,'Event branch retained');
-- Reproduce legacy unavailable values without invoking retired RPCs.
update event_locations set is_active=false where id=-33701;
update event_types set available_for_new_events=false where id=-33701;
update positions set is_active=false where id=-33701;
update branches set is_active=false where id=-33701;
set local role authenticated;
select throws_ok($$select create_event_location('Historical catalog Location')$$,'P0001','Location is unavailable','create cannot silently restore deleted suggestion');
select throws_ok($$select save_event_with_signup_sheet('New retired type','Synthetic',-33701,'TBA','2099-09-20','2099-09-20 11:00-06','2099-09-20 12:00-06','{}'::bigint[],'',null,null,null)$$,'P0001','Invalid event type','deleted Type cannot be newly related');
select throws_ok($$select save_task('New retired Branch','Synthetic','Flyer',-33701,'2099-09-20',3,false)$$,'P0001','Invalid or retired branch','deleted Branch cannot be newly related');
select throws_ok($$select save_officer('New retired Position',-33701,'active','{}'::bigint[],null,'new-catalog@example.test',null,null)$$,'P0001','Invalid or retired position','deleted Position cannot be newly related');
select lives_ok($$select save_event_with_signup_sheet('Corrected catalog Event','Unrelated correction',-33701,'Historical catalog Location','2099-09-20','2099-09-20 09:00-06','2099-09-20 10:00-06',array[-33701]::bigint[],'',-33701,null,null)$$,'unrelated Event edit retains existing deleted Type/Branch/location');
select lives_ok($$select save_event_with_signup_sheet('Free text location','Synthetic',(select id from event_types where name='Meeting'),'Historical catalog Location','2099-09-20','2099-09-20 13:00-06','2099-09-20 14:00-06','{}'::bigint[],'',null,null,null)$$,'new Event may still use valid free-text location');
select is((select location_id from events where name='Free text location'),null::bigint,'free text never newly attaches deleted suggestion');
select is((select is_active from event_locations where id=-33701),false,'Event location synchronization never restores deleted value');
select throws_ok($$select preview_catalog_delete('position',(select id from positions where code='lead'))$$,'P0001','Required positions cannot be deleted','required Position identity stays protected');
select lives_ok($$select create_event_type('New configurable Type')$$,'new manageable Event Type is available immediately');
create temp table reviewed_type as select id,preview_catalog_delete('event_type',id) impact from event_types where name='New configurable Type';
select lives_ok($$select rename_event_type(id,'Updated configurable Type') from reviewed_type$$,'Admin can rename an unused value');
select throws_ok($$select delete_catalog_value('event_type',id,impact) from reviewed_type$$,'40001',null,'stale preview is refused');
select lives_ok($$select delete_catalog_value('event_type',id,preview_catalog_delete('event_type',id)) from reviewed_type$$,'unreferenced values are removed');
select throws_ok($$select delete_catalog_value('event_type',id,impact) from reviewed_type$$,'40001',null,'retries cannot duplicate side effects');
select is((select count(*) from event_types join reviewed_type using(id)),0::bigint,'row physically gone');
reset role;
select is((select count(*) from audit_logs where action='event_type.deleted' and actor_officer_id=-33701 and details='{"permanent":true}'::jsonb),1::bigint,'one attributed audit without restorable snapshot');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000033702',true);
set local role authenticated;
select throws_ok($$select delete_catalog_value('branch',-33701,'invalid')$$,'P0001','Admin required','ordinary Officer cannot Delete catalogs');
select throws_ok($$select preview_catalog_delete('event_type',-33701)$$,'P0001','Admin required','ordinary Officer cannot preview catalogs');
select throws_ok($$update branches set is_active=false where id=-33701$$,'42501','permission denied for table branches','direct table writes remain denied');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000033703',true);
set local role authenticated;
select throws_ok($$select preview_catalog_delete('branch',-33701)$$,'P0001','Admin required','inactive Admin cannot preview');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000033704',true);
set local role authenticated;
select throws_ok($$select create_event_type('Unlinked Type')$$,'P0001','Admin required','unlinked authenticated account cannot mutate');
reset role;
set local role anon;
select throws_ok($$select preview_catalog_delete('event_location',-33701)$$,'42501','permission denied for function preview_catalog_delete','anonymous preview denied');
reset role;
-- Preserved presentation history does not block Event Type edits.
insert into events(id,name,description,event_type_id,location,event_date,starts_at,ends_at)
 values(-33710,'Session identity control','Synthetic existing behavior',
 (select id from event_types where lower(name)='session'),'TBA','2099-09-20',
 '2099-09-20 15:00-06','2099-09-20 16:00-06');
insert into presentation_slots(event_id,position) values(-33710,1);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000033701',true);
set local role authenticated;
select lives_ok($$select rename_event_type((select id from event_types where lower(name)='session'),'Renamed Session')$$,
 'historical Presenter Slot rows do not block an authorized Event Type rename');
reset role;
insert into branches(id,name) values(-33703,'Unused');
create function pg_temp.reject_catalog_audit() returns trigger language plpgsql as $$begin
 if new.action='branch.deleted' then raise exception 'Synthetic catalog audit failure'; end if;return new;end;$$;
create trigger reject_catalog_audit before insert on audit_logs for each row execute function pg_temp.reject_catalog_audit();
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000033701',true);
set local role authenticated;
select throws_ok($$select delete_catalog_value('branch',-33703,preview_catalog_delete('branch',-33703))$$,'P0001','Synthetic catalog audit failure','Delete and audit roll back atomically');
select is((select is_active from branches where id=-33703),true,'failed Delete preserves active catalog state');
reset role;
select * from finish();
rollback;
