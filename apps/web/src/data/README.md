# Inspection Data Adapter

The React application currently uses synthetic demo records from `inspectionDemoData.ts` in every mode. `operationalData.ts` supplies the shared demo checkposts and inspection summaries.

## Supabase connection

1. Copy `apps/web/.env.example` to `apps/web/.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. The typed browser client initializes only when both values are present. Its status is shown in the application without displaying either value.
3. Database reads are intentionally not enabled yet. Apply and verify the migration in `supabase/migrations` and its RLS policies before adding any table queries or replacing demo data.
4. The current sign-in screen is a demo-only role selector, not Supabase authentication. Authenticated access must be implemented before relying on the migration's `authenticated` RLS policies.
5. The publishable key is intended for browser use with RLS. Never put a service-role key or server credential in `VITE_*` variables.

The UI must not convert demo values or suspected findings into legal conclusions.

## Other optional client configuration

The web `.env.example` also lists optional Firebase web-client identifiers and `VITE_CLOUDINARY_CLOUD_NAME` only. Browser configuration is visible to users: restrict the Geoapify key to the deployed development/production domains, and apply appropriate API restrictions to the Firebase client key. Never add Firebase service-account credentials or Cloudinary API keys/secrets to `VITE_*` variables. Do not use direct unsigned Cloudinary uploads for inspection evidence.
