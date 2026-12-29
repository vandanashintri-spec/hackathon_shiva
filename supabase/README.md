# Supabase Backend

This directory is the source for the project's PostgreSQL/PostGIS schema and Supabase configuration.

- `migrations/`: Ordered database migrations.
- `functions/`: Supabase Edge Functions.
- `seed/`: Development and test seed data.
- `tests/`: RLS, Storage, and Edge Function tests.
- `config.jsonc`: Local Supabase CLI configuration.

The migrations define the database schema and row-level security policies. Profile reads are limited to the signed-in user's own profile, district-scoped supervisors, and admins. The profile authorization policy uses security-definer helpers to avoid recursive RLS evaluation; role assignment remains admin-managed.
