# byriendiaa

A mobile-friendly first version of a makeup artist booking and studio-management app.

See [Architecture](ARCHITECTURE.md) for diagrams of request routing, booking and change requests, and the booking and invoice data model.

## Run locally on Cloudflare Workers

Requires Node.js 24 or later.

```sh
npm ci
npx wrangler d1 migrations apply makeup-with-rien --local
npm run build
npx wrangler dev
```

Open the URL printed by Wrangler for the client service menu and booking flow. `/studio` requires the one-time owner setup key to set a password on first use and only the password after that. For manual local setup, define synthetic local-only values for `RIEN_OWNER_SETUP_KEY` and `STUDIO_PASSWORD_PEPPER` in the gitignored `.dev.vars`. Never use the deployment secrets for manual local development.

Run `npm test` for unit, API integration and browser regression tests with isolated test data. The existing SQLite preview (`npm start` plus optional Vite hot reload with `npm run dev`) is retained for the [isolated tester workflow](docs/testing.md), not public hosting. To manually initialize a fresh SQLite preview instead, generate its private setup key with `DATA_DIR=/absolute/persistent/studio-data node scripts/create-owner-key.js` and remove the plaintext key file after setup.

## Account authentication

Better Auth serves `/api/auth/*` on Express and Workers. React can import `authClient` from `lib/auth-client.ts` and call `signUp.email`, `signIn.email`, `useSession` or `signOut`. Accounts do **not** grant Studio access; the existing owner login and exact `GET /api/auth` endpoint are unchanged.

Set a random `BETTER_AUTH_SECRET` (generate with `openssl rand -base64 48`) in the ignored `.env` for the Node preview. Set `BETTER_AUTH_URL` to the public-facing origin if it differs from `http://localhost:3000`. Use the same `DATA_DIR` for `npx auth migrate` and `npm start`; both use `studio.sqlite`. For `wrangler dev`, set the secret and local `BETTER_AUTH_URL` in `.dev.vars` (for example `http://localhost:8787`) and run the local D1 migrations above.

Before enabling accounts in production, set a separate `BETTER_AUTH_SECRET` with `npx wrangler secret put BETTER_AUTH_SECRET`, verify `BETTER_AUTH_URL` in the Worker configuration and apply the checked-in D1 migrations per the deployment runbook. Google or GitHub sign-in is enabled only when the matching `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` or `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` pair is configured. Register `<BETTER_AUTH_URL>/api/auth/callback/google` or `/github` with the provider; keep the existing Studio Calendar callback registered separately.

## Lint

Run `npm run lint` to check correctness with Oxlint. [`.oxlintrc.json`](.oxlintrc.json) excludes vendored Impeccable scripts.

## Frontend components

The app uses React with Vite. Existing components and styles live in `src/`, with reusable UI ports in `src/components/ui/`. Keeping those ports together is useful because shadcn's generated UI imports conventionally resolve to `@/components/ui`. Vite compiles the TSX ports in that folder, but the app does not use TypeScript checking, Tailwind CSS or the shadcn component generator.

## Impeccable design skills

The project-local [Impeccable](https://impeccable.style/docs) skill for Devin
lives in [`.devin/skills/impeccable/`](.devin/skills/impeccable/SKILL.md).
It was installed with Impeccable 4.10.0 and includes the Apache-2.0
[license](.devin/skills/impeccable/LICENSE); its launcher uses engine 0.1.27.
This is agent tooling, not an application dependency or a deployed feature.

The product brief lives in [`PRODUCT.md`](PRODUCT.md), and the current lookbook
design system is documented in [`DESIGN.md`](DESIGN.md). Landing pages and
showcase surfaces default to code-first in
[`.impeccable/config.json`](.impeccable/config.json).

In a Devin chat for this repository, use `/impeccable init` to revisit the brief,
`/impeccable critique <target>` to review a surface, or `/impeccable polish <target>`
for a finishing pass. These are agent commands, not terminal commands. Reload
the coding tool if it has not discovered the new skill. Impeccable account
login is optional and is not required for this setup. Devin has no automatic
Impeccable edit hook; the skill directs agents to run its detector after UI edits.

To reinstall or refresh the project-local skill, run this from the project root
and review the generated diff before committing:

```sh
npx --yes impeccable@4.10.0 install --providers=devin --scope=project --yes
```

The [live configuration](.impeccable/live/config.json) covers both Vite HTML
entry points. Use live mode only against an isolated local preview following
[`docs/testing.md`](docs/testing.md), with the API on the port expected by Vite's proxy.
Vite has no development CSP configured; production CSP headers remain unchanged.
Live mode was configured, not started or browser-tested, during init.

Keep the skill, `PRODUCT.md`, `DESIGN.md`, and shared Impeccable configuration
tracked, including `.impeccable/design.json` and `.impeccable/surfaces/`. If a
later command creates `.impeccable/critique/ignore.md`, track that too.
The scoped ignore rules exclude local overrides, screenshots, and runtime state;
do not blanket-ignore `.impeccable/`.

## Deploy

See the [Cloudflare deployment runbook](docs/deploy.md) for first deployment, legacy-address cutover, rollback, and timezone migration.

## First setup

1. Use the one-time owner setup key to create a private studio password and save it securely.
2. Set the business name, contact number, timezone, working hours, bank details, and currency in Settings.
3. Review Rien’s supplied package prices and durations in Services; defaults use IDR and Asia/Jakarta (WIB).
4. Review booking terms, manual transport quotes, contact and payment details before sharing with clients.
5. Test a synthetic booking in a local environment, confirm it, then create an invoice from it.

The currency locks after the first booking or financial record to avoid mixing currencies in income totals. Changing a service does not change existing bookings. Changing bank details does not change existing invoices.

## Included

- Service catalog, categories, editable prices and durations.
- Live availability in the studio timezone, 30-minute start increments, a configurable booking gap (15 minutes by default), weekly hours, and blocked dates.
- Client requests include contact details, a makeup address or Google Maps link, and optional patokan (landmark) and notes. The receipt shows the booking reference and a **View booking status** link. Recent links are kept on the same device; no public lookup by name or reference is provided. For future pending or confirmed bookings, clients can request cancellation or rescheduling from the private status page. The booking changes only on Studio approval; clients contact the studio to correct other details.
- Rien’s 22 editable package variants use the supplied pricelists and her own photography in the lookbook design. The HTML pricelists show current package prices, retain the unfinished Additional clause from the supplied terms, and link to Rien’s original PDFs.
- A bride-led, four-look package gallery opens the homepage. Each look shows its lowest active package price and opens date selection, or links to the pricelist when no price is available. A separate swipeable portfolio shows eight portraits, and the service catalog uses the original pricelist covers. Portraits use local 480px and 853px WebP variants, with 1365px bridal options and mobile AVIF variants for the opening bridal portrait. The images reserve space before loading. The portfolio uses native scroll snapping, preserving touch momentum, vertical scrolling, keyboard access and pinch zoom without autoplay or scroll hijacking. With reduced motion, the opening gallery uses a short fade without movement.
- Client requests for 2–4 people in the same two-hour package reserve a consecutive two-hour block per person only after owner confirmation. A ready-by deadline filters starts; when it is too early for a group that could otherwise book that date, the form explains the constraint and suggests a later deadline or contacting Rien. The total is per-person price × headcount. Public 5+ and retouch/custom-duration groups go to WhatsApp for an exact quote. Studio intake supports exact groups up to eight; there are no parallel artists.
- Studio can enter WhatsApp bookings directly, edit their location, confirm, invoice, record deposits and open a WhatsApp reminder containing the date, time, address and on-the-day checklist. Overview lists all confirmed appointments for tomorrow in the Studio time zone with one-tap reminder drafts. WhatsApp sending remains manual; optional scheduled Studio push reminders are separate.
- New studios default to 04:00–20:00 daily in Asia/Jakarta (WIB). Hours, days off, booking gap, services and payment details remain editable. Rien agrees the price and transport before issuing an invoice. She can request a 50% deposit or full payment. From seven days before the appointment, the remaining balance is due in full. Recording enough verified payment triggers a fresh availability check. An unavailable appointment stays pending and the payment remains recorded. Rien can also confirm manually. Cancelled or expired requests tell clients not to pay.
- Standard makeup duration is two hours per person. Solo retouch packages conservatively reserve up to five hours including the three-hour retouch window; the owner can change service durations. Group retouch schedules require a separate studio quote.
- Confirmed and completed bookings count toward availability; pending requests never hold slots. Confirmation rechecks current availability and atomically rejects overlap. Only the owner can confirm below the required payment, with a recorded reason. Review any pending proof first. Requests expire on the next API request after 24 hours unless a payment is recorded or a transfer is under review. Declining an unpaid proof starts another 24-hour window. Cancellations release any held time. Cancelled and completed bookings cannot be reopened.
- Private owner login with salted scrypt password hashing, HTTP-only session cookies, rate-limited authentication, and origin checks on write requests.
- Booking confirmation, cancellation, completion, and invoice creation.
- In **Studio → Bookings**, create a private **Live booking calendar** link and subscribe in Google Calendar, or copy the URL into **Other calendars → From URL**. The feed updates as bookings change or are cancelled; Google controls how often it refreshes. Keep the URL private, and if it is exposed, regenerate it and re-subscribe. Existing one-off events added with **Add to Google Calendar** still do not update.
- [Studio invoicing](docs/studio-tools.md#invoices-and-transfers) includes itemised charges, a private transfer review queue, dated payment records and downloadable A4 invoices, receipts and booking confirmations.
- **Studio → Invoices → New invoice → Kolaborasi** bills a company or agency for a brand campaign. Use one package description or **+ Tambah item** for separately priced work. Enter the agreed due date and only add a deduction if agreed. Billing details, including the optional PIC, address and PO, appear on the shared invoice.
- Enter the agreed legal names under **Billed To** (company or agency) and **Billed By** (service provider). The latter defaults to the Studio business name. Both names and any addresses entered in **Billing details & PO** appear on the invoice and its receipts.
- **Payment terms** prints the agreed wording as entered, without changing the fee or applying tax. Leave it blank to omit the section.
- Shoot reservations use Studio availability and the booking gap without creating a booking, a second invoice, or a Google event. Change or release the time from invoice details. Posting deadlines appear in Today without reserving time. Neither date appears on the shared invoice.
- For invoices without a booking, the owner can open **Studio → Invoices**, choose **Cancel invoice** and confirm. A partial or full payment blocks cancellation. No money is refunded and payment history stays intact. Cancelled invoices remain under **Cancelled** and existing client links show a notice instead of payment instructions. **Invoice Kolaborasi** keeps the shoot and posting deadline unless you check the release option. Manage booking-linked invoices through the booking.
- Income exports monthly payments, refunds and expenses as CSV. A correction voids a mistaken entry with a reason. Record an actual outgoing refund separately in the invoice's private records. A refund locks payment corrections and deletion.
- **Open in WhatsApp** with client, invoice items, total, recorded payments, due date, bank details, and the invoice link. The owner still taps Send inside WhatsApp. The app records when WhatsApp is opened; it cannot confirm that a message was sent, delivered, or read.
- The booking receipt offers **Send the details on WhatsApp (optional)** when the studio has a valid WhatsApp number in Settings. It opens a draft, not an automatic notification.
- Home-screen manifest and PNG icons. No service worker or offline capability.

## Data and hosting

D1 stores settings, bookings, invoices, payments, expenses, and Studio sessions. The initial migration seeds Rien's packages and Studio defaults; it does not import private SQLite preview data. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) has a seven-day restore window on the free plan. Do not commit databases, credentials, or session cookies.

Catalog upgrades belong in new D1 migrations, not edits to the initial seed. Leave existing settings and customized packages unchanged; use `INSERT OR IGNORE` for missing setting defaults. The one-time byriendiaa name migration updates only the former default names, Makeup with Rien and Atelier Beauty, in D1 and the Node preview.

Invoices are accessible by unguessable bearer links. Anyone who has a link can see that invoice, so share only with the intended recipient. The public endpoint excludes client contact details. Client service and booking endpoints do not expose the owner workspace.

The Worker does not require Cloudflare or Devin authentication for client pages. The Studio API requires the owner's password session. Temporary tester login is not enabled on the Worker.

Cloudflare provides HTTPS for the Worker deployment. The Node HTTP preview is for localhost development and isolated testing only; do not expose its port publicly or send Studio credentials over an unencrypted network.

Payments are manually recorded; no money moves through the app. Net cash flow uses transaction dates and includes PPN; it is not profit. An initial deposit uses the invoice date. Insights separates billed fees, PPN and deductions by issue date. It is not a tax report. The app does not include automated WhatsApp notifications, two-way calendar synchronization, password recovery email or public customer accounts.

## Assets

Hero portrait and designed pricelists: supplied by Rien. The site's Neue Montreal and Editorial New fonts are served locally. Icons: Lucide. App icon: original SVG.
