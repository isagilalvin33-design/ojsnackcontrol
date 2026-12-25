# Supabase deployment

## Database

1. For a new project, run [`../src/sql/schema.sql`](../src/sql/schema.sql) in the Supabase SQL Editor.
2. Run [`migrations/20261109000000_secure_auth_branch_management.sql`](migrations/20261109000000_secure_auth_branch_management.sql) in the SQL Editor. It migrates legacy profile IDs where possible, disables unlinked legacy profiles, and installs the role- and branch-scoped policies.
3. Run [`migrations/20261109000001_manage_staff_profiles.sql`](migrations/20261109000001_manage_staff_profiles.sql), [`migrations/20261109000002_staff_profile_by_auth_email.sql`](migrations/20261109000002_staff_profile_by_auth_email.sql), [`migrations/20261109000003_branch_scoped_product_creation.sql`](migrations/20261109000003_branch_scoped_product_creation.sql), and [`migrations/20261109000004_atomic_stock_taking.sql`](migrations/20261109000004_atomic_stock_taking.sql) in the SQL Editor. These enable staff profile management, role-checked product creation with branch-specific inventory, and atomic manager-only stock taking.
4. Create and verify the first owner in **Authentication → Users**. Replace the example email and name in [`bootstrap-owner.sql`](bootstrap-owner.sql), then run it once in the SQL Editor.

Do not run the baseline schema over a live database as a substitute for the migration; the versioned migration is the upgrade path.

## Edge Function

The app's staff form links a pre-existing Auth account to a role and branch assignments, so adding a staff profile does not require the Edge Function. Create the user's login first under **Authentication → Users**, confirm the email, then use Staff Management in the app. The temporary password is set in Supabase Auth, not in this app form.

Deploy `manage-users` with JWT verification enabled only if you want Supabase to create/invite Auth accounts from Staff Management:

```powershell
supabase login
supabase link --project-ref ykljyavzmesxsevgtzuc
supabase functions deploy manage-users
```

In **Project Settings → Edge Functions → Secrets**, ensure `SUPABASE_SERVICE_ROLE_KEY` is configured; Supabase provides `SUPABASE_URL` to deployed functions. Never add either service credential to a `VITE_` variable, the browser bundle, or source control. After deployment, a request to `/functions/v1/manage-users` without a user session should return an authorization error, not `404 NOT_FOUND`.

## Application and Auth settings

The app includes the current project's browser-safe URL and publishable key as defaults. To override them for local builds or another environment, set:

```dotenv
VITE_SUPABASE_URL=https://ykljyavzmesxsevgtzuc.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<project-publishable-key>
```

The publishable key is intended for browser use; PostgreSQL RLS is the security boundary. Do not configure a service-role key in the client.

### Vercel (optional override)

Vercel environment variables are optional for the configured project. If you need to override the defaults, open **Settings → Environment Variables** and add:

- `VITE_SUPABASE_URL` = the Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` = the project's publishable key

Enable the environments you deploy to (Production, Preview, and/or Development), save, then redeploy the latest deployment. These `VITE_` variables are embedded into the frontend at build time, so adding them does not update an already-built deployment. Redeploy after pulling the code change to use the built-in defaults.

Set the Supabase Auth **Site URL** and allowed redirect URLs to the application origins used for sign-in, invitation confirmation, and password reset. Configure a production email provider and keep email confirmation enabled so invited users can verify their addresses before signing in.

## Local checks

Run `npm run lint` and `npm run build`. Then verify owner, administrator, and seller permissions against the deployed project, including direct API/RLS attempts; local build checks do not replace those live authorization tests.
