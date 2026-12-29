# CheckPost Shivamogga Core Database Schema

**Status:** Implemented as a proposed foundation migration; not applied.  
**Migration:** `supabase/migrations/202612290001_core_inspection_workflow.sql`

This schema is the initial database foundation for the Field Officer, Supervisor, and Admin workflow. It uses Supabase Auth identities, PostgreSQL/PostGIS, RLS, and private Supabase Storage.
The migration defines 16 application tables. This document and migration are the implementation reference; the older proposal is a design draft.

No SQL migrations have been applied, no legal thresholds have been encoded, and no real person or credential has been seeded.

## Roles

The migration defines these application roles:

- `field_officer`: captures and submits inspection records for assigned checkposts.
- `supervisor`: reviews records in the assigned district scope and manages incident follow-up.
- `admin`: manages profiles, role assignments, police stations, and checkposts.

Profiles are stored in `profiles` and link by primary key to `auth.users(id)`. Role assignments are stored in `profile_roles`. A security-definer trigger prevents a user from assigning or changing their own role.

Role assignment is an Admin-only server-enforced operation. The trigger also requires `assigned_by` to identify the authenticated actor.

## Core Tables

### Identity and organization

| Table | Purpose |
|---|---|
| `roles` | Stable application role codes and descriptions |
| `profiles` | Auth-linked user profile and limited organizational details |
| `profile_roles` | Role assignments and role validity periods |
| `police_stations` | Police station registration, district, location, and status |
| `checkposts` | Station-linked operation location, optional boundary, and operating period |
| `officer_assignments` | Officer-to-checkpost assignment with validity and active state |

### Inspection and vehicle records

| Table | Purpose |
|---|---|
| `vehicles` | Normalized vehicle registration and optional vehicle metadata |
| `inspections` | Core inspection, lifecycle, offline synchronization, and location fields |
| `inspection_persons` | Necessary driver/passenger details |
| `document_checks` | Vehicle or person document verification and remarks |
| `cash_findings` | Reported cash observations; no automatic threshold or seizure logic |
| `goods_findings` | Reported goods observations; no automatic threshold or seizure logic |

### Evidence and follow-up

| Table | Purpose |
|---|---|
| `evidence_metadata` | Private Storage object metadata, unique reference, hash, capture time, and coordinates |
| `incidents` | Exceptional or escalated events with optional PostGIS location |
| `follow_up_actions` | Chronological incident/inspection actions with sequence, status, owner, and outcome |
| `audit_events` | Append-only restricted audit trail |

## Relationships

```text
auth.users
  └── profiles
        ├── profile_roles ── roles
        ├── officer_assignments ── checkposts ── police_stations
        └── inspections ── vehicles
                            ├── inspection_persons
                            ├── document_checks
                            ├── cash_findings
                            ├── goods_findings
                            ├── evidence_metadata
                            └── incidents
                                  ├── evidence_metadata
                                  └── follow_up_actions

follow_up_actions may also link directly to an inspection.
```

Core foreign keys use `restrict` where a child record should prevent accidental deletion of a parent and `cascade` for records that have no meaning independently.

## Primary Record References

Unique references are required for:

- Police station codes
- Checkpost codes
- Vehicle registration numbers
- Inspection reference numbers and Flutter client record IDs
- Incident reference numbers
- Follow-up action references
- Evidence references and Storage object paths

Server-side reference generation remains to be designed. The schema requires uniqueness but does not impose a numbering format.

## Timestamps

The schema uses `timestamptz` for all system and operational times.

Important lifecycle timestamps include:

- Inspection start and completion
- Offline creation, local update, synchronization
- Document check time
- Cash/goods observation time
- Evidence capture time
- Incident occurrence and closure
- Follow-up action, due, start, and completion time
- Audit occurrence and server receipt time

Client timestamps are not used as server receipt or audit authority. Server defaults and server-side triggers provide those values.

## Location Data

PostGIS geography fields use EPSG:4326:

- Police station optional center point
- Required checkpost location and optional checkpost boundary
- Inspection check-in/check-out locations
- Optional evidence capture coordinates
- Optional incident coordinates

Location accuracy is stored in meters where the mobile client provides it. Accuracy thresholds and geofence enforcement are intentionally not defined.

## Record Lifecycle

### Inspection

An inspection begins in `draft`, moves to `submitted`, and may be reviewed through `under_review`, `completed`, or `referred`.

Lifecycle guard behavior:

- A Field Officer may create only a draft for their own identity and assigned checkpost.
- The Field Officer may update a draft and submit it.
- A submitted record cannot be reopened by the Field Officer.
- A Supervisor may move district-scoped records to review states.
- Admin may perform administrative updates.
- Inspection reference, client ID, checkpost, vehicle, and officer fields are immutable after creation outside Admin operations.

The allowed status values and legal/operational review procedures require stakeholder confirmation.

### Person and document records

Person records contain only fields needed for the officer workflow and remain restricted to authorized checkpost scope. Identity references should be masked or minimized in clients. Full identity collection, retention, and deletion rules require confirmation.

Document checks contain the document category, optional reference, issuing authority, dates, verification status, checker, time, and remarks. No automatic validity or legal conclusion is calculated.

### Cash and goods findings

Cash and goods findings are neutral reported observations:

- `finding_status` may be `reported`, `under_review`, `cleared`, or `referred`.
- Suspected violations require authorized human review.
- No legal threshold, seizure rule, or automatic enforcement decision is stored or calculated.
- Custody and seal references are available only where an approved operational process defines them.

### Evidence

Evidence metadata links to an inspection or incident and records:

- Unique evidence reference
- Private bucket name
- Private object path
- MIME type
- File size
- SHA-256 hash
- Capture time
- Available coordinates
- Capturing officer
- Chain status and retention class
- Optional `supersedes_evidence_id` linking a correction record to its original

Each evidence metadata row must link to exactly one inspection or incident. Original evidence files and metadata have no client update or delete policy, including for Admins. A correction must be uploaded as a new private object with a new evidence reference and metadata row linked through `supersedes_evidence_id`. The insert is audited; the original remains intact. Retention and legally authorized disposal still require an approved operational policy.

### Incidents and follow-up

Incidents have a unique reference, checkpost, report type, status, occurrence time, optional location, and optional assigned reviewer. Follow-up actions are chronological:

- Each action belongs to exactly one incident or inspection.
- `sequence_number` is unique within an incident.
- `action_at` is the operational action time.
- Due, start, completion, outcome, and outcome reference fields track lifecycle.
- Supervisors manage follow-up only when every non-null incident or inspection parent is within their district/checkpost scope. The scope is checked on insert and again on update.
- `assigned_by` is set by the authenticated supervisor on insertion and is immutable afterward.
- Closing incidents and defining escalation severity are human-process decisions not encoded as automatic rules.

### Audit

`audit_events` is append-only for clients:

- No client insert, update, or delete policy is granted.
- Trigger-controlled inserts record role assignment, inspection, evidence, incident, and follow-up changes.
- Personal data is not intentionally copied into generic audit values.
- Inspection audits retain only status and reference.
- Role audits retain profile and role IDs.
- Evidence and incident audits retain entity identifiers only.
- Evidence and follow-up audit events resolve their checkpost scope from their single parent, so district-scoped supervisors can review them.

Deletion, retention, and export rules for audit records require confirmation.

## RLS and Access Expectations

RLS is enabled on all 16 application tables.

### Field Officer

- Reads and creates records only for assigned checkposts whose checkpost and parent police station are active.
- Creates drafts only for the authenticated profile.
- May add or change person, document, cash, and goods records only on their own draft inspection at an assigned checkpost.
- Field-officer document and finding writes must attribute `checked_by` or `recorded_by` to the authenticated profile.
- May submit or update only a draft/submitted inspection.
- May create incident and evidence records only in accessible checkpost scope.
- May read vehicle details only through an authorized inspection; may not update vehicle records.
- Cannot assign roles or modify own role.
- Cannot overwrite or delete original evidence objects.

### Supervisor

- Reads district records using the supervisor profile district and associated police station district.
- Reviews and changes authorized inspection/incident states.
- Manages incident follow-up actions in district scope.
- Does not receive Admin role-management access.
- May review district-scoped historical records even when their checkpost is inactive.

### Admin

- Reads and manages users and checkpost configuration.
- May manage police stations, checkposts, assignments, and role assignments.
- May perform administrative updates to operational records.
- Vehicle details are readable only through authorized inspections. No client role can update a vehicle row; any future correction workflow requires explicit scope and auditing.
- Role changes cannot be made to the Admin's own profile.
- Direct updates/deletes of original evidence objects and metadata are not permitted; corrections use a new linked evidence record.

All role and checkpost authorization helpers require an active profile. Deactivating a profile blocks RLS-authorized access, but the corresponding Supabase Auth identity must also be disabled through the approved account-management process.

The exact district-to-supervisor mapping and temporary assignment behavior require confirmation.

## Supabase Storage

Migration setup creates the private `checkpost-evidence` bucket.

The Storage path convention is:

```text
checkposts/<checkpost_uuid>/<inspection_uuid-or-incident_uuid>/<evidence_reference>
```

Authenticated clients may insert evidence only inside an assigned or authorized checkpost path. The bucket has no client update or delete policy, including for Admins; corrections must use a new object and linked metadata record. Confirm that no separately installed Storage policy grants broader update/delete access before deployment.

Evidence metadata RLS separately requires an accessible inspection or incident and an authenticated capture identity.

## Index and Constraint Highlights

- PostGIS GIST indexes on police stations, checkposts, inspections, incidents, and evidence coordinates
- Checkpost/status and officer indexes for inspection queries
- Parent-record indexes for people, documents, findings, evidence, incidents, and follow-up
- Audit entity and actor/time indexes
- Unique codes, references, registration numbers, client IDs, evidence paths, and active assignments
- Status check constraints and non-negative numeric constraints
- Chronological follow-up sequence uniqueness within an incident

## Security Assumptions Requiring Review

1. Supervisor district scope must match the approved operational jurisdiction model.
2. Assigned checkposts should be the only Field Officer record scope.
3. Temporary and inactive officer assignments require the exact validity semantics to be confirmed.
4. Full identity, DOB, phone, VIN, and engine reference collection should be minimized and reviewed.
5. Evidence retention, authorized disposal, and chain-of-custody procedures need an operational policy. The migration does not permit direct client exceptions to original-evidence immutability.
6. Supabase Auth users must be disabled when their profile is deactivated; the database migration does not call the Auth Admin API.
7. Inspection status transitions should match the authorized election or police procedure.
8. Incident categories, severity, closure, and follow-up states need project terminology.
9. Cash/goods categories, custody references, units, and review rules need stakeholder confirmation.
10. Reference-number formats and device synchronization conflict behavior need a server policy.
11. Audit retention and export rules have not been specified.
