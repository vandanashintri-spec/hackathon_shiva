# React Web Dashboard

This directory contains the React and Vite dashboard for Supervisors and Administrators.

Supabase remains the authentication and database system. Check Post Management, inspection listing/creation, incident reporting, evidence upload, and optional AI document suggestions call the single FastAPI service. Remaining demo-only screens are labeled in the UI and do not silently fall back after API errors.

## Local Supabase test account

Start the local Supabase stack and open its Studio URL from `supabase status`. In **Authentication → Users**, create a synthetic email/password account. Add a matching row in `public.profiles` using that Auth user UUID, a synthetic display name, and `is_active = true`. To see the seeded local checkposts as a supervisor, set the profile district to the seeded police station's district.

As a trusted local operator in Studio, assign a role by adding a `public.profile_roles` row for that profile and a matching role from `public.roles`. For a first local account, use only the privileged local Studio/SQL Editor for bootstrap; the web app cannot assign roles. Field-officer accounts also need an `officer_assignments` row for a checkpost. No default account is created.

Keep local web configuration in ignored environment files. Do not overwrite an existing `apps/web/.env.local`; Vite can read `VITE_AI_SERVICE_URL` there, while `apps/web/.env.development.local` takes precedence for development overrides. The local API base URL is `http://127.0.0.1:8000` (do not include `/api/v1` in the variable). Use only the local Supabase URL and publishable key, never a service-role key. The API independently verifies the Supabase bearer token and role; the browser never sends a trusted role.

See `services/ai-service/README.md` for backend setup, routes, RLS behavior, private evidence storage, and optional Gemini review configuration. The backend requires its own `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`; configure these locally, not in this README or a committed file. If they are absent, backend data routes return an explicit configuration error rather than bypassing authentication.

## Start the local web app and API

Start FastAPI in one PowerShell terminal from `services/ai-service`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --env-file .env --host 127.0.0.1 --port 8000
```

In another terminal from `apps/web`, start Vite on the same IPv4 loopback address used by the local API URL:

```powershell
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

The web status banner checks `GET /health` in the browser and distinguishes a configured URL from a reachable API. FastAPI CORS allows `http://127.0.0.1:5173` and `http://localhost:5173`. A reachable health endpoint does not imply Supabase is configured; the banner reports that separately, and protected data routes remain fail-closed.
