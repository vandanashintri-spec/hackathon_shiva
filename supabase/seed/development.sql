-- Synthetic local-development data only.
-- These records are examples and must not be used as real operational data.

insert into public.police_stations (
  id,
  code,
  name,
  district,
  subdivision,
  address,
  location,
  is_active
) values (
  '10000000-0000-4000-8000-000000000001',
  'STN-SYN-001',
  'Synthetic Shivamogga North Police Station',
  'Synthetic Shivamogga District',
  'Synthetic North Subdivision',
  'Synthetic local-development address',
  extensions.ST_SetSRID(extensions.ST_MakePoint(75.570000, 13.930000), 4326)::geography,
  true
)
on conflict (code) do update
set name = excluded.name,
    district = excluded.district,
    subdivision = excluded.subdivision,
    address = excluded.address,
    location = excluded.location,
    is_active = true,
    updated_at = now();

insert into public.checkposts (
  id,
  police_station_id,
  code,
  name,
  location,
  road_or_route_reference,
  is_active
) values (
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'CP-SYN-101',
  'Synthetic Shivamogga NH Junction',
  extensions.ST_SetSRID(extensions.ST_MakePoint(75.575000, 13.935000), 4326)::geography,
  'Synthetic NH test route',
  true
)
on conflict (code) do update
set police_station_id = excluded.police_station_id,
    name = excluded.name,
    location = excluded.location,
    road_or_route_reference = excluded.road_or_route_reference,
    is_active = true,
    updated_at = now();

-- Synthetic local-development polling stations. Locations are placeholders for UI/demo use,
-- not official polling places. Local Field Officer profiles in this synthetic district are
-- assigned access so the readiness module can be exercised after a local db reset.
insert into public.polling_stations (code, name, address, district, zone, sector, latitude, longitude, location)
values
  ('PS-SYN-001', 'Synthetic Polling Location 001', 'Synthetic demo address 001', 'Synthetic Shivamogga District', 'North', 'Sector A', 13.9360, 75.5750, extensions.ST_SetSRID(extensions.ST_MakePoint(75.5750,13.9360),4326)::geography),
  ('PS-SYN-002', 'Synthetic Polling Location 002', 'Synthetic demo address 002', 'Synthetic Shivamogga District', 'North', 'Sector B', 13.9510, 75.5890, extensions.ST_SetSRID(extensions.ST_MakePoint(75.5890,13.9510),4326)::geography),
  ('PS-SYN-003', 'Synthetic Polling Location 003', 'Synthetic demo address 003', 'Synthetic Shivamogga District', 'Central', 'Sector C', 13.9250, 75.6020, extensions.ST_SetSRID(extensions.ST_MakePoint(75.6020,13.9250),4326)::geography),
  ('PS-SYN-004', 'Synthetic Polling Location 004', 'Synthetic demo address 004', 'Synthetic Shivamogga District', 'Central', 'Sector D', 13.9120, 75.5600, extensions.ST_SetSRID(extensions.ST_MakePoint(75.5600,13.9120),4326)::geography),
  ('PS-SYN-005', 'Synthetic Polling Location 005', 'Synthetic demo address 005', 'Synthetic Shivamogga District', 'East', 'Sector E', 13.9480, 75.6250, extensions.ST_SetSRID(extensions.ST_MakePoint(75.6250,13.9480),4326)::geography),
  ('PS-SYN-006', 'Synthetic Polling Location 006', 'Synthetic demo address 006', 'Synthetic Shivamogga District', 'East', 'Sector F', 13.8900, 75.6340, extensions.ST_SetSRID(extensions.ST_MakePoint(75.6340,13.8900),4326)::geography),
  ('PS-SYN-007', 'Synthetic Polling Location 007', 'Synthetic demo address 007', 'Synthetic Shivamogga District', 'South', 'Sector G', 13.8820, 75.5860, extensions.ST_SetSRID(extensions.ST_MakePoint(75.5860,13.8820),4326)::geography),
  ('PS-SYN-008', 'Synthetic Polling Location 008', 'Synthetic demo address 008', 'Synthetic Shivamogga District', 'South', 'Sector H', 13.9010, 75.5450, extensions.ST_SetSRID(extensions.ST_MakePoint(75.5450,13.9010),4326)::geography),
  ('PS-SYN-009', 'Synthetic Polling Location 009', 'Synthetic demo address 009', 'Synthetic Shivamogga District', 'West', 'Sector I', 13.9700, 75.5510, extensions.ST_SetSRID(extensions.ST_MakePoint(75.5510,13.9700),4326)::geography),
  ('PS-SYN-010', 'Synthetic Polling Location 010', 'Synthetic demo address 010', 'Synthetic Shivamogga District', 'West', 'Sector J', 13.9630, 75.6080, extensions.ST_SetSRID(extensions.ST_MakePoint(75.6080,13.9630),4326)::geography)
on conflict (code) do update set
  name = excluded.name, address = excluded.address, district = excluded.district,
  zone = excluded.zone, sector = excluded.sector, latitude = excluded.latitude,
  longitude = excluded.longitude, location = excluded.location, is_active = true;

insert into public.polling_station_assignments (polling_station_id, profile_id, assigned_by)
select ps.id, fo.profile_id, coalesce(admin.profile_id, fo.profile_id)
from public.polling_stations ps
cross join lateral (
  select p.id as profile_id from public.profiles p
  join public.profile_roles pr on pr.profile_id = p.id
  join public.roles r on r.id = pr.role_id
  where r.code = 'field_officer' and p.is_active
    and p.district = 'Synthetic Shivamogga District'
    and pr.valid_from <= now() and (pr.valid_until is null or pr.valid_until > now())
) fo
left join lateral (
  select p.id as profile_id from public.profiles p
  join public.profile_roles pr on pr.profile_id = p.id
  join public.roles r on r.id = pr.role_id
  where r.code = 'admin' and p.is_active
    and p.district = 'Synthetic Shivamogga District'
    and pr.valid_from <= now() and (pr.valid_until is null or pr.valid_until > now())
  order by p.created_at limit 1
) admin on true
where ps.code like 'PS-SYN-%'
on conflict (polling_station_id, profile_id) do update
set is_active = true, valid_until = null;

-- Town-based demonstration check posts only. Coordinates are approximate town
-- centres, and these are not verified operational police check posts.
insert into public.checkposts
  (police_station_id,code,name,location,road_or_route_reference,is_active)
select '10000000-0000-4000-8000-000000000001'::uuid, v.code, v.name,
       extensions.ST_SetSRID(extensions.ST_MakePoint(v.lng,v.lat),4326)::geography,
       'Demo town-centre location', true
from (values
  ('CP-DEMO-SAGAR','Sagar — Demo Check Post',75.0299,14.1701),
  ('CP-DEMO-BHADRAVATI','Bhadravati — Demo Check Post',75.7080,13.8498),
  ('CP-DEMO-THIRTHAHALLI','Thirthahalli — Demo Check Post',75.2458,13.6908),
  ('CP-DEMO-SHIKARIPURA','Shikaripura — Demo Check Post',75.3510,14.2720),
  ('CP-DEMO-HOSANAGARA','Hosanagara — Demo Check Post',75.0444,13.9125)
) as v(code,name,lng,lat)
on conflict (code) do nothing;

-- Two fictional inspections for local demonstrations. Requires an existing
-- synthetic profile in the synthetic district. No real personal details.
do $$
declare
  officer uuid;
  cp uuid;
  vehicle uuid;
  inspection uuid;
  n integer;
begin
  select id into officer from public.profiles
    where district='Synthetic Shivamogga District' and is_active
    order by created_at limit 1;
  if officer is null then
    raise notice 'Demo inspections skipped: no synthetic profile exists.';
    return;
  end if;
  for n in 1..2 loop
    select id into cp from public.checkposts
      where code=case when n=1 then 'CP-SYN-101' else 'CP-DEMO-SAGAR' end;
    if cp is null then continue; end if;
    insert into public.vehicles(registration_number,vehicle_category,make,model,model_year,color)
      values ('DEMO-VEHICLE-0'||n,'Car','Demo Motors','Sample Model',2024,'White')
      on conflict (registration_number) do nothing;
    select id into vehicle from public.vehicles where registration_number='DEMO-VEHICLE-0'||n;
    insert into public.inspections(reference_number,client_record_id,checkpost_id,vehicle_id,officer_id,
      status,inspection_started_at,observations)
      values ('INS-DEMO-EXAMPLE-0'||n,
       ('30000000-0000-4000-8000-00000000000'||n)::uuid,cp,vehicle,officer,
       case when n=1 then 'completed' else 'under_review' end,now(),
       'Fictional demonstration record.')
      on conflict (reference_number) do nothing;
    select id into inspection from public.inspections where reference_number='INS-DEMO-EXAMPLE-0'||n;
    insert into public.inspection_persons(inspection_id,person_type,display_name,remarks)
      select inspection,'driver','Demo Driver 0'||n,'Fictional sample'
      where not exists(select 1 from public.inspection_persons where inspection_id=inspection);
    insert into public.document_checks(inspection_id,subject_type,document_type,check_status,checked_by,remarks)
      select inspection,'vehicle','Demo registration certificate','present',officer,'Sample only'
      where not exists(select 1 from public.document_checks where inspection_id=inspection);
    insert into public.goods_findings(inspection_id,description,quantity,unit,recorded_by)
      select inspection,'Demo packaged goods',n,'cartons',officer
      where not exists(select 1 from public.goods_findings where inspection_id=inspection);
  end loop;
end $$;

-- Additional fictional records linked only to the demonstration inspections.
insert into public.cash_findings(inspection_id,currency_code,estimated_amount,recorded_by,notes)
select id,'INR',1200,officer_id,'Fictional sample'
from public.inspections i where reference_number='INS-DEMO-EXAMPLE-01'
and not exists(select 1 from public.cash_findings c where c.inspection_id=i.id);
insert into public.incidents(reference_number,inspection_id,checkpost_id,reported_by,incident_type,status,summary,occurred_at)
select 'INC-DEMO-EXAMPLE-01',id,checkpost_id,officer_id,'Demo document review','reported',
       'Fictional example for supervisor review.',now()
from public.inspections where reference_number='INS-DEMO-EXAMPLE-02'
on conflict (reference_number) do nothing;
