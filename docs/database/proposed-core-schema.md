# Proposed Core Database Schema

**Status:** Draft for review  
**Source reviewed:** [Supabase README](/E:/District_hack/supabase/README.md), project README, and the approved CheckPost Shivamogga architecture.

This older design draft is not synchronized in full and is not the implementation contract. Use `docs/database/schema.md` and the migration for authoritative table names, fields, constraints, and security rules.

No separate official problem-statement file was present in the workspace. These proposals do not define legal thresholds or procedures and must be confirmed by the project stakeholders.

This document proposes a PostgreSQL/PostGIS design using Supabase Auth. It does not contain SQL migrations.

## Design Principles

- Use `uuid` primary keys for database records and Supabase Auth user IDs.
- Store system timestamps consistently as `timestamptz`.
- Use PostGIS `geography(Point,4326)` for single locations and `geography(Polygon,4326)` only where an approved checkpost boundary is required.
- Keep secret-bearing or raw file content out of the database.
- Store private evidence files in Supabase Storage and store only authorized metadata, object references, and chain-of-custody information in PostgreSQL.
- Preserve inspection drafts and edits from Flutter offline synchronization with explicit client and sync identifiers.
- Use RLS for access control. Edge Functions or other server-trusted paths may perform narrowly controlled operations such as role assignment.
- Treat AI output as untrusted suggestions; AI results must not create or finalize records directly.

## Synthetic Example

The examples in this document use fictional values only:

- Police station: `STN-SYN-001`, “Synthetic Shivamogga North Police Station”
- Checkpost: `CP-SYN-101`, “Synthetic NH Junction”
- Vehicle: `KA 00 XX 1010`
- User: `field.officer@example.invalid`
- Incident: “Synthetic test incident”

These values must not be used as seed or production data.

## Core Relationships

```text
auth.users
    |
profiles
    |
profile_roles
    |
roles

profiles 1---* officer_assignments *---1 checkposts
police_stations 1---* checkposts
police_stations 1---* profiles

checkposts 1---* inspections *---1 vehicles
profiles 1---* inspections

inspections 1---* inspection_persons
inspections 1---* document_checks
inspections 1---* cash_findings
inspections 1---* goods_findings
inspections 1---* evidence_metadata
inspections 1---* incidents

incidents 1---* follow_up_actions
follow_up_actions *---1 profiles

* 1 audit_events
```

## Tables

### `roles`

Defines application roles independently of Supabase Auth metadata.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `code` | `text`, unique | Stable role code such as `field_officer`, `supervisor`, or `admin` |
| `name` | `text` | Human-readable role name |
| `description` | `text`, nullable | Scope description |
| `is_active` | `boolean` | Prevents future assignment of an inactive role |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

The exact role hierarchy needs confirmation.

### `profiles`

Extends a Supabase Auth identity with officer profile information.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key and foreign key to `auth.users(id)` |
| `employee_reference` | `text`, nullable, unique | Internal or official employee identifier |
| `display_name` | `text` | Display name |
| `phone_number` | `text`, nullable | Protected contact field |
| `police_station_id` | `uuid`, nullable | Home or assigned station |
| `badge_reference` | `text`, nullable | Officer/badge identifier with restricted visibility |
| `is_active` | `boolean` | Account authorization state |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

Employee and badge identifiers require a stakeholder-approved uniqueness and masking policy.

### `profile_roles`

Maps a profile to one or more roles.

| Field | Type | Purpose |
|---|---|---|
| `profile_id` | `uuid` | Profile reference |
| `role_id` | `uuid` | Role reference |
| `assigned_by` | `uuid` | Profile that authorized the assignment |
| `assigned_at` | `timestamptz` | Assignment time |
| `valid_from` | `timestamptz` | Optional role start |
| `valid_until` | `timestamptz`, nullable | Optional role expiry |

Primary key: (`profile_id`, `role_id`). Role assignment should be restricted to trusted server logic and audited.

### `police_stations`

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `code` | `text`, unique | Station reference such as `STN-SYN-001` |
| `name` | `text` | Station name |
| `district` | `text` | District or jurisdiction |
| `subdivision` | `text`, nullable | Subdivision or jurisdiction level |
| `address` | `text`, nullable | Administrative address |
| `location` | `geography(Point,4326)`, nullable | Approved station center point |
| `contact_reference` | `text`, nullable | Restricted station contact |
| `is_active` | `boolean` | Whether the station is active |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

### `checkposts`

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `police_station_id` | `uuid` | Responsible police station |
| `code` | `text`, unique | Checkpost reference such as `CP-SYN-101` |
| `name` | `text` | Checkpost name |
| `location` | `geography(Point,4326)` | Approved checkpost location |
| `boundary` | `geography(Polygon,4326)`, nullable | Optional authorized operation area |
| `road_or_route_reference` | `text`, nullable | Associated road or route |
| `is_active` | `boolean` | Whether the checkpost is operating |
| `operating_from` | `timestamptz`, nullable | Operational start |
| `operating_until` | `timestamptz`, nullable | Operational end |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

Geofence rules and location accuracy requirements need confirmation.

### `officer_assignments`

Maps profiles to checkposts. Field Officer access additionally requires an active assignment and active checkpost and parent police station.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `profile_id` | `uuid` | Assigned user |
| `checkpost_id` | `uuid` | Assigned checkpost |
| `assigned_by` | `uuid` | Profile approving the assignment |
| `assigned_at` | `timestamptz` | Assignment start |
| `valid_from` | `timestamptz` | Assignment start time |
| `valid_until` | `timestamptz`, nullable | Assignment expiry |
| `is_active` | `boolean` | Current assignment state |

Unique active assignment combinations should be enforced without preventing historical assignments.

### `vehicles`

Stores a stable vehicle identity. Inspection records should retain a snapshot of relevant details in case master data changes.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `registration_number` | `text`, unique | Vehicle registration reference |
| `registration_country` | `text`, nullable | Issuing jurisdiction |
| `vehicle_category` | `text`, nullable | Category or vehicle type |
| `make` | `text`, nullable | Make |
| `model` | `text`, nullable | Model |
| `model_year` | `integer`, nullable | Model year |
| `color` | `text`, nullable | Declared or observed color |
| `vin_reference` | `text`, nullable | Protected VIN/chassis identifier |
| `engine_reference` | `text`, nullable | Protected engine identifier |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

Confirmation is needed on registration-number normalization, VIN visibility, and whether a second unique vehicle identifier is required.

### `inspections`

Core officer inspection and synchronization record.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `reference_number` | `text`, unique | Human-readable inspection reference |
| `client_record_id` | `uuid`, unique | Flutter draft and synchronization identifier |
| `checkpost_id` | `uuid` | Where the inspection occurred |
| `vehicle_id` | `uuid` | Inspected vehicle |
| `officer_id` | `uuid` | Creating field officer |
| `reviewer_id` | `uuid`, nullable | Assigned reviewer |
| `status` | `text` | Proposed: `draft`, `submitted`, `under_review`, `completed`, or `referred` |
| `inspection_started_at` | `timestamptz`, nullable | Start time |
| `inspection_completed_at` | `timestamptz`, nullable | Submission or completion time |
| `checkin_location` | `geography(Point,4326)`, nullable | Officer-captured location at start |
| `checkout_location` | `geography(Point,4326)`, nullable | Officer-captured location at end |
| `location_accuracy_meters` | `numeric`, nullable | Capture accuracy |
| `purpose_summary` | `text`, nullable | Operational summary |
| `observations` | `text`, nullable | Officer observations |
| `sync_status` | `text` | Proposed: `local_draft`, `pending`, `synced`, `conflict`, `failed` |
| `offline_created_at` | `timestamptz`, nullable | Time created on a device |
| `local_updated_at` | `timestamptz`, nullable | Last local change |
| `synced_at` | `timestamptz`, nullable | Successful server synchronization |
| `server_version` | `integer` | Optimistic concurrency version |
| `created_at` | `timestamptz` | Server record creation |
| `updated_at` | `timestamptz` | Last server update |

Reference format and status-transition rules require confirmation. Offline drafts should be restricted to the creating officer until submitted. Conflict behavior also requires confirmation.

### `inspection_persons`

Stores drivers and passengers associated with an inspection.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `inspection_id` | `uuid` | Parent inspection |
| `person_type` | `text` | Proposed: `driver` or `passenger` |
| `display_name` | `text`, nullable | Protected PII field |
| `date_of_birth` | `date`, nullable | Protected PII field |
| `gender` | `text`, nullable | Only if operationally required |
| `phone_number` | `text`, nullable | Protected PII field |
| `identity_document_type` | `text`, nullable | Document category |
| `identity_document_reference` | `text`, nullable | Masked or restricted identity reference |
| `seat_or_position` | `text`, nullable | Optional boarding position |
| `remarks` | `text`, nullable | Officer remarks |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

The identity fields should be minimized and may require stronger RLS, encryption, or deletion rules. Gender and DOB collection rules need confirmation.

### `document_checks`

Records the verification status of vehicle or person documents.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `inspection_id` | `uuid` | Parent inspection |
| `subject_type` | `text` | Proposed: `vehicle`, `driver`, or `passenger` |
| `subject_id` | `uuid`, nullable | Optional vehicle or person reference |
| `document_type` | `text` | Document category |
| `document_reference` | `text`, nullable | Masked or restricted reference |
| `issuing_authority` | `text`, nullable | Authority name |
| `issue_date` | `date`, nullable | Issue date |
| `expiry_date` | `date`, nullable | Expiry date |
| `check_status` | `text` | Proposed: `present`, `missing`, `invalid`, `expired`, `unable_to_verify`, or `not_applicable` |
| `checked_by` | `uuid` | Officer performing the check |
| `checked_at` | `timestamptz` | Check time |
| `remarks` | `text`, nullable | Officer remarks |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

Allowed document types and required checks need confirmation.

### `cash_findings`

Records cash observations or seizures without inventing legal thresholds.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `inspection_id` | `uuid` | Parent inspection |
| `currency_code` | `char(3)` | ISO-style currency code |
| `estimated_amount` | `numeric(16,2)`, nullable | Officer-entered estimate |
| `cash_source_description` | `text`, nullable | Declaration or observed source |
| `quantity_reference` | `text`, nullable | Bundle, packet, or count reference |
| `finding_status` | `text` | Stakeholder-confirmed status |
| `custody_reference` | `text`, nullable | Approved custody or case reference |
| `recorded_by` | `uuid` | Officer recording the finding |
| `recorded_at` | `timestamptz` | Observation time |
| `notes` | `text`, nullable | Restricted officer notes |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

Seizure authority, custody fields, thresholds, and currency handling require confirmation.

### `goods_findings`

Records goods, merchandise, or suspicious articles observed during an inspection.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `inspection_id` | `uuid` | Parent inspection |
| `category` | `text`, nullable | Proposed category reference |
| `description` | `text` | Officer description |
| `quantity` | `numeric(16,3)`, nullable | Declared or measured quantity |
| `unit` | `text`, nullable | Confirmed unit of measure |
| `estimated_value` | `numeric(16,2)`, nullable | Estimated value |
| `currency_code` | `char(3)`, nullable | Currency for estimated value |
| `origin_reference` | `text`, nullable | Origin or transport reference |
| `destination_reference` | `text`, nullable | Destination or intended use |
| `finding_status` | `text` | Stakeholder-confirmed status |
| `custody_reference` | `text`, nullable | Approved custody or case reference |
| `seal_reference` | `text`, nullable | Approved seal or packaging reference |
| `recorded_by` | `uuid` | Officer recording the finding |
| `recorded_at` | `timestamptz` | Observation time |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |
| `updated_at` | `timestamptz` | Last update |

Goods categories, units, seizure rules, and value-estimation methods need confirmation.

### `evidence_metadata`

Stores metadata for private evidence objects without storing the object itself.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `inspection_id` | `uuid`, nullable | Related inspection |
| `incident_id` | `uuid`, nullable | Related incident |
| `supersedes_evidence_id` | `uuid`, nullable | Original evidence metadata row corrected by this new evidence record |
| `evidence_reference` | `text`, unique | Human-readable evidence reference |
| `storage_bucket` | `text` | Approved private bucket name |
| `storage_object_path` | `text`, unique | Private object path |
| `mime_type` | `text` | Media MIME type |
| `file_size_bytes` | `bigint`, nullable | File size |
| `sha256_hash` | `text` | Required SHA-256 integrity hash |
| `capture_time` | `timestamptz`, nullable | Capture time |
| `coordinates` | `geography(Point,4326)`, nullable | Capture location |
| `captured_by` | `uuid` | Officer or authorized uploader |
| `chain_status` | `text` | Stakeholder-confirmed evidence state |
| `retention_class` | `text` | Approved retention category |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

Each metadata row must link to exactly one inspection or incident. Original evidence objects and metadata are immutable to clients, including Admins. A correction is a new object and metadata row linked to the original by `supersedes_evidence_id`; direct client update/delete policies are not granted. Evidence integrity, chain-of-custody actions, approved evidence types, retention periods, and authorized disposal still require confirmation.

### `incidents`

Tracks irregular, exceptional, or escalated events.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `reference_number` | `text`, unique | Human-readable incident reference |
| `inspection_id` | `uuid`, nullable | Related inspection |
| `checkpost_id` | `uuid` | Where the incident occurred |
| `reported_by` | `uuid` | Reporting officer |
| `assigned_reviewer_id` | `uuid`, nullable | Assigned supervisor or reviewer |
| `incident_type` | `text` | Confirmed incident category |
| `severity` | `text`, nullable | Confirmed severity scale |
| `status` | `text` | Proposed: `reported`, `under_review`, `action_required`, `closed`, or `escalated` |
| `summary` | `text` | Restricted incident summary |
| `occurred_at` | `timestamptz` | Incident time |
| `location` | `geography(Point,4326)`, nullable | Incident location |
| `location_accuracy_meters` | `numeric`, nullable | Capture accuracy |
| `closed_at` | `timestamptz`, nullable | Closure time |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

Incident categories, severity definitions, escalation authority, and closure rules need confirmation.

### `follow_up_actions`

Records operational actions resulting from an incident or inspection.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `action_reference` | `text`, unique | Human-readable action reference |
| `incident_id` | `uuid`, nullable | Related incident |
| `inspection_id` | `uuid`, nullable | Related inspection |
| `action_type` | `text` | Confirmed action category |
| `assigned_to` | `uuid`, nullable | Assigned profile |
| `assigned_by` | `uuid` | Authenticated supervisor who created the action; immutable after insert |
| `status` | `text` | Proposed: `open`, `in_progress`, `completed`, `cancelled`, or `escalated` |
| `priority` | `text`, nullable | Confirmed priority scale |
| `due_at` | `timestamptz`, nullable | Required completion time |
| `started_at` | `timestamptz`, nullable | Action start |
| `completed_at` | `timestamptz`, nullable | Action completion |
| `outcome` | `text`, nullable | Outcome summary |
| `outcome_reference` | `text`, nullable | Case or authority reference |
| `created_at` | `timestamptz` | Record creation |
| `updated_at` | `timestamptz` | Last update |

An action must relate to exactly one inspection or incident in the current migration. Assignment and completion rules require confirmation.

### `audit_events`

Append-only audit trail for sensitive operations.

| Field | Type | Purpose |
|---|---|---|
| `id` | `uuid` | Primary key |
| `actor_profile_id` | `uuid`, nullable | Acting user; nullable only for an explicitly approved system action |
| `action` | `text` | Stable action name |
| `entity_type` | `text` | Affected table or domain object |
| `entity_id` | `uuid`, nullable | Affected record |
| `checkpost_id` | `uuid`, nullable | Operation context |
| `inspection_id` | `uuid`, nullable | Inspection context |
| `correlation_id` | `uuid`, nullable | Request or synchronization correlation |
| `old_values_redacted` | `jsonb`, nullable | Before state with sensitive fields removed |
| `new_values_redacted` | `jsonb`, nullable | After state with sensitive fields removed |
| `result` | `text` | Proposed: `success`, `denied`, or `failed` |
| `occurred_at` | `timestamptz` | Event time |
| `recorded_at` | `timestamptz` | Server receipt time |

Audit events must not contain raw passwords, secret keys, complete identity documents, or private evidence paths when alternatives exist.

## Unique References

The following fields should be unique and generated by an approved server-side reference policy:

- Police station code
- Checkpost code
- Vehicle registration normalized
- Inspection reference
- Incident reference
- Follow-up action reference
- Evidence reference
- Flutter `client_record_id`

No reference format or numbering sequence is specified here until operational policy is confirmed.

## Timestamps and Locations

Location should be stored for:

- Police stations as an approved optional center point
- Checkposts as a required operating location and optional boundary
- Checkpost assignments only as validity timestamps
- Inspection start/end locations
- Evidence capture locations
- Incident locations

Timestamps should include:

- Record creation and update times
- Inspection start, completion, local creation, local update, and sync times
- Document check and evidence capture times
- Cash and goods observation times
- Incident occurrence and closure times
- Follow-up assignment, start, due, and completion times
- Audit occurrence and server receipt times

Client-provided timestamps must not be trusted for server receipt or audit timestamps.

## Role Access Expectations

### Field Officer

- May view assigned checkposts and own profile.
- May create local drafts and submit inspections for assigned checkposts.
- May edit only a draft or explicitly unlocked inspection according to confirmed status rules.
- May add or change driver/passenger, document, cash, and goods records only on the officer's own draft inspection at an assigned checkpost.
- May create evidence and incidents only in accessible checkpost scope.
- May read vehicle details through an authorized inspection but cannot update vehicle records.
- May not assign roles or activate/unactivate users.
- May not view unrelated officers' PII or unrestricted evidence.

### Supervisor

- May view assigned police stations/checkposts and inspections for that scope.
- May review, refer, or complete inspections according to confirmed workflow rules.
- May assign follow-up actions and review incidents.
- May not perform an unrestricted Admin role or assign roles unless confirmed.
- May view only the PII and evidence required for assigned operational scope.

### Admin

- May manage stations, checkposts, assignments, role assignments, and system configuration.
- May view or export operational records only according to approved administrator scope.
- Administrative changes must be audited. Admins cannot directly update or delete original evidence; corrections use a new linked evidence record.
- Vehicle details are readable only through authorized inspections. No client role can update vehicle rows until a correction workflow with explicit scope and auditing is approved.
- High-risk role assignment and bulk changes should use a trusted server function.

### Realtime

- Supabase Realtime must inherit RLS.
- Officers and supervisors should subscribe only to assigned checkposts or directly relevant records.
- Evidence and PII tables should not be exposed through broadly subscribed channels.

## Row-Level Security Principles

The initial RLS implementation is in `supabase/migrations/202612290001_core_inspection_workflow.sql`. Review it against these principles before applying:

- Profiles are readable according to role and operational relationship.
- Officers operate only at currently assigned checkposts.
- Field-officer writes to inspection child records are limited to that officer's own draft inspections; supervisor/admin changes are scoped to their authorized records.
- Inactive profiles do not pass role or checkpost authorization helpers; the matching Supabase Auth identity must also be disabled operationally.
- Submitted or completed inspections are read-only except for explicitly authorized corrections.
- PII and private evidence require stricter table-specific policies.
- Supervisors are scoped to authorized stations/checkposts.
- Admin operations are limited to approved Admin records and audited functions.
- Audit inserts are server-controlled and audit updates/deletes are denied.
- Follow-up writes validate the district/checkpost access of every non-null parent on both insert and update.
- Original evidence objects and metadata have no direct client update/delete policies, including for Admins.

## Confirmations Required

Before migration or implementation, confirm:

1. Which roles exist and whether one profile may hold multiple roles.
2. How station and checkpost supervisor scopes are assigned.
3. Whether a draft belongs only to the creating officer or can be delegated.
4. Exact inspection status transitions and who may complete or reopen records.
5. The legal or policy-authorized document types and required checks.
6. What cash seizure fields and procedural thresholds are required.
7. What goods categories, units, custody fields, and seizure rules are required.
8. Incident categories, severity scale, escalation, and closure procedures.
9. Evidence retention periods, deletion authority, and chain-of-custody requirements.
10. Personal-data collection limits, masking, encryption, export, and retention.
11. Whether location capture is mandatory, optional, or policy-dependent.
12. Reference-number formats and synchronization/conflict-resolution behavior.
