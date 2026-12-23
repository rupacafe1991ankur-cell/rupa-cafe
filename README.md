# Rupa Cafe

Run commands from the project root with a current Node.js LTS release.

1. Install dependencies with `npm ci`.
2. Keep your existing root `.env`. On a fresh checkout, copy `.env.example` to `.env` and fill in the required settings. Keep credentials out of Git and frontend files.
3. Run `npm start`. Open the [customer website](http://localhost:3000/) or [admin login](http://localhost:3000/admin/login.html). Use your configured `PORT` if different.

With no Supabase URL or anonymous key the app serves a read-only preview. With credentials configured, local use can change live records. Run `npm test` for isolated checks.

## Where to make changes

| Path | Purpose |
| --- | --- |
| `frontend/customer/` | Storefront pages served at `/`, with scripts in `js/`, styling in `css/`, photos in `images/` and audio in `sounds/` |
| `frontend/admin/` | Dashboard and management pages served at `/admin/`, plus admin CSS and scripts |
| `server.js` | Local Node listener |
| `api/index.js` | Serverless entry point for the same Express app |
| `backend/app.js` | Environment loading, public directories, middleware and route registration |
| `backend/routes/` | Express routers grouped by feature, including auth, menu, orders, invoices and reports |
| `backend/middleware/` | Admin key checks, login rate limiting, Cloudinary uploads and error handling |
| `backend/services/` | Shared menu formatting, coupon expiry and Brevo SMTP email delivery |
| `database/config/supabase.js` | Supabase client used by the server |
| `database/preview/` | Local menu, site settings and coupon data used for preview. Invoices can also use local site settings as a fallback |
| `database/legacy/` | Archived JSON records and old MongoDB model. Keep private. The running app does not load them |
| `desktop/main.js` | Electron window and server readiness checks |
| `scripts/` | Static web build and optional Cloudinary migration |
| `tests/integration/` | Admin, checkout, public URL and preview tests |
| `docs/` | Historical setup notes. Use this README for current instructions |
| `output/` | Generated study materials |

## Commands

- `npm test` runs the integration suites using local servers, fixture data and simulated integrations.
- `npm run build:web` copies customer and admin files to `dist/web/` for static hosting. Edit files under `frontend/` and rebuild. This command does not deploy.
- `npm run desktop` starts the local web server and Electron on the default port 3000.
- `npm run dist` builds the desktop package.
- `npm run migrate:images` uploads legacy images from the root `uploads/` directory to Cloudinary and updates Supabase menu records. Only run it for an intentional migration.

## Example change

For a checkout change, start with `frontend/customer/js/app.js` and `backend/routes/orders.js`. Check `backend/routes/reports.js` for effects on sales totals. Add tests under `tests/integration/` and run `npm test`. Register new routers in `backend/app.js` and keep the existing public URLs stable.

## Separate production deployments

The Vercel team is `rupacafe1991ankur-cell`. The static storefront and admin pages run in `rupa-cafe`. The API runs in `rupa-cafe-backend`. The frontend forwards /api/* and /sitemap.xml to the backend. Keep application credentials in backend production settings only. GOOGLE_CLIENT_ID is optional.

Use the Vercel CLI from the generated directory. The repository root still has the previous combined configuration. Git pushes do not publish the split projects. Run npm test first, then run only the block for the project being updated. These PowerShell examples require a signed-in Vercel CLI on PATH.

~~~powershell
$api = node scripts/build-split.cjs backend
if ($LASTEXITCODE -ne 0) { throw 'Backend packaging failed' }
Push-Location -LiteralPath $api
try {
  vercel link --yes --scope rupacafe1991ankur-cell --project rupa-cafe-backend
  if ($LASTEXITCODE -eq 0) { vercel deploy --prod --scope rupacafe1991ankur-cell }
} finally { Pop-Location }

$web = node scripts/build-split.cjs frontend https://rupa-cafe-backend.vercel.app
if ($LASTEXITCODE -ne 0) { throw 'Frontend packaging failed' }
Push-Location -LiteralPath $web
try {
  vercel link --yes --scope rupacafe1991ankur-cell --project rupa-cafe
  if ($LASTEXITCODE -eq 0) { vercel deploy --prod --scope rupacafe1991ankur-cell }
} finally { Pop-Location }
~~~

Verify /api/ping on both domains, then check /, /admin/login.html and /api/menu on the frontend.

## Optional Google sign-in for customers

The deployed customer origin is https://rupa-cafe.vercel.app. In Google Auth Platform, configure a Web application client with that exact authorized JavaScript origin (no path). Use the public client ID only. Enable it by adding GOOGLE_CLIENT_ID in the production environment of rupa-cafe-backend and redeploying that backend. Leave it unset to hide Google sign-in. No frontend environment variable, Google client secret, SQL migration or Supabase Auth provider is needed.

Google sign-in accepts verified Gmail and managed Google accounts. On first use existing customers prove ownership with their café password. New customers give a 10-digit phone number. The existing users.password text column holds either a legacy bcrypt hash or a versioned Google subject and optional bcrypt hash. Do not roll back to a password-only reader after linking accounts. No Google ID token is stored. Admin login is separate.

After enabling, check /api/auth/google/config and complete one real Google login from /login.html on the production origin. Google sign-in tests use simulated credentials.

## Session security and rollout

Deploy backend and frontend together. Configure a dedicated random SESSION_SECRET (32 random bytes or more) in backend production settings only. Keep it consistent across replicas. Rotating it signs everyone out. Vercel production requires SESSION_SECRET. Local development uses an ephemeral key when unset. Retire the legacy ADMIN_KEY after rollout.

Existing customers and admins must sign in again. Admin sessions last 8 hours and customer sessions last 7 days. Logout removes the browser cookie. A copied stateless session can remain valid until expiration or key rotation. Password reset challenges and grants expire in 10 minutes. Rate limits are per process. Configure shared limits at the edge for multi-instance deployments. Keep the production origin allowlist in sync with any domain changes. Verify login, checkout, invoice, logout and password reset through the frontend domain after release.

The backend requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Never put the service role key into frontend settings. Apply database/migrations/20261221_backend_only_rls.sql after verifying this backend. Direct anonymous and authenticated table access is disabled. Rollbacks must retain the server-only client.
