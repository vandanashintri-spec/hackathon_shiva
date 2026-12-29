# CheckSetu FastAPI Service

One FastAPI application provides health and authenticated `/api/v1` routes. It forwards data operations to the Supabase Data API and Storage API using the caller's access token and the public publishable key, so existing RLS policies remain authoritative. It does not use a service-role key.

## Routes

- `GET /health` reports service/configuration presence only; it does not expose keys or claim provider connectivity.
- `GET /api/v1/checkposts` reads the caller-visible checkposts.
- `GET|POST /api/v1/inspections` lists records or creates a draft through the existing `create_vehicle_inspection` RPC.
- `GET /api/v1/inspections/{inspection_id}` reads one caller-visible inspection.
- `GET|POST /api/v1/incidents` reads caller-visible incidents or reports a new `reported` incident.
- `POST /api/v1/evidence` uploads a PDF/JPEG/PNG to the private `checkpost-evidence` Supabase bucket and then creates `evidence_metadata`.
- `POST /api/v1/documents/review` optionally requests Gemini suggestions for an authenticated Supervisor/Admin. It does not persist results or update an inspection.

All data routes require a Supabase bearer access token. The API verifies it with Supabase Auth, then checks the active profile and role rows through the caller-scoped Data API. The browser cannot supply a trusted role.

## Local setup

From `services/ai-service` on Windows:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

Do not overwrite an existing `.env`. Add `SUPABASE_URL` with the local Supabase API URL and `SUPABASE_PUBLISHABLE_KEY` with its publishable/anon key. Do not use a service-role key. Set the optional server-side `GEMINI_API_KEY` only after rotating it; leave `AI_DOCUMENT_REVIEW_ENABLED=false` until document sharing is approved and the key is ready. `.env.example` contains placeholders only.

Start the service from this directory:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --env-file .env --host 127.0.0.1 --port 8000
```

The web app uses `VITE_AI_SERVICE_URL=http://127.0.0.1:8000` as its API base URL (do not append `/api/v1`). Put the non-secret setting in `apps/web/.env.development.local` for a development override; an existing `apps/web/.env.local` can provide the value without being overwritten. Restart Vite after changing environment files. From `apps/web`, start Vite with `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`; the explicit IPv4 bind matches the API URL. FastAPI CORS allows the `127.0.0.1:5173` and `localhost:5173` web origins. With missing Supabase server settings, authenticated routes fail closed with HTTP 503; health reports configuration booleans only.

## Storage and AI boundaries

Evidence uses the existing private Supabase bucket `checkpost-evidence`; objects are stored as `checkposts/{checkpost-id}/{generated-name}` to match the Storage RLS policy. The API enforces a 50 MiB upload cap and PDF/JPEG/PNG content signatures, then stores hash and capture metadata. Upload and metadata insertion are separate requests; if metadata persistence fails, the response explicitly reports that the private object may need administrator cleanup.

Document review accepts PDF/JPEG/PNG up to 10 MiB. An explicit browser confirmation is required before sending a document to Gemini. The response is labeled as AI suggestions requiring human review; it is not an authenticity finding, enforcement decision, or database status change.

Geoapify, Cloudinary, OpenWeather, and Firebase are not used by this service. The web map continues to use OpenStreetMap.
