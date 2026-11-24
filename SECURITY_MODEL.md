# Threat model: Makeup with Rien (forimamfaisal/makeupwithrien)

Status: drafted from the code for Devin security scans. Items under "Open questions" are not yet confirmed by the owner; edit this file to record answers so future scans use them.

## System overview
Mobile-first booking and studio-management app for one independent makeup artist (Rien).
- Production: one Cloudflare Worker (`worker.js`, `wrangler.jsonc`, `workers_dev: true`) serving the Vite build from `dist/` as static assets and `/api/*` through Express (`api.js`) via `cloudflare:node` `httpServerHandler`. Data in D1 (`makeup-with-rien`). Secrets: `RIEN_OWNER_SETUP_KEY`, `STUDIO_PASSWORD_PEPPER`. Rate limiter binding `RATE_LIMITER` (20/60s).
- Local/tester: `server.js` runs the same `createApp` on Node with `node:sqlite` in `DATA_DIR`, binds `0.0.0.0:PORT`, enables `trust proxy`, and adds the file-based tester login (`tester-access.json`) and setup-key hash file. README: "not public hosting".
- No infrastructure repository; `wrangler.jsonc` and `public/_headers` are the deployment config.

## Components
| Name | Code | Trust side |
|---|---|---|
| Client web | `src/main.jsx`, `src/booking.jsx`, `src/public-booking.jsx`, `src/public-invoice.jsx`, `src/invoice-paper.jsx`, `src/portfolio.jsx`, `src/price-guide.jsx`, `home.html`, `index.html`, `public/` | Browser, anonymous |
| Studio web | `src/studio.jsx`, `src/storage.js`, `src/money.js`, `src/booking-messages.js` | Browser, owner session |
| Public API | `api.js`: `/api/public`, `/api/availability`, `POST /api/bookings`, `/api/booking/:token*`, `/api/invoice/:token`, `/api/calendar/:token.ics` | Anonymous internet |
| Studio auth | `api.js`: `/api/auth`, `/api/setup`, `/api/login`, `/api/tester-login`, `/api/logout`, `studioSession`, `auth`, `limitBy`, `trustedDevice`, origin check middleware; `scripts/create-owner-key.js` | Boundary |
| Studio API | `api.js` routes behind `auth`: bookings, change requests, invoices, payments, expenses, services, settings, blocked dates, calendar token | Owner (and tester) session |
| Data layer | `sqlite-adapter.js`, `migrations/*.sql`, `server.js` schema bootstrap, `shared/*.js` | Server |
| Edge deployment | `worker.js`, `wrangler.jsonc`, `public/_headers`, `public/_redirects`, `.github/workflows/ci.yml` | Cloudflare |
| Local preview server | `server.js`, `scripts/seed-demo.js` | Localhost/tester (inferred) |

## Entry points and who can reach them
- Anyone on the internet: client pages, `GET /api/public` (settings minus `bankDetails` and `auth_*`), availability, `POST /api/bookings` (rate limited), `/api/auth`, `/api/setup` (needs setup key, only before a password exists), `/api/login` (rate limited per IP or trusted device).
- Holder of a bearer token: booking status and change requests (`/api/booking/:token`, 48-hex), invoice view (`/api/invoice/:token`), calendar feed (`/api/calendar/:token.ics`, 48-hex, timing-safe compare).
- Owner session (`atelier_session` cookie, HttpOnly, SameSite=Lax, 7 days, SHA-256 hashed in `sessions`): all Studio API.
- Tester session (server.js only, 2 h): same Studio API except calendar token management.

## Assets
- Client PII: names, phone numbers, emails, home/makeup addresses, Google Maps links, notes.
- Owner account: password hash (scrypt, peppered HMAC on edge), sessions, setup key, pepper.
- Financial integrity: invoices, recorded payments, bank details shown on invoices (clients transfer money to them).
- Schedule integrity: confirmed bookings and availability.
- Calendar feed token (exposes all confirmed bookings).

## Attacker profiles (inferred)
- Anonymous internet user: booking spam, enumeration of tokens, injection via booking fields, brute force of login/setup.
- Holder of one leaked bearer link: should see only that record.
- Malicious booking content shown to the owner in Studio (stored XSS / WhatsApp message injection).
- Cross-site attacker targeting the owner's browser (CSRF; mitigated by origin check + SameSite=Lax).

## Existing controls
- Parameterized SQL throughout; `express.json` 32 kb limit; field length caps.
- Origin check on non-GET `/api` requests; Helmet CSP (`script-src 'self'`), `_headers` CSP, `no-referrer`, `nosniff`.
- Rate limiting on setup, login, tester login, bookings, change requests.
- Setup key compared by SHA-256 + `timingSafeEqual`; setup refused once a password exists.
- Anonymous requests never hold slots; confirmation rechecks availability atomically.
- Public invoice endpoint excludes client contact details; bank details hidden for cancelled bookings.

## Out of scope / accepted risk
- None confirmed by the user yet.
- Documented in README (author's design, not yet confirmed as accepted): invoice, booking status and calendar links are bearer links; anyone with the URL can view that record.

## Open questions
1. Is `server.js` (and its tester login) ever internet-reachable, or is the Worker the only public deployment?
2. Which assets matter most (client PII, owner account, invoice/bank integrity)?
3. Is the bearer-link design accepted risk?
4. Should tester sessions have full Studio write access?
5. Tag kinds wanted beyond Component.
