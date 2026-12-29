# Polling station readiness module

The polling station readiness workflow is separate from the vehicle and election checkpost inspections. It uses the existing React/Vite web app, authenticated FastAPI API, and Supabase/PostgreSQL database.

## Local setup

Migration `202612290004_polling_station_readiness.sql` adds polling stations, assignments, readiness inspections, checklist results, issues, evidence metadata, RLS policies, and an append-only submission audit snapshot. The local seed at `supabase/seed/development.sql` creates ten clearly synthetic stations and assigns them to active local Field Officer profiles in the synthetic Shivamogga district. Do not use the development seed as production election data.

With the Supabase CLI installed, `supabase db reset` applies migrations and the configured development seed. The local Docker database used in this workspace has migration 004 and the development seed applied. No hosted Supabase project was changed.

## API routes

- `GET /api/v1/readiness/stations` — stations visible under the caller's RLS scope.
- `GET /api/v1/readiness/dashboard` — station totals, pending stations, failed submitted checks, overdue follow-ups, and pass-rate readiness.
- `GET /api/v1/readiness/inspections` and `GET /api/v1/readiness/inspections/{id}` — RLS-scoped history and draft detail.
- `POST /api/v1/readiness/drafts` — idempotent draft save using a client-generated UUID, suitable for offline retries.
- `POST /api/v1/readiness/inspections/{id}/submit` — server timestamp, immutable status transition, and hash-linked audit snapshot.
- `POST /api/v1/readiness/evidence` — authenticated private image upload, limited to JPEG, PNG, or WebP up to 10 MiB.
- `GET /api/v1/readiness/issues`, `POST /api/v1/readiness/issues`, and `PATCH /api/v1/readiness/issues/{id}` — follow-up task flow.
- `GET /api/v1/readiness/stations/{station_id}/officers` — supervisor/admin assignee options scoped to the station.

## Offline behavior

Incomplete checklist results and remarks can be saved locally and synced when the browser reconnects. Photos stay in IndexedDB until upload is possible. Submission waits for a connection so the server can set the official timestamp and audit snapshot. A browser's local storage is device-local and is not a backup.

## Access rules

Field officers see assigned stations and their authorized records. Supervisors see stations in their profile district. Admins can see all active records. Submitted inspections cannot be edited; a draft can only be reopened by its creating officer. Follow-up assignment is limited to supervisors/admins, and a supervisor can choose only an officer assigned to that station.

The readiness percentage is the pass rate across submitted, applicable checklist items; N/A items are excluded. A failed check is an observation requiring human review, not an automated enforcement conclusion.
