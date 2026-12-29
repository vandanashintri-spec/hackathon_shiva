# CheckPost Shivamogga

CheckPost Shivamogga is a Digital Election Check Post and Vehicle Inspection Management System.

## Architecture Overview

- `apps/mobile`: Flutter application for field officers.
- `apps/web`: React and Vite dashboard for supervisors and administrators.
- `services/ai-service`: Optional FastAPI service for OCR and AI assistance.
- `supabase`: PostgreSQL/PostGIS, migrations, authentication, RLS, Storage, Realtime, Edge Functions, seed data, and tests.
- `docs`: Architecture, database, API, security, deployment, and user documentation.
- `scripts`: Local setup and automation scripts.
- `.github`: Continuous integration workflows and contribution templates.

AI features are optional and require officer confirmation. Secrets must remain outside Git and must not be embedded in application source code.
