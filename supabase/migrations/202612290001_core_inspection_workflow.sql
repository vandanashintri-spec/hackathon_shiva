create extension if not exists postgis with schema extensions;

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
    check (code in ('field_officer', 'supervisor', 'admin')),
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.roles (code, name, description)
values
  ('field_officer', 'Field Officer', 'Creates and submits field inspection records.'),
  ('supervisor', 'Supervisor', 'Reviews district records and manages incident follow-up.'),
  ('admin', 'Admin', 'Manages users and checkpost configuration.')
on conflict (code) do update
set name = excluded.name,
    description = excluded.description,
    updated_at = now();

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  employee_reference text unique,
  display_name text not null,
  phone_number text,
  police_station_id uuid,
  district text,
  badge_reference text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profile_roles (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete restrict,
  assigned_by uuid not null references public.profiles(id),
  assigned_at timestamptz not null default now(),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  primary key (profile_id, role_id),
  check (valid_until is null or valid_until > valid_from)
);

create table public.police_stations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  district text not null,
  subdivision text,
  address text,
  location geography(Point, 4326),
  contact_reference text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.checkposts (
  id uuid primary key default gen_random_uuid(),
  police_station_id uuid not null references public.police_stations(id) on delete restrict,
  code text not null unique,
  name text not null,
  location geography(Point, 4326) not null,
  boundary geography(Polygon, 4326),
  road_or_route_reference text,
  is_active boolean not null default true,
  operating_from timestamptz,
  operating_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (operating_until is null or operating_until >= operating_from)
);

alter table public.profiles
  add constraint profiles_police_station_fk
  foreign key (police_station_id)
  references public.police_stations(id)
  on delete set null;

create table public.officer_assignments (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  checkpost_id uuid not null references public.checkposts(id) on delete restrict,
  assigned_by uuid not null references public.profiles(id),
  assigned_at timestamptz not null default now(),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  is_active boolean not null default true,
  check (valid_until is null or valid_until > valid_from),
  unique (profile_id, checkpost_id, valid_from)
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  registration_number text not null unique,
  registration_country text,
  vehicle_category text,
  make text,
  model text,
  model_year integer check (model_year is null or model_year between 1900 and 2100),
  color text,
  vin_reference text,
  engine_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.inspections (
  id uuid primary key default gen_random_uuid(),
  reference_number text not null unique,
  client_record_id uuid not null unique,
  checkpost_id uuid not null references public.checkposts(id) on delete restrict,
  vehicle_id uuid not null references public.vehicles(id) on delete restrict,
  officer_id uuid not null references public.profiles(id) on delete restrict,
  reviewer_id uuid references public.profiles(id),
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'under_review', 'completed', 'referred')),
  inspection_started_at timestamptz,
  inspection_completed_at timestamptz,
  checkin_location geography(Point, 4326),
  checkout_location geography(Point, 4326),
  location_accuracy_meters numeric(10,2)
    check (location_accuracy_meters is null or location_accuracy_meters >= 0),
  observations text,
  sync_status text not null default 'local_draft'
    check (sync_status in ('local_draft', 'pending', 'synced', 'conflict', 'failed')),
  offline_created_at timestamptz,
  local_updated_at timestamptz,
  synced_at timestamptz,
  server_version integer not null default 1
    check (server_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.inspection_persons (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections(id) on delete cascade,
  person_type text not null check (person_type in ('driver', 'passenger')),
  display_name text,
  date_of_birth date,
  gender text,
  phone_number text,
  identity_document_type text,
  identity_document_reference text,
  seat_or_position text,
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.document_checks (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections(id) on delete cascade,
  subject_type text not null check (subject_type in ('vehicle', 'driver', 'passenger')),
  subject_id uuid,
  document_type text not null,
  document_reference text,
  issuing_authority text,
  issue_date date,
  expiry_date date,
  check_status text not null
    check (check_status in ('present', 'missing', 'invalid', 'expired', 'unable_to_verify', 'not_applicable')),
  checked_by uuid not null references public.profiles(id),
  checked_at timestamptz not null default now(),
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cash_findings (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections(id) on delete cascade,
  currency_code char(3) not null,
  estimated_amount numeric(16,2)
    check (estimated_amount is null or estimated_amount >= 0),
  cash_source_description text,
  quantity_reference text,
  finding_status text not null default 'reported'
    check (finding_status in ('reported', 'under_review', 'cleared', 'referred')),
  custody_reference text,
  recorded_by uuid not null references public.profiles(id),
  recorded_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.goods_findings (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections(id) on delete cascade,
  category text,
  description text not null,
  quantity numeric(16,3) check (quantity is null or quantity >= 0),
  unit text,
  estimated_value numeric(16,2) check (estimated_value is null or estimated_value >= 0),
  currency_code char(3),
  origin_reference text,
  destination_reference text,
  finding_status text not null default 'reported'
    check (finding_status in ('reported', 'under_review', 'cleared', 'referred')),
  custody_reference text,
  seal_reference text,
  recorded_by uuid not null references public.profiles(id),
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.evidence_metadata (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid references public.inspections(id) on delete restrict,
  incident_id uuid,
  evidence_reference text not null unique,
  storage_bucket text not null default 'checkpost-evidence',
  storage_object_path text not null unique,
  supersedes_evidence_id uuid references public.evidence_metadata(id) on delete restrict,
  mime_type text not null,
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  sha256_hash text not null
    check (sha256_hash ~ '^[a-f0-9]{64}$'),
  capture_time timestamptz,
  coordinates geography(Point, 4326),
  captured_by uuid not null references public.profiles(id),
  chain_status text not null default 'captured'
    check (chain_status in ('captured', 'verified', 'transferred')),
  retention_class text not null default 'review_pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((inspection_id is not null) <> (incident_id is not null)),
  check (supersedes_evidence_id is null or supersedes_evidence_id <> id)
);

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  reference_number text not null unique,
  inspection_id uuid references public.inspections(id) on delete restrict,
  checkpost_id uuid not null references public.checkposts(id) on delete restrict,
  reported_by uuid not null references public.profiles(id),
  assigned_reviewer_id uuid references public.profiles(id),
  incident_type text not null,
  severity text,
  status text not null default 'reported'
    check (status in ('reported', 'under_review', 'action_required', 'escalated', 'closed')),
  summary text not null,
  occurred_at timestamptz not null,
  location geography(Point, 4326),
  location_accuracy_meters numeric(10,2)
    check (location_accuracy_meters is null or location_accuracy_meters >= 0),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.evidence_metadata
  add constraint evidence_metadata_incident_fk
  foreign key (incident_id) references public.incidents(id) on delete restrict;

create table public.follow_up_actions (
  id uuid primary key default gen_random_uuid(),
  action_reference text not null unique,
  incident_id uuid references public.incidents(id) on delete restrict,
  inspection_id uuid references public.inspections(id) on delete restrict,
  sequence_number integer not null check (sequence_number > 0),
  action_type text not null,
  assigned_to uuid references public.profiles(id),
  assigned_by uuid not null references public.profiles(id),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'completed', 'cancelled', 'escalated')),
  priority text,
  action_at timestamptz not null default now(),
  due_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  outcome text,
  outcome_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((incident_id is not null) <> (inspection_id is not null))
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_profile_id uuid references public.profiles(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  checkpost_id uuid references public.checkposts(id),
  inspection_id uuid references public.inspections(id),
  correlation_id uuid,
  old_values_redacted jsonb,
  new_values_redacted jsonb,
  result text not null default 'success'
    check (result in ('success', 'denied', 'failed')),
  occurred_at timestamptz not null default now(),
  recorded_at timestamptz not null default now()
);

create index inspections_checkpost_status_idx
  on public.inspections (checkpost_id, status);
create index inspections_officer_idx
  on public.inspections (officer_id);
create index inspection_persons_inspection_idx
  on public.inspection_persons (inspection_id);
create index document_checks_inspection_idx
  on public.document_checks (inspection_id);
create index cash_findings_inspection_idx
  on public.cash_findings (inspection_id);
create index goods_findings_inspection_idx
  on public.goods_findings (inspection_id);
create index evidence_metadata_inspection_idx
  on public.evidence_metadata (inspection_id);
create index evidence_metadata_incident_idx
  on public.evidence_metadata (incident_id);
create index evidence_metadata_supersedes_idx
  on public.evidence_metadata (supersedes_evidence_id);
create index incidents_checkpost_status_idx
  on public.incidents (checkpost_id, status);
create index follow_up_incident_seq_idx
  on public.follow_up_actions (incident_id, sequence_number);
create index follow_up_inspection_idx
  on public.follow_up_actions (inspection_id);
create index audit_events_entity_idx
  on public.audit_events (entity_type, entity_id);
create index audit_events_actor_time_idx
  on public.audit_events (actor_profile_id, occurred_at desc);
create index checkposts_location_idx
  on public.checkposts using gist (location);
create index police_stations_location_idx
  on public.police_stations using gist (location);
create index inspections_checkin_location_idx
  on public.inspections using gist (checkin_location);
create index evidence_coordinates_idx
  on public.evidence_metadata using gist (coordinates);
create index incidents_location_idx
  on public.incidents using gist (location);

create unique index follow_up_one_sequence_per_incident
  on public.follow_up_actions (incident_id, sequence_number)
  where incident_id is not null;
create unique index active_officer_assignment_idx
  on public.officer_assignments (profile_id, checkpost_id)
  where is_active and valid_until is null;

create or replace function public.is_active_profile()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active
  );
$$;

create or replace function public.has_role(role_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profile_roles pr
    join public.roles r on r.id = pr.role_id
    where pr.profile_id = auth.uid()
      and r.code = role_code
      and r.is_active
      and pr.valid_from <= now()
      and (pr.valid_until is null or pr.valid_until > now())
      and public.is_active_profile()
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role('admin');
$$;

create or replace function public.is_supervisor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role('supervisor');
$$;

create or replace function public.is_field_officer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role('field_officer');
$$;

create or replace function public.has_checkpost_access(checkpost_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_active_profile()
  and (
    public.is_admin()
    or exists (
      select 1
      from public.officer_assignments oa
      join public.checkposts cp on cp.id = oa.checkpost_id
      join public.police_stations ps on ps.id = cp.police_station_id
      where public.is_field_officer()
        and oa.profile_id = auth.uid()
        and oa.checkpost_id = has_checkpost_access.checkpost_id
        and oa.is_active
        and oa.valid_from <= now()
        and (oa.valid_until is null or oa.valid_until > now())
        and cp.is_active
        and ps.is_active
    )
    or (
      public.is_supervisor()
      and exists (
        select 1
        from public.checkposts cp
        join public.police_stations ps on ps.id = cp.police_station_id
        join public.profiles p on p.id = auth.uid()
        where cp.id = has_checkpost_access.checkpost_id
          and p.district is not null
          and ps.district = p.district
      )
    )
  );
$$;

create or replace function public.has_checkpost_access_text(checkpost_id_text text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    case
      when checkpost_id_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      then public.has_checkpost_access(checkpost_id_text::uuid)
      else false
    end;
$$;

alter table public.roles enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_roles enable row level security;
alter table public.police_stations enable row level security;
alter table public.checkposts enable row level security;
alter table public.officer_assignments enable row level security;
alter table public.vehicles enable row level security;
alter table public.inspections enable row level security;
alter table public.inspection_persons enable row level security;
alter table public.document_checks enable row level security;
alter table public.cash_findings enable row level security;
alter table public.goods_findings enable row level security;
alter table public.evidence_metadata enable row level security;
alter table public.incidents enable row level security;
alter table public.follow_up_actions enable row level security;
alter table public.audit_events enable row level security;

create policy roles_authenticated_read on public.roles
  for select to authenticated using (public.is_active_profile());
create policy roles_admin_write on public.roles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy profiles_self_or_authorized_read on public.profiles
  for select to authenticated
  using (
    public.is_active_profile()
    and (
      id = auth.uid()
      or public.is_admin()
      or (
        public.is_supervisor()
        and (
          district = (select district from public.profiles where id = auth.uid())
          or police_station_id in (
            select ps.id
            from public.police_stations ps
            where ps.district = (select district from public.profiles where id = auth.uid())
          )
        )
      )
    )
  );
create policy profiles_admin_update on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());
create policy profiles_admin_insert on public.profiles
  for insert to authenticated
  with check (public.is_admin());

create policy profile_roles_own_or_admin_read on public.profile_roles
  for select to authenticated
  using (public.is_active_profile() and (profile_id = auth.uid() or public.is_admin()));
create policy profile_roles_admin_insert on public.profile_roles
  for insert to authenticated
  with check (public.is_admin() and profile_id <> auth.uid());
create policy profile_roles_admin_update on public.profile_roles
  for update to authenticated
  using (public.is_admin() and profile_id <> auth.uid())
  with check (public.is_admin() and profile_id <> auth.uid());
create policy profile_roles_admin_delete on public.profile_roles
  for delete to authenticated
  using (public.is_admin() and profile_id <> auth.uid());

create policy police_stations_authorized_read on public.police_stations
  for select to authenticated
  using (
    public.is_active_profile()
    and (
      public.is_admin()
      or district = (select district from public.profiles where id = auth.uid())
    )
  );
create policy police_stations_admin_write on public.police_stations
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy checkposts_authorized_read on public.checkposts
  for select to authenticated
  using (public.has_checkpost_access(id));
create policy checkposts_admin_write on public.checkposts
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy officer_assignments_authorized_read on public.officer_assignments
  for select to authenticated
  using (
    public.is_active_profile()
    and (
      public.is_admin()
      or profile_id = auth.uid()
      or (
        public.is_supervisor()
        and public.has_checkpost_access(checkpost_id)
      )
    )
  );
create policy officer_assignments_admin_write on public.officer_assignments
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy vehicles_authorized_read on public.vehicles
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.inspections i
      where i.vehicle_id = vehicles.id
        and public.has_checkpost_access(i.checkpost_id)
    )
  );
create policy vehicles_field_create on public.vehicles
  for insert to authenticated
  with check (public.is_field_officer());

create policy inspections_authorized_read on public.inspections
  for select to authenticated
  using (
    public.is_admin()
    or (officer_id = auth.uid() and public.has_checkpost_access(checkpost_id))
    or (public.is_supervisor() and public.has_checkpost_access(checkpost_id))
  );
create policy inspections_field_create on public.inspections
  for insert to authenticated
  with check (
    public.is_field_officer()
    and officer_id = auth.uid()
    and status = 'draft'
    and public.has_checkpost_access(checkpost_id)
  );
create policy inspections_field_update on public.inspections
  for update to authenticated
  using (
    public.is_field_officer()
    and officer_id = auth.uid()
    and status in ('draft', 'submitted')
  )
  with check (
    public.is_field_officer()
    and officer_id = auth.uid()
    and status in ('draft', 'submitted')
    and public.has_checkpost_access(checkpost_id)
  );
create policy inspections_supervisor_update on public.inspections
  for update to authenticated
  using (
    public.is_supervisor()
    and public.has_checkpost_access(checkpost_id)
  )
  with check (
    public.is_supervisor()
    and public.has_checkpost_access(checkpost_id)
  );
create policy inspections_admin_update on public.inspections
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy inspection_persons_authorized_read on public.inspection_persons
  for select to authenticated
  using (
    exists (
      select 1 from public.inspections i
      where i.id = inspection_persons.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  );
create policy inspection_persons_field_officer_draft_manage on public.inspection_persons
  for all to authenticated
  using (
    public.is_field_officer()
    and exists (
      select 1 from public.inspections i
      where i.id = inspection_persons.inspection_id
        and i.officer_id = auth.uid()
        and i.status = 'draft'
        and public.has_checkpost_access(i.checkpost_id)
    )
  )
  with check (
    public.is_field_officer()
    and exists (
      select 1 from public.inspections i
      where i.id = inspection_persons.inspection_id
        and i.officer_id = auth.uid()
        and i.status = 'draft'
        and public.has_checkpost_access(i.checkpost_id)
    )
  );
create policy inspection_persons_supervisor_admin_manage on public.inspection_persons
  for all to authenticated
  using (
    (public.is_supervisor() or public.is_admin())
    and exists (
      select 1 from public.inspections i
      where i.id = inspection_persons.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  )
  with check (
    (public.is_supervisor() or public.is_admin())
    and exists (
      select 1 from public.inspections i
      where i.id = inspection_persons.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  );

create policy document_checks_authorized_read on public.document_checks
  for select to authenticated
  using (
    exists (
      select 1 from public.inspections i
      where i.id = document_checks.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  );
create policy document_checks_field_officer_draft_manage on public.document_checks
  for all to authenticated
  using (
    public.is_field_officer()
    and exists (
      select 1 from public.inspections i
      where i.id = document_checks.inspection_id
        and i.officer_id = auth.uid()
        and i.status = 'draft'
        and public.has_checkpost_access(i.checkpost_id)
    )
  )
  with check (
    public.is_field_officer()
    and checked_by = auth.uid()
    and exists (
      select 1 from public.inspections i
      where i.id = document_checks.inspection_id
        and i.officer_id = auth.uid()
        and i.status = 'draft'
        and public.has_checkpost_access(i.checkpost_id)
    )
  );

create policy document_checks_supervisor_admin_manage on public.document_checks
  for all to authenticated
  using (
    (public.is_supervisor() or public.is_admin())
    and exists (
      select 1 from public.inspections i
      where i.id = document_checks.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  )
  with check (
    (public.is_supervisor() or public.is_admin())
    and exists (
      select 1 from public.inspections i
      where i.id = document_checks.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  );

create policy cash_findings_authorized_read on public.cash_findings
  for select to authenticated
  using (
    exists (
      select 1 from public.inspections i
      where i.id = cash_findings.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  );
create policy cash_findings_field_officer_draft_manage on public.cash_findings
  for all to authenticated
  using (
    public.is_field_officer()
    and exists (
      select 1 from public.inspections i
      where i.id = cash_findings.inspection_id
        and i.officer_id = auth.uid()
        and i.status = 'draft'
        and public.has_checkpost_access(i.checkpost_id)
    )
  )
  with check (
    public.is_field_officer()
    and recorded_by = auth.uid()
    and exists (
      select 1 from public.inspections i
      where i.id = cash_findings.inspection_id
        and i.officer_id = auth.uid()
        and i.status = 'draft'
        and public.has_checkpost_access(i.checkpost_id)
    )
  );

create policy cash_findings_supervisor_admin_manage on public.cash_findings
  for all to authenticated
  using (
    (public.is_supervisor() or public.is_admin())
    and exists (
      select 1 from public.inspections i
      where i.id = cash_findings.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  )
  with check (
    (public.is_supervisor() or public.is_admin())
    and exists (
      select 1 from public.inspections i
      where i.id = cash_findings.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  );

create policy goods_findings_authorized_read on public.goods_findings
  for select to authenticated
  using (
    exists (
      select 1 from public.inspections i
      where i.id = goods_findings.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  );
create policy goods_findings_field_officer_draft_manage on public.goods_findings
  for all to authenticated
  using (
    public.is_field_officer()
    and exists (
      select 1 from public.inspections i
      where i.id = goods_findings.inspection_id
        and i.officer_id = auth.uid()
        and i.status = 'draft'
        and public.has_checkpost_access(i.checkpost_id)
    )
  )
  with check (
    public.is_field_officer()
    and exists (
      select 1 from public.inspections i
      where i.id = goods_findings.inspection_id
        and i.officer_id = auth.uid()
        and i.status = 'draft'
        and public.has_checkpost_access(i.checkpost_id)
    )
    and recorded_by = auth.uid()
  );
create policy goods_findings_supervisor_admin_manage on public.goods_findings
  for all to authenticated
  using (
    (public.is_supervisor() or public.is_admin())
    and exists (
      select 1 from public.inspections i
      where i.id = goods_findings.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  )
  with check (
    (public.is_supervisor() or public.is_admin())
    and exists (
      select 1 from public.inspections i
      where i.id = goods_findings.inspection_id
        and public.has_checkpost_access(i.checkpost_id)
    )
  );

create policy evidence_authorized_read on public.evidence_metadata
  for select to authenticated
  using (
    public.is_admin()
    or (
      (inspection_id is not null or incident_id is not null)
      and (
        inspection_id is null
        or exists (
          select 1 from public.inspections i
          where i.id = evidence_metadata.inspection_id
            and public.has_checkpost_access(i.checkpost_id)
        )
      )
      and (
        incident_id is null
        or exists (
          select 1 from public.incidents incident
          where incident.id = evidence_metadata.incident_id
            and public.has_checkpost_access(incident.checkpost_id)
        )
      )
    )
  );
create policy evidence_insert on public.evidence_metadata
  for insert to authenticated
  with check (
    captured_by = auth.uid()
    and (inspection_id is not null or incident_id is not null)
    and (
      inspection_id is null
      or exists (
          select 1 from public.inspections i
          where i.id = evidence_metadata.inspection_id
            and public.has_checkpost_access(i.checkpost_id)
      )
    )
    and (
      incident_id is null
      or exists (
          select 1 from public.incidents incident
          where incident.id = evidence_metadata.incident_id
            and public.has_checkpost_access(incident.checkpost_id)
      )
    )
    and (
      supersedes_evidence_id is null
      or exists (
        select 1
        from public.evidence_metadata original
        where original.id = evidence_metadata.supersedes_evidence_id
            and (
              (
                evidence_metadata.inspection_id is not null
                and original.inspection_id = evidence_metadata.inspection_id
              )
              or (
                evidence_metadata.incident_id is not null
                and original.incident_id = evidence_metadata.incident_id
              )
            )
            and (
              (
                original.inspection_id is not null
                and exists (
                  select 1 from public.inspections i
                  where i.id = original.inspection_id
                    and public.has_checkpost_access(i.checkpost_id)
                )
              )
              or (
                original.incident_id is not null
                and exists (
                  select 1 from public.incidents incident
                  where incident.id = original.incident_id
                    and public.has_checkpost_access(incident.checkpost_id)
                )
              )
            )
      )
    )
  );

create policy incidents_authorized_read on public.incidents
  for select to authenticated
  using (public.has_checkpost_access(checkpost_id));
create policy incidents_authorized_insert on public.incidents
  for insert to authenticated
  with check (
    reported_by = auth.uid()
    and public.has_checkpost_access(checkpost_id)
  );
create policy incidents_authorized_update on public.incidents
  for update to authenticated
  using (
    public.is_admin()
    or (
      public.is_supervisor()
      and public.has_checkpost_access(checkpost_id)
    )
  )
  with check (
    public.is_admin()
    or (
      public.is_supervisor()
      and public.has_checkpost_access(checkpost_id)
    )
  );

create policy follow_up_authorized_read on public.follow_up_actions
  for select to authenticated
  using (
    public.is_admin()
    or (
      (incident_id is not null or inspection_id is not null)
      and (
        incident_id is null
        or exists (
          select 1 from public.incidents incident
          where incident.id = follow_up_actions.incident_id
            and public.has_checkpost_access(incident.checkpost_id)
        )
      )
      and (
        inspection_id is null
        or exists (
          select 1 from public.inspections i
          where i.id = follow_up_actions.inspection_id
            and public.has_checkpost_access(i.checkpost_id)
        )
      )
    )
  );
create policy follow_up_supervisor_insert on public.follow_up_actions
  for insert to authenticated
  with check (
    public.is_supervisor()
    and assigned_by = auth.uid()
    and (
      incident_id is null
      or exists (
        select 1 from public.incidents incident
        where incident.id = follow_up_actions.incident_id
          and public.has_checkpost_access(incident.checkpost_id)
      )
    )
    and (
      inspection_id is null
      or exists (
        select 1 from public.inspections i
        where i.id = follow_up_actions.inspection_id
          and public.has_checkpost_access(i.checkpost_id)
      )
    )
  );
create policy follow_up_supervisor_update on public.follow_up_actions
  for update to authenticated
  using (
    public.is_supervisor()
    and (
      incident_id is null
      or exists (
        select 1 from public.incidents incident
        where incident.id = follow_up_actions.incident_id
          and public.has_checkpost_access(incident.checkpost_id)
      )
    )
    and (
      inspection_id is null
      or exists (
        select 1 from public.inspections i
        where i.id = follow_up_actions.inspection_id
          and public.has_checkpost_access(i.checkpost_id)
      )
    )
  )
  with check (
    public.is_supervisor()
    and (
      incident_id is null
      or exists (
        select 1 from public.incidents incident
        where incident.id = follow_up_actions.incident_id
          and public.has_checkpost_access(incident.checkpost_id)
      )
    )
    and (
      inspection_id is null
      or exists (
        select 1 from public.inspections i
        where i.id = follow_up_actions.inspection_id
          and public.has_checkpost_access(i.checkpost_id)
      )
    )
  );
create policy follow_up_supervisor_delete on public.follow_up_actions
  for delete to authenticated
  using (
    public.is_supervisor()
    and (
      incident_id is null
      or exists (
        select 1 from public.incidents incident
        where incident.id = follow_up_actions.incident_id
          and public.has_checkpost_access(incident.checkpost_id)
      )
    )
    and (
      inspection_id is null
      or exists (
        select 1 from public.inspections i
        where i.id = follow_up_actions.inspection_id
          and public.has_checkpost_access(i.checkpost_id)
      )
    )
  );
create policy follow_up_admin_manage on public.follow_up_actions
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create or replace function public.prevent_follow_up_assigned_by_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.assigned_by is distinct from old.assigned_by then
    raise exception 'The follow-up action assigner cannot be changed.';
  end if;
  return new;
end;
$$;

drop trigger if exists follow_up_assigned_by_immutable on public.follow_up_actions;
create trigger follow_up_assigned_by_immutable
before update on public.follow_up_actions
for each row execute function public.prevent_follow_up_assigned_by_change();

create policy audit_authorized_read on public.audit_events
  for select to authenticated
  using (
    public.is_active_profile()
    and (
      public.is_admin()
      or actor_profile_id = auth.uid()
      or (
        public.is_supervisor()
        and checkpost_id is not null
        and public.has_checkpost_access(checkpost_id)
      )
      or (
        public.is_field_officer()
        and actor_profile_id = auth.uid()
      )
    )
  );
-- Audit events are append-only: no client insert, update, or delete policy.

create or replace function public.prevent_profile_role_self_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.profile_id = auth.uid() then
      raise exception 'Users cannot change their own role.';
    end if;
    return old;
  end if;

  if new.profile_id = auth.uid() then
    raise exception 'Users cannot change their own role.';
  end if;

  if new.assigned_by <> auth.uid() then
    raise exception 'assigned_by must identify the acting authenticated profile.';
  end if;

  return new;
end;
$$;

drop trigger if exists profile_roles_no_self_change on public.profile_roles;
create trigger profile_roles_no_self_change
before insert or update or delete on public.profile_roles
for each row execute function public.prevent_profile_role_self_change();

create or replace function public.prevent_inspection_immutable_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'New inspections must start in draft status.';
    end if;
    return new;
  end if;

  if public.is_admin() then
    return new;
  end if;

  if new.reference_number <> old.reference_number
     or new.client_record_id <> old.client_record_id
     or new.checkpost_id <> old.checkpost_id
     or new.vehicle_id <> old.vehicle_id
     or new.officer_id <> old.officer_id
  then
    raise exception 'Core inspection identity fields cannot be changed.';
  end if;

  if public.is_field_officer()
     and new.officer_id = auth.uid()
  then
    if old.status = 'draft' and new.status in ('draft', 'submitted') then
      if new.status = 'submitted' and new.inspection_completed_at is null then
        new.inspection_completed_at := now();
        new.synced_at := coalesce(new.synced_at, now());
      end if;
      return new;
    end if;
    if old.status = 'submitted' and new.status = 'submitted' then
      return new;
    end if;
  end if;

  if public.is_supervisor()
     and public.has_checkpost_access(old.checkpost_id)
  then
    if new.status in ('under_review', 'completed', 'referred') then
      new.reviewer_id := coalesce(new.reviewer_id, auth.uid());
      return new;
    end if;
  end if;

  raise exception 'Inspection status transition is not permitted.';
end;
$$;

drop trigger if exists inspections_lifecycle_guard on public.inspections;
create trigger inspections_lifecycle_guard
before insert or update on public.inspections
for each row execute function public.prevent_inspection_immutable_change();

create or replace function public.append_audit_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_checkpost uuid;
  v_inspection uuid;
  v_incident uuid;
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;

  v_checkpost := nullif(v_row->>'checkpost_id', '')::uuid;
  v_inspection := nullif(v_row->>'inspection_id', '')::uuid;
  v_incident := nullif(v_row->>'incident_id', '')::uuid;

  if v_checkpost is null and v_inspection is not null then
    select i.checkpost_id into v_checkpost
    from public.inspections i
    where i.id = v_inspection;
  end if;

  if v_checkpost is null and v_incident is not null then
    select incident.checkpost_id into v_checkpost
    from public.incidents incident
    where incident.id = v_incident;
  end if;

  if tg_table_name = 'inspections' then
    v_old := case when tg_op = 'DELETE' or tg_op = 'UPDATE'
      then jsonb_build_object('status', to_jsonb(old)->>'status',
                              'reference_number', to_jsonb(old)->>'reference_number')
      else null end;
    v_new := case when tg_op = 'INSERT' or tg_op = 'UPDATE'
      then jsonb_build_object('status', to_jsonb(new)->>'status',
                              'reference_number', to_jsonb(new)->>'reference_number')
      else null end;
  elsif tg_table_name = 'profile_roles' then
    v_old := case when tg_op = 'DELETE' or tg_op = 'UPDATE'
      then jsonb_build_object('profile_id', to_jsonb(old)->>'profile_id',
                              'role_id', to_jsonb(old)->>'role_id')
      else null end;
    v_new := case when tg_op = 'INSERT' or tg_op = 'UPDATE'
      then jsonb_build_object('profile_id', to_jsonb(new)->>'profile_id',
                              'role_id', to_jsonb(new)->>'role_id')
      else null end;
  elsif tg_table_name in ('incidents', 'follow_up_actions', 'evidence_metadata') then
    v_old := null;
    v_new := null;
  else
    v_old := null;
    v_new := null;
  end if;

  insert into public.audit_events (
    actor_profile_id,
    action,
    entity_type,
    entity_id,
    checkpost_id,
    inspection_id,
    old_values_redacted,
    new_values_redacted,
    result,
    occurred_at,
    recorded_at
  )
  values (
    auth.uid(),
    tg_op,
    tg_table_name,
    nullif(v_row->>'id', '')::uuid,
    v_checkpost,
    v_inspection,
    v_old,
    v_new,
    'success',
    now(),
    now()
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists audit_profile_roles on public.profile_roles;
create trigger audit_profile_roles
after insert or update or delete on public.profile_roles
for each row execute function public.append_audit_event();

drop trigger if exists audit_inspections on public.inspections;
create trigger audit_inspections
after insert or update or delete on public.inspections
for each row execute function public.append_audit_event();

drop trigger if exists audit_evidence on public.evidence_metadata;
create trigger audit_evidence
after insert or update or delete on public.evidence_metadata
for each row execute function public.append_audit_event();

drop trigger if exists audit_incidents on public.incidents;
create trigger audit_incidents
after insert or update or delete on public.incidents
for each row execute function public.append_audit_event();

drop trigger if exists audit_follow_up on public.follow_up_actions;
create trigger audit_follow_up
after insert or update or delete on public.follow_up_actions
for each row execute function public.append_audit_event();

insert into storage.buckets (id, name, public)
values ('checkpost-evidence', 'checkpost-evidence', false)
on conflict (id) do update set public = false;

create policy evidence_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'checkpost-evidence'
    and split_part(name, '/', 1) = 'checkposts'
    and public.has_checkpost_access_text(split_part(name, '/', 2))
  );

create policy evidence_storage_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'checkpost-evidence'
    and (
      public.is_admin()
      or (
        split_part(name, '/', 1) = 'checkposts'
        and public.has_checkpost_access_text(split_part(name, '/', 2))
      )
    )
  );

