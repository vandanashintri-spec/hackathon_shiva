-- ============================================================================
-- Migration: 202702010001_statements_and_reports
-- Description: Create statements, reports, and audit_log tables for Evidence Dashboard
-- ============================================================================

-- Create cases table (referenced by statements and reports)
create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  case_number text not null unique,
  title text not null,
  checkpost_id uuid not null references public.checkposts(id) on delete restrict,
  status text not null default 'ACTIVE'
    check (status in ('ACTIVE', 'CLOSED', 'UNDER_REVIEW')),
  district text not null,
  reported_date timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.cases enable row level security;

create policy cases_authorized_read on public.cases
  for select to authenticated
  using (public.is_active_profile());

create policy cases_field_create on public.cases
  for insert to authenticated
  with check (public.is_field_officer() or public.is_supervisor() or public.is_admin());

create policy cases_supervisor_update on public.cases
  for update to authenticated
  using (public.is_supervisor() and public.has_checkpost_access(checkpost_id))
  with check (public.is_supervisor() and public.has_checkpost_access(checkpost_id));

-- Create statements table
create table if not exists public.statements (
  id integer primary key auto_increment,
  case_id uuid not null references public.cases(id) on delete cascade,
  evidence_id uuid references public.evidence_metadata(id) on delete set null,
  suspect_name text not null,
  statement_kn text not null,
  translation_en text,
  audio_path text,
  audio_hash text,
  status text not null default 'DRAFT'
    check (status in ('DRAFT', 'APPROVED')),
  recorded_by text not null,
  created_at text not null default CURRENT_TIMESTAMP,
  approved_at text,
  -- Generated hash of the Kannada statement for integrity
  statement_hash text not null default ''
);

-- Add index for case lookups
create index if not exists statements_case_id_idx
  on public.statements (case_id);
create index if not exists statements_evidence_id_idx
  on public.statements (evidence_id);
create index if not exists statements_status_idx
  on public.statements (status);

-- Reports table
create table if not exists public.reports (
  id integer primary key auto_increment,
  statement_id integer not null references public.statements(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  template_name text not null default 'SUSPECT_STATEMENT_REPORT',
  report_data text not null,
  report_hash text,
  status text not null default 'DRAFT'
    check (status in ('DRAFT', 'APPROVED')),
  prepared_by text not null,
  approved_by text,
  created_at text not null default CURRENT_TIMESTAMP,
  approved_at text
);

-- Add indexes for report lookups
create index if not exists reports_statement_id_idx
  on public.reports (statement_id);
create index if not exists reports_case_id_idx
  on public.reports (case_id);
create index if not exists reports_status_idx
  on public.reports (status);

-- Audit log table
create table if not exists public.audit_log (
  id integer primary key auto_increment,
  entity_type text not null,
  entity_id integer not null,
  action text not null,
  performed_by text not null,
  details text,
  created_at text not null default CURRENT_TIMESTAMP
);

-- Add indexes for audit lookups
create index if not exists audit_log_entity_idx
  on public.audit_log (entity_type, entity_id);
create index if not exists audit_log_actor_idx
  on public.audit_log (performed_by);
create index if not exists audit_log_created_idx
  on public.audit_log (created_at);

-- Comment on tables
comment on table public.cases is 'Case records for police checkposts and election inspection';
comment on table public.statements is 'Suspect statements with Kannada text and audio';
comment on table public.reports is 'Structured reports generated from statements';
comment on table public.audit_log is 'Audit trail for all create, update, and approval actions';

-- Grant permissions
grant all on public.cases, public.statements, public.reports, public.audit_log to authenticated;

-- Grant select/public policies for cases
create policy cases_select on public.cases
  for select to authenticated
  using (public.is_active_profile());

-- Grant select/public policies for statements (officer + supervisor can read their cases)
create policy statements_select on public.statements
  for select to authenticated
  using (
    public.is_field_officer()
    or public.is_supervisor()
    or public.is_admin()
  );

-- Grant select/public policies for reports
create policy reports_select on public.reports
  for select to authenticated
  using (
    public.is_field_officer()
    or public.is_supervisor()
    or public.is_admin()
  );

-- Grant all policies for audit log (admin/supervisor only)
create policy audit_log_select on public.audit_log
  for select to authenticated
  using (public.is_admin() or public.is_supervisor());