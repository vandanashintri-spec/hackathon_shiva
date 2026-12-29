create table if not exists public.emergency_alerts (
  id uuid primary key default gen_random_uuid(),
  client_request_id uuid not null unique,
  reference_number text not null unique,
  officer_id uuid not null references public.profiles(id) on delete restrict,
  checkpost_id uuid not null references public.checkposts(id) on delete restrict,
  inspection_id uuid references public.inspections(id) on delete restrict,
  assigned_station_id uuid not null references public.police_stations(id) on delete restrict,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  location_source text not null check (location_source in ('device_gps', 'assigned_checkpost')),
  emergency_type text not null default 'officer_safety'
    check (emergency_type = 'officer_safety'),
  alert_message text not null default
    'An officer at the checkpost has requested immediate assistance. Please review the alert and coordinate an appropriate response.',
  status text not null default 'alert_received'
    check (status in ('alert_received', 'acknowledged', 'assistance_dispatched', 'resolved')),
  received_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  dispatched_at timestamptz,
  resolved_at timestamptz,
  responded_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists emergency_alerts_station_status_idx
  on public.emergency_alerts (assigned_station_id, status, created_at desc);
create index if not exists emergency_alerts_officer_time_idx
  on public.emergency_alerts (officer_id, created_at desc);
create index if not exists emergency_alerts_checkpost_time_idx
  on public.emergency_alerts (checkpost_id, created_at desc);

alter table public.emergency_alerts enable row level security;

create policy emergency_alerts_authorized_read on public.emergency_alerts
  for select to authenticated
  using (
    public.is_active_profile()
    and (
      officer_id = auth.uid()
      or public.is_admin()
      or (
        public.is_supervisor()
        and public.has_checkpost_access(checkpost_id)
      )
    )
  );

create policy emergency_alerts_authorized_update on public.emergency_alerts
  for update to authenticated
  using (
    public.is_admin()
    or (public.is_supervisor() and public.has_checkpost_access(checkpost_id))
  )
  with check (
    public.is_admin()
    or (public.is_supervisor() and public.has_checkpost_access(checkpost_id))
  );

revoke all on public.emergency_alerts from anon, authenticated;
grant select, update on public.emergency_alerts to authenticated;

create or replace function public.create_emergency_alert(
  p_client_request_id uuid,
  p_checkpost_id uuid,
  p_inspection_id uuid default null,
  p_latitude double precision default null,
  p_longitude double precision default null
)
returns table (
  id uuid,
  reference_number text,
  status text,
  officer_id uuid,
  checkpost_id uuid,
  inspection_id uuid,
  assigned_station_id uuid,
  latitude double precision,
  longitude double precision,
  location_source text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station_id uuid;
  v_checkpost_latitude double precision;
  v_checkpost_longitude double precision;
  v_latitude double precision;
  v_longitude double precision;
  v_alert_id uuid;
  v_reference text;
begin
  if auth.uid() is null or not public.is_active_profile() then
    raise exception 'Sign in with an active CheckSetu profile.' using errcode = '42501';
  end if;
  if not public.is_field_officer() then
    raise exception 'An active Field Officer role is required to request emergency assistance.' using errcode = '42501';
  end if;
  if p_client_request_id is null or p_checkpost_id is null then
    raise exception 'An alert id and assigned checkpost are required.' using errcode = '23514';
  end if;
  if (p_latitude is null) <> (p_longitude is null)
     or (p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude not between -180 and 180)) then
    raise exception 'Provide a valid latitude and longitude pair.' using errcode = '23514';
  end if;

  select cp.police_station_id,
         extensions.st_y(cp.location::extensions.geometry),
         extensions.st_x(cp.location::extensions.geometry)
    into v_station_id, v_checkpost_latitude, v_checkpost_longitude
  from public.officer_assignments oa
  join public.checkposts cp on cp.id = oa.checkpost_id
  join public.police_stations ps on ps.id = cp.police_station_id
  where oa.profile_id = auth.uid()
    and oa.checkpost_id = p_checkpost_id
    and oa.is_active
    and oa.valid_from <= now()
    and (oa.valid_until is null or oa.valid_until > now())
    and cp.is_active and ps.is_active
  order by oa.valid_from desc
  limit 1;
  if v_station_id is null then
    raise exception 'No active assignment to this checkpost was found.' using errcode = '42501';
  end if;

  if p_inspection_id is not null and not exists (
    select 1 from public.inspections i
    where i.id = p_inspection_id
      and i.officer_id = auth.uid()
      and i.checkpost_id = p_checkpost_id
      and i.status = 'draft'
  ) then
    raise exception 'The active inspection is not available to this officer at this checkpost.' using errcode = '42501';
  end if;

  v_latitude := coalesce(p_latitude, v_checkpost_latitude);
  v_longitude := coalesce(p_longitude, v_checkpost_longitude);
  v_reference := 'SOS-' || to_char(now() at time zone 'UTC', 'YYYYMMDD') || '-'
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.emergency_alerts (
    client_request_id, reference_number, officer_id, checkpost_id,
    inspection_id, assigned_station_id, latitude, longitude, location_source
  ) values (
    p_client_request_id, v_reference, auth.uid(), p_checkpost_id,
    p_inspection_id, v_station_id, v_latitude, v_longitude,
    case when p_latitude is null then 'assigned_checkpost' else 'device_gps' end
  )
  on conflict (client_request_id) do nothing
  returning emergency_alerts.id into v_alert_id;

  if v_alert_id is null then
    select ea.id into v_alert_id
    from public.emergency_alerts ea
    where ea.client_request_id = p_client_request_id
      and ea.officer_id = auth.uid();
    if v_alert_id is null then
      raise exception 'The alert request id is already in use.' using errcode = '23505';
    end if;
  end if;

  return query
    select ea.id, ea.reference_number, ea.status, ea.officer_id,
           ea.checkpost_id, ea.inspection_id, ea.assigned_station_id,
           ea.latitude, ea.longitude, ea.location_source, ea.created_at
    from public.emergency_alerts ea where ea.id = v_alert_id;
end;
$$;

revoke all on function public.create_emergency_alert(uuid, uuid, uuid, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.create_emergency_alert(uuid, uuid, uuid, double precision, double precision)
  to authenticated;

create or replace function public.guard_emergency_alert_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.id <> old.id
     or new.client_request_id <> old.client_request_id
     or new.reference_number <> old.reference_number
     or new.officer_id <> old.officer_id
     or new.checkpost_id <> old.checkpost_id
     or new.inspection_id is distinct from old.inspection_id
     or new.assigned_station_id <> old.assigned_station_id
     or new.latitude <> old.latitude
     or new.longitude <> old.longitude
     or new.location_source <> old.location_source
     or new.emergency_type <> old.emergency_type
     or new.alert_message <> old.alert_message
     or new.created_at <> old.created_at
     or new.received_at <> old.received_at then
    raise exception 'Emergency alert details are immutable.';
  end if;

  if not (public.is_admin() or (public.is_supervisor() and public.has_checkpost_access(old.checkpost_id))) then
    raise exception 'Only an authorized Supervisor or Admin can update an emergency response.';
  end if;

  if old.status = 'alert_received' and new.status = 'acknowledged' then
    new.acknowledged_at := now();
  elsif old.status = 'acknowledged' and new.status = 'assistance_dispatched' then
    new.dispatched_at := now();
  elsif old.status = 'assistance_dispatched' and new.status = 'resolved' then
    new.resolved_at := now();
  else
    raise exception 'Emergency response status transition is not permitted.';
  end if;
  new.responded_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

create trigger emergency_alerts_update_guard
before update on public.emergency_alerts
for each row execute function public.guard_emergency_alert_update();

create trigger audit_emergency_alerts
after insert or update on public.emergency_alerts
for each row execute function public.append_audit_event();
