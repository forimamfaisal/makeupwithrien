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

## Lint

Run `npm run lint` to check correctness with Oxlint. [`.oxlintrc.json`](.oxlintrc.json) excludes the generated silk engine and vendored Impeccable scripts.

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
- New studios default to 04:00–20:00 daily in Asia/Jakarta (WIB). Hours, days off, booking gap, services and payment details remain editable. The receipt and pending status page tell clients to wait for Rien to check availability and send the final price and separate transport quote before paying. Terms require a 50% deposit before confirmation and full payment for bookings inside seven days; the owner checks receipt before manually confirming. Linked invoices default to H-7 (today when inside seven days), and the editable invoice total and description can include transport. Cancelled or expired requests tell clients not to pay.
- Standard makeup duration is two hours per person. Solo retouch packages conservatively reserve up to five hours including the three-hour retouch window; the owner can change service durations. Group retouch schedules require a separate studio quote.
- Confirmed and completed bookings count toward availability; pending requests never hold slots. Confirmation rechecks current availability and atomically rejects overlap; competing requests require the owner to contact clients. Pending requests older than 24 hours are cancelled on the next API request. Cancellations release any held time. Cancelled and completed bookings cannot be reopened.
- Private owner login with salted scrypt password hashing, HTTP-only session cookies, rate-limited authentication, and origin checks on write requests.
- Booking confirmation, cancellation, completion, and invoice creation.
- In **Studio → Bookings**, create a private **Live booking calendar** link and subscribe in Google Calendar, or copy the URL into **Other calendars → From URL**. The feed updates as bookings change or are cancelled; Google controls how often it refreshes. Keep the URL private, and if it is exposed, regenerate it and re-subscribe. Existing one-off events added with **Add to Google Calendar** still do not update.
- Invoice creation, deposits, additional payment recording with dates, booking-level DP and balance tracking, share links, and printable PDF-friendly invoice pages.
- **Studio → Invoices → New invoice → Kolaborasi** bills a company or agency for a brand campaign. Use one package description or **+ Tambah item** for separately priced work. Enter the agreed due date and only add a deduction if agreed. Billing details, including the optional PIC, address and PO, appear on the shared invoice.
- Under **Billing details & PO**, enter **Issuer address** to print an address below **Issued by** for this invoice only. Leave it blank to share only the issuer name.
- **Payment terms** prints the agreed wording as entered, without changing the fee or applying tax. Leave it blank to omit the section.
- Shoot reservations use Studio availability and the booking gap without creating a booking, a second invoice, or a Google event. Change or release the time from invoice details. Posting deadlines appear in Today without reserving time. Neither date appears on the shared invoice.
- For invoices without a booking, the owner can open **Studio → Invoices**, choose **Cancel invoice** and confirm. A partial or full payment blocks cancellation. No money is refunded and payment history stays intact. Cancelled invoices remain under **Cancelled** and existing client links show a notice instead of payment instructions. **Invoice Kolaborasi** keeps the shoot and posting deadline unless you check the release option. Manage booking-linked invoices through the booking.
- Product, transport, equipment, and other expenses, monthly income and estimated profit, and payment / expense CSV export. Expense entries can be edited. Incorrect payments can be voided with a reason and re-entered, retaining an audit history; this is not a refund feature.
- **Open in WhatsApp** with client, invoice items, total, recorded payments, due date, bank details, and the invoice link. The owner still taps Send inside WhatsApp. The app records when WhatsApp is opened; it cannot confirm that a message was sent, delivered, or read.
- The booking receipt offers **Send the details on WhatsApp (optional)** when the studio has a valid WhatsApp number in Settings. It opens a draft, not an automatic notification.
- Home-screen manifest and PNG icons. No service worker or offline capability.

## Data and hosting

D1 stores settings, bookings, invoices, payments, expenses, and Studio sessions. The initial migration seeds Rien's packages and Studio defaults; it does not import private SQLite preview data. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) has a seven-day restore window on the free plan. Do not commit databases, credentials, or session cookies.

Catalog upgrades belong in new D1 migrations, not edits to the initial seed. Leave existing settings and customized packages unchanged; use `INSERT OR IGNORE` for missing setting defaults. The one-time byriendiaa name migration updates only the former default names, Makeup with Rien and Atelier Beauty, in D1 and the Node preview.

Invoices are accessible by unguessable bearer links. Anyone who has a link can see that invoice, so share only with the intended recipient. The public endpoint excludes client contact details. Client service and booking endpoints do not expose the owner workspace.

The Worker does not require Cloudflare or Devin authentication for client pages. The Studio API requires the owner's password session. Temporary tester login is not enabled on the Worker.

Cloudflare provides HTTPS for the Worker deployment. The Node HTTP preview is for localhost development and isolated testing only; do not expose its port publicly or send Studio credentials over an unencrypted network.

Payments are manually recorded; no money is collected in the app. Monthly income uses the recorded payment date and expenses use their expense date. The initial deposit on a new invoice uses its invoice date. Estimated profit is received payments minus recorded expenses; it excludes unrecorded costs and taxes and is not a tax report. The first version does not include automated WhatsApp notifications, two-way calendar synchronization, password recovery email, or public customer accounts.

## Assets

Hero portrait and designed pricelists: supplied by Rien. The site's Neue Montreal and Editorial New fonts are served locally. Icons: Lucide. App icon: original SVG.
