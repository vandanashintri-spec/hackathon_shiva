-- Polling-station readiness inspections are separate from vehicle/checkpost inspections.
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.polling_stations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  address text not null,
  district text not null,
  zone text not null,
  sector text not null,
  location geography(Point, 4326),
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.polling_station_assignments (
  id uuid primary key default gen_random_uuid(),
  polling_station_id uuid not null references public.polling_stations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  assigned_by uuid not null references public.profiles(id),
  assigned_at timestamptz not null default now(),
  valid_until timestamptz,
  is_active boolean not null default true,
  unique (polling_station_id, profile_id)
);

create sequence if not exists public.readiness_reference_seq;
create table if not exists public.readiness_inspections (
  id uuid primary key default gen_random_uuid(),
  reference_number text not null unique default ('RDY-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.readiness_reference_seq')::text, 6, '0')),
  client_record_id uuid not null unique,
  polling_station_id uuid not null references public.polling_stations(id) on delete restrict,
  inspector_id uuid not null references public.profiles(id) on delete restrict,
  inspection_type text not null check (inspection_type in ('security','officer_deployment','equipment_readiness','vulnerability','combined')),
  status text not null default 'draft' check (status in ('draft','submitted','under_review','completed','referred')),
  remarks text not null default '',
  offline_created_at timestamptz,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  server_version integer not null default 1 check (server_version > 0)
);

create table if not exists public.readiness_check_items (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.readiness_inspections(id) on delete cascade,
  item_code text not null,
  item_label text not null,
  result text check (result is null or result in ('pass','fail','na')),
  remarks text not null default '',
  unique (inspection_id, item_code)
);

create table if not exists public.readiness_issues (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.readiness_inspections(id) on delete restrict,
  polling_station_id uuid not null references public.polling_stations(id) on delete restrict,
  description text not null,
  severity text not null check (severity in ('low','medium','high','critical')),
  assigned_to uuid references public.profiles(id) on delete restrict,
  due_date date,
  status text not null default 'open' check (status in ('open','in_progress','resolved','overdue')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.readiness_evidence (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.readiness_inspections(id) on delete restrict,
  evidence_reference text not null unique,
  storage_object_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 10485760),
  sha256_hash text not null check (sha256_hash ~ '^[a-f0-9]{64}$'),
  captured_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.readiness_audit_events (
  id bigint generated always as identity primary key,
  inspection_id uuid not null references public.readiness_inspections(id) on delete restrict,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null check (action in ('draft_created','draft_updated','submitted','reviewed')),
  occurred_at timestamptz not null default now(),
  snapshot jsonb not null,
  previous_hash text,
  event_hash text not null
);

create index if not exists readiness_station_created_idx on public.readiness_inspections(polling_station_id, created_at desc);
create index if not exists readiness_officer_created_idx on public.readiness_inspections(inspector_id, created_at desc);
create index if not exists readiness_issues_due_idx on public.readiness_issues(status, due_date);
create index if not exists polling_stations_location_idx on public.polling_stations using gist(location);

create or replace function public.can_access_polling_station(station_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_profile() and exists (
    select 1 from public.polling_stations s
    where s.id = station_id and s.is_active
      and (public.is_admin()
        or (public.is_supervisor() and s.district = (select p.district from public.profiles p where p.id = auth.uid()))
        or (public.is_field_officer() and exists (
          select 1 from public.polling_station_assignments a
          where a.polling_station_id = s.id and a.profile_id = auth.uid() and a.is_active
            and (a.valid_until is null or a.valid_until > now())
        )))
  );
$$;

alter table public.polling_stations enable row level security;
alter table public.polling_station_assignments enable row level security;
alter table public.readiness_inspections enable row level security;
alter table public.readiness_check_items enable row level security;
alter table public.readiness_issues enable row level security;
alter table public.readiness_evidence enable row level security;
alter table public.readiness_audit_events enable row level security;

create policy polling_stations_read on public.polling_stations for select to authenticated
  using (public.can_access_polling_station(id));
create policy polling_stations_admin_write on public.polling_stations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy polling_station_assignments_read on public.polling_station_assignments for select to authenticated
  using (public.is_admin() or profile_id = auth.uid() or (public.is_supervisor() and public.can_access_polling_station(polling_station_id)));
create policy polling_station_assignments_admin_write on public.polling_station_assignments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy readiness_inspections_read on public.readiness_inspections for select to authenticated
  using (public.can_access_polling_station(polling_station_id));
create policy readiness_inspections_insert on public.readiness_inspections for insert to authenticated
  with check (inspector_id = auth.uid() and status = 'draft' and public.is_field_officer() and public.can_access_polling_station(polling_station_id));
create policy readiness_inspections_update_draft on public.readiness_inspections for update to authenticated
  using (inspector_id = auth.uid() and status = 'draft' and public.can_access_polling_station(polling_station_id))
  with check (inspector_id = auth.uid() and status = 'draft' and public.can_access_polling_station(polling_station_id));
create policy readiness_items_read on public.readiness_check_items for select to authenticated
  using (exists (select 1 from public.readiness_inspections i where i.id = inspection_id and public.can_access_polling_station(i.polling_station_id)));
create policy readiness_items_draft_write on public.readiness_check_items for all to authenticated
  using (exists (select 1 from public.readiness_inspections i where i.id = inspection_id and i.inspector_id = auth.uid() and i.status = 'draft'))
  with check (exists (select 1 from public.readiness_inspections i where i.id = inspection_id and i.inspector_id = auth.uid() and i.status = 'draft'));
create policy readiness_issues_read on public.readiness_issues for select to authenticated
  using (public.can_access_polling_station(polling_station_id));
create policy readiness_issues_insert on public.readiness_issues for insert to authenticated
  with check (created_by = auth.uid() and public.can_access_polling_station(polling_station_id)
    and (assigned_to is null or public.is_admin() or (public.is_supervisor() and exists (
      select 1 from public.polling_station_assignments a
      where a.polling_station_id = readiness_issues.polling_station_id
        and a.profile_id = readiness_issues.assigned_to and a.is_active
        and (a.valid_until is null or a.valid_until > now())
    ))));
create policy readiness_issues_update on public.readiness_issues for update to authenticated
  using (public.can_access_polling_station(polling_station_id) and (public.is_admin() or public.is_supervisor() or assigned_to = auth.uid()))
  with check (public.can_access_polling_station(polling_station_id) and (public.is_admin() or public.is_supervisor() or assigned_to = auth.uid()));
create policy readiness_evidence_read on public.readiness_evidence for select to authenticated
  using (exists (select 1 from public.readiness_inspections i where i.id = inspection_id and public.can_access_polling_station(i.polling_station_id)));
create policy readiness_evidence_insert on public.readiness_evidence for insert to authenticated
  with check (captured_by = auth.uid() and exists (select 1 from public.readiness_inspections i where i.id = inspection_id and i.inspector_id = auth.uid() and i.status = 'draft'));
create policy readiness_audit_read on public.readiness_audit_events for select to authenticated
  using (exists (select 1 from public.readiness_inspections i where i.id = inspection_id and public.can_access_polling_station(i.polling_station_id)));

-- Audit rows and submitted inspections are append-only for authenticated clients.
create or replace function public.prevent_readiness_audit_mutation()
returns trigger language plpgsql as $$ begin raise exception 'Readiness audit events are append-only'; end; $$;
create trigger readiness_audit_append_only before update or delete on public.readiness_audit_events
  for each row execute function public.prevent_readiness_audit_mutation();
create or replace function public.prevent_submitted_readiness_mutation()
returns trigger language plpgsql as $$ begin
  if old.status <> 'draft' then raise exception 'Submitted readiness inspections are immutable'; end if;
  return new;
end; $$;
create trigger readiness_submitted_immutable before update or delete on public.readiness_inspections
  for each row execute function public.prevent_submitted_readiness_mutation();

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('readiness-evidence', 'readiness-evidence', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy readiness_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'readiness-evidence' and exists (
    select 1 from public.readiness_evidence e join public.readiness_inspections i on i.id = e.inspection_id
    where e.storage_object_path = name and public.can_access_polling_station(i.polling_station_id)
  ));
create policy readiness_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'readiness-evidence' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function public.submit_readiness_inspection(p_inspection_id uuid)
returns public.readiness_inspections language plpgsql security definer set search_path = public as $$
declare r public.readiness_inspections; payload jsonb; digest text; prior_hash text;
begin
  select * into r from public.readiness_inspections where id = p_inspection_id for update;
  if not found or r.inspector_id <> auth.uid() or r.status <> 'draft' or not public.can_access_polling_station(r.polling_station_id) then
    raise exception 'Draft is not available for submission';
  end if;
  if not exists (select 1 from public.readiness_check_items where inspection_id = r.id) then raise exception 'At least one checklist item is required'; end if;
  if exists (select 1 from public.readiness_check_items where inspection_id = r.id and result is null) then raise exception 'Every checklist item needs a result before submission'; end if;
  update public.readiness_inspections set status = 'submitted', submitted_at = now(), server_version = server_version + 1 where id = r.id returning * into r;
  select coalesce(event_hash, '') into prior_hash from public.readiness_audit_events where inspection_id = r.id order by id desc limit 1;
  payload := to_jsonb(r) || jsonb_build_object('items', (select coalesce(jsonb_agg(to_jsonb(ci) order by ci.item_code), '[]'::jsonb) from public.readiness_check_items ci where ci.inspection_id = r.id));
  digest := encode(extensions.digest(coalesce(prior_hash, '') || payload::text, 'sha256'), 'hex');
  insert into public.readiness_audit_events(inspection_id, actor_id, action, snapshot, previous_hash, event_hash)
    values(r.id, auth.uid(), 'submitted', payload, nullif(prior_hash, ''), digest);
  return r;
end; $$;

grant select, insert, update, delete on public.polling_stations, public.polling_station_assignments,
  public.readiness_inspections, public.readiness_check_items, public.readiness_issues,
  public.readiness_evidence, public.readiness_audit_events to authenticated;
grant usage, select on sequence public.readiness_audit_events_id_seq to authenticated;
grant usage, select on sequence public.readiness_reference_seq to authenticated;
grant execute on function public.can_access_polling_station(uuid), public.submit_readiness_inspection(uuid) to authenticated;
