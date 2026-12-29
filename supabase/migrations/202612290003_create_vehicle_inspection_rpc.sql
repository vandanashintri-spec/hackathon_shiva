create or replace function public.create_vehicle_inspection(
  p_checkpost_id uuid,
  p_registration_number text,
  p_vehicle_category text,
  p_make text,
  p_model text,
  p_model_year integer,
  p_color text
)
returns table (
  inspection_id uuid,
  vehicle_id uuid,
  reference_number text,
  status text
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_vehicle_id uuid;
  v_inspection_id uuid;
  v_reference_number text;
begin
  if auth.uid() is null or not public.is_active_profile() then
    raise exception 'Sign in with an active CheckPost profile.'
      using errcode = '42501';
  end if;

  if not public.is_field_officer() then
    raise exception 'An active Field Officer role is required to create inspections.'
      using errcode = '42501';
  end if;

  if p_checkpost_id is null or not public.has_checkpost_access(p_checkpost_id) then
    raise exception 'Select an active checkpost assigned to your profile.'
      using errcode = '42501';
  end if;

  if nullif(btrim(p_registration_number), '') is null then
    raise exception 'Vehicle registration number is required.'
      using errcode = '23514';
  end if;

  select v.id
    into v_vehicle_id
  from public.vehicles v
  where v.registration_number = upper(btrim(p_registration_number));

  if v_vehicle_id is null then
    insert into public.vehicles (
      registration_number,
      vehicle_category,
      make,
      model,
      model_year,
      color
    )
    values (
      upper(btrim(p_registration_number)),
      nullif(btrim(p_vehicle_category), ''),
      nullif(btrim(p_make), ''),
      nullif(btrim(p_model), ''),
      p_model_year,
      nullif(btrim(p_color), '')
    )
    returning id into v_vehicle_id;
  end if;

  v_reference_number :=
    'INS-' ||
    to_char(now() at time zone 'UTC', 'YYYYMMDD') ||
    '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.inspections (
    reference_number,
    client_record_id,
    checkpost_id,
    vehicle_id,
    officer_id,
    status,
    inspection_started_at,
    sync_status,
    synced_at
  )
  values (
    v_reference_number,
    gen_random_uuid(),
    p_checkpost_id,
    v_vehicle_id,
    auth.uid(),
    'draft',
    now(),
    'synced',
    now()
  )
  returning id into v_inspection_id;

  return query
    select v_inspection_id, v_vehicle_id, v_reference_number, 'draft'::text;
end;
$$;

revoke all on function public.create_vehicle_inspection(uuid, text, text, text, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.create_vehicle_inspection(uuid, text, text, text, text, integer, text)
  to authenticated;
