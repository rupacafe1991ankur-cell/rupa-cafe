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
