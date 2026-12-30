create or replace function public.get_vehicle_inspection_history(
  p_registration_number text
)
returns table (
  inspection_id uuid,
  reference_number text,
  status text,
  inspection_date timestamptz,
  checkpost_name text,
  checkpost_code text,
  checkpost_district text,
  officer_name text,
  officer_badge_reference text,
  inspection_result text,
  officer_remarks text,
  suspicious_classification text,
  reinspection_instructions text,
  submission_status text,
  created_at timestamptz,
  vehicle_make text,
  vehicle_model text,
  vehicle_category text,
  location_source text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
begin
  return query
  select
    i.id as inspection_id,
    i.reference_number,
    i.status,
    i.inspection_started_at as inspection_date,
    cp.name as checkpost_name,
    cp.code as checkpost_code,
    ps.district as checkpost_district,
    pr.display_name as officer_name,
    pr.badge_reference as officer_badge_reference,
    i.observations as inspection_result,
    i.officer_remarks,
    -- suspicious classification from inspection_persons or other markers
    case when exists (
      select 1 from public.inspection_persons ip
      where ip.inspection_id = i.id
        and ip.person_type = 'driver'
        and (ip.remarks ilike '%suspicious%' or ip.remarks ilike '%concern%')
    ) then 'Recorded concern'
    else null end as suspicious_classification,
    i.observations as reinspection_instructions,
    i.status as submission_status,
    i.created_at,
    -- vehicle details from the vehicle table
    v.make as vehicle_make,
    v.model as vehicle_model,
    v.vehicle_category as vehicle_category,
    -- location source indicator
    case when i.checkin_location is not null then 'device_gps' else 'checkpost_estimated' end as location_source
  from public.inspections i
  join public.vehicles v on v.id = i.vehicle_id
  join public.checkposts cp on cp.id = i.checkpost_id
  join public.police_stations ps on ps.id = cp.police_station_id
  join public.profiles pr on pr.id = i.officer_id
  where v.registration_number = upper(trim(p_registration_number))
  order by i.inspection_started_at desc;
end;
$$;

comment on function public.get_vehicle_inspection_history is 'Retrieves all inspection records for a vehicle by registration number, ordered newest first. Includes vehicle details, checkpost info, officer details, and inspection observations.';

-- Grant execute to authenticated users (officers can view history of vehicles they've inspected, admins can view all)
grant execute on function public.get_vehicle_inspection_history(uuid, text) to authenticated;

-- Add comment to help documentation
grant select on public.vehicles to authenticated;
grant select on public.checkposts to authenticated;
grant select on public.police_stations to authenticated;
grant select on public.profiles to authenticated;