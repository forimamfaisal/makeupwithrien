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

Run `npm test` for unit, API integration and browser regression tests with isolated test data. The existing SQLite preview (`npm start` plus optional Vite hot reload with `npm run dev`) is retained for the isolated tester workflow in [TESTING.md](TESTING.md), not public hosting. To manually initialize a fresh SQLite preview instead, generate its private setup key with `DATA_DIR=/absolute/persistent/studio-data node scripts/create-owner-key.js` and remove the plaintext key file after setup.

## Lint

Run `npm run lint` to check that Oxlint and the shadcn plugin load. No lint rules are enabled. To opt into a rule, add it under `rules` in [`.oxlintrc.json`](.oxlintrc.json). See the [available rules](https://github.com/shadcn-ui/lint/blob/main/README.md#rules) and [configuration examples](https://github.com/shadcn-ui/lint/blob/main/docs/design-systems.md). The site uses plain CSS rather than Tailwind, so check each rule's requirements before enabling it.

## Frontend components

The app uses React with Vite. Existing components and styles live in `src/`, with reusable UI ports in `src/components/ui/`. Keeping those ports together is useful because shadcn's generated UI imports conventionally resolve to `@/components/ui`. Vite compiles the TSX ports in that folder, but the app does not use TypeScript checking, Tailwind CSS or the shadcn component generator.

To use the original shadcn templates in a separate Vite setup, install TypeScript and React types (`npm install -D typescript @types/react @types/react-dom`), create a `tsconfig.json` with JSX support and map `@/*` to `src/*` in TypeScript and Vite. Install `tailwindcss` and `@tailwindcss/vite`, add the Tailwind Vite plugin and put `@import "tailwindcss";` in the CSS entry. Then run `npx shadcn@latest init` and choose `@/components/ui` for the UI alias. The Motion components in this app use the existing local CSS and Kubai icons instead.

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
[`TESTING.md`](TESTING.md), with the API on the port expected by Vite's proxy.
Vite has no development CSP configured; production CSP headers remain unchanged.
Live mode was configured, not started or browser-tested, during init.

Keep the skill, `PRODUCT.md`, `DESIGN.md`, and shared Impeccable configuration
tracked, including `.impeccable/design.json` and `.impeccable/surfaces/`. If a
later command creates `.impeccable/critique/ignore.md`, track that too.
The scoped ignore rules exclude local overrides, screenshots, and runtime state;
do not blanket-ignore `.impeccable/`.

## Deploy on the Cloudflare free plan

1. Use a Cloudflare account with a `workers.dev` subdomain enabled. Authenticate Wrangler with `npx wrangler login`, or set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the environment (Workers Scripts Edit and D1 Edit permissions).
2. This repository is configured to use the existing `makeup-with-rien` D1 database. If deploying to a different account, create a new database once and set its `database_id` in `wrangler.jsonc`:

   ```sh
   npx wrangler d1 create makeup-with-rien
   ```

3. Apply the migration to D1, build the site, and deploy the Worker:

   ```sh
   npx wrangler d1 migrations apply makeup-with-rien --remote
   npm run build
   npx wrangler deploy
   ```

4. Store the password pepper (generate only once and keep a secure backup) and the owner's key as Cloudflare Worker secrets. Paste the key at Wrangler's prompt; never put it in the config, a command argument, or a committed file. Until both secrets are set, Studio setup fails closed.

   ```sh
   openssl rand -hex 32 | npx wrangler secret put STUDIO_PASSWORD_PEPPER
   npx wrangler secret put RIEN_OWNER_SETUP_KEY
   ```

5. Open the `https://byriendiaa.<account-subdomain>.workers.dev` URL printed by Wrangler. Verify the client site without logging in. Have the owner open `/studio` and use the setup key to choose a password. Once the owner has signed in, the key cannot reset or replace that password and can be removed with `npx wrangler secret delete RIEN_OWNER_SETUP_KEY`. Keep the pepper; removing or changing it invalidates the password.

### Move the existing production address

Do not run the cutover commands until Faisal approves. To prepare, build and dry-run both Workers:

```sh
npm run build
npx wrangler deploy --config wrangler.jsonc --dry-run
npx wrangler deploy --config redirect/wrangler.jsonc --dry-run
```

Rename the existing Worker in place; do not deploy a new app Worker under the new name. Cloudflare's [Workers API changelog](https://developers.cloudflare.com/changelog/post/2025-09-03-new-workers-api/) describes renaming without recreation: the Worker keeps its UUID, and its version holds the code and bindings, including [secrets](https://developers.cloudflare.com/workers/configuration/secrets/). The [`workers.dev` route](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) follows the new Worker name; the old address will be unavailable between the rename and the redirect deployment. Wrangler has no in-place rename command, and changing `name` in its config only changes the deployment target.

After approval, run the following from the repository root with credentials for the existing Cloudflare account:

1. Build with `npm run build`, confirm `byriendiaa` is not already used, and record the current app version ID from `npx wrangler deployments list --config redirect/wrangler.jsonc` for rollback.
2. In Cloudflare Workers & Pages, open `makeup-with-rien` and change **Settings > Name** to `byriendiaa`. If the dashboard does not offer the rename, use the documented [Edit Worker beta API](https://developers.cloudflare.com/api/resources/workers/subresources/beta/subresources/workers/methods/edit/): send `PATCH /accounts/{account_id}/workers/workers/{worker_id}` for the existing app Worker with only `{"name":"byriendiaa"}`. Do not delete or recreate the app Worker.
3. Before deploying, confirm the renamed Worker's active version and bindings are intact, and that `npx wrangler secret list --config wrangler.jsonc` shows `STUDIO_PASSWORD_PEPPER`. An initialized Studio does not need `RIEN_OWNER_SETUP_KEY`; its absence is not a reason to roll back. Verify the owner can sign in with the existing password on the new host. If a required check fails, stop and roll back the rename; do not copy, replace, or rotate secrets.
4. Deploy the repo to the renamed Worker. [Wrangler preserves existing secrets on deploy](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy). The D1 binding is unchanged; do not run migrations or create a database for the move.

   ```sh
   npx wrangler deploy --config wrangler.jsonc
   ```

   At `https://byriendiaa.forimamfaisal.workers.dev`, check the homepage and booking catalog, recheck Studio sign-in, and verify an authorized existing invoice link in private. Do not paste real bearer links into logs or the PR. On the new host, Studio needs a fresh sign-in and browser-local history and preferences do not carry over.
5. Only once the app is verified, deploy the redirect Worker under the freed `makeup-with-rien` name:

   ```sh
   npx wrangler deploy --config redirect/wrangler.jsonc
   curl -sSI 'https://makeup-with-rien.forimamfaisal.workers.dev/invoice/example?lang=id'
   ```

   Check for HTTP 301 and `Location: https://byriendiaa.forimamfaisal.workers.dev/invoice/example?lang=id`. Check the old homepage and follow an authorized existing invoice link privately. Existing Studio tabs should reload on the new URL before submitting changes.

To roll back, first free the old name if the redirect was deployed: confirm `makeup-with-rien` is the redirect Worker, then delete **only** that Worker with `npx wrangler delete makeup-with-rien --config redirect/wrangler.jsonc`. Rename the existing app Worker from `byriendiaa` back to `makeup-with-rien` using the same dashboard or API procedure. If the app deployment itself needs reverting, restore the version recorded in step 1 with `npx wrangler rollback <previous-app-version-id> --config redirect/wrangler.jsonc`. Verify the old homepage and Studio sign-in again. Leave D1 and the app secrets intact.

Once the original address serves the app again, deploy the redirect in reverse so invoice and calendar links shared on `byriendiaa` still work:

```sh
npx wrangler deploy --config redirect/wrangler.jsonc --name byriendiaa --var REDIRECT_HOST:makeup-with-rien.forimamfaisal.workers.dev
curl -sSI 'https://byriendiaa.forimamfaisal.workers.dev/invoice/example?lang=id'
```

Check for HTTP 301 and `Location: https://makeup-with-rien.forimamfaisal.workers.dev/invoice/example?lang=id`. Before attempting the cutover again, confirm `byriendiaa` is the reverse redirect Worker and delete only that Worker to free the name.

### Switching an existing D1 studio to Jakarta time

The timezone migration changes the old `Asia/Makassar` setting to `Asia/Jakarta` (WIB). Other timezones and all booking and invoice rows stay unchanged. Bookings store a date and clock time, not a UTC instant: a stored 10:00 is still displayed as 10:00, but it now means 03:00 UTC instead of 02:00 UTC.

Before applying the migration, check pending and confirmed appointments with Rien. If 10:00 WITA was agreed, the equivalent is 09:00 WIB; reconcile those appointments with the client rather than shifting every booking. Previously sent WhatsApp messages and events already saved in Google Calendar do not update automatically.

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
- Studio can enter WhatsApp bookings directly, edit their location, confirm, invoice, record deposits and open a WhatsApp reminder containing the date, time, address and on-the-day checklist. Overview lists all confirmed appointments for tomorrow in the Studio time zone with one-tap reminder drafts. Sending remains manual; there is no automated reminder service.
- New studios default to 04:00–20:00 daily in Asia/Jakarta (WIB). Hours, days off, booking gap, services and payment details remain editable. The receipt and pending status page tell clients to wait for Rien to check availability and send the final price and separate transport quote before paying. Terms require a 50% deposit before confirmation and full payment for bookings inside seven days; the owner checks receipt before manually confirming. Linked invoices default to H-7 (today when inside seven days), and the editable invoice total and description can include transport. Cancelled or expired requests tell clients not to pay.
- Standard makeup duration is two hours per person. Solo retouch packages conservatively reserve up to five hours including the three-hour retouch window; the owner can change service durations. Group retouch schedules require a separate studio quote.
- Confirmed and completed bookings count toward availability; pending requests never hold slots. Confirmation rechecks current availability and atomically rejects overlap; competing requests require the owner to contact clients. Pending requests older than 24 hours are cancelled on the next API request. Cancellations release any held time. Cancelled and completed bookings cannot be reopened.
- Private owner login with salted scrypt password hashing, HTTP-only session cookies, rate-limited authentication, and origin checks on write requests.
- Booking confirmation, cancellation, completion, and invoice creation.
- In **Studio → Bookings**, create a private **Live booking calendar** link and subscribe in Google Calendar, or copy the URL into **Other calendars → From URL**. The feed updates as bookings change or are cancelled; Google controls how often it refreshes. Keep the URL private, and if it is exposed, regenerate it and re-subscribe. Existing one-off events added with **Add to Google Calendar** still do not update.
- Invoice creation, deposits, additional payment recording with dates, booking-level DP and balance tracking, share links, and printable PDF-friendly invoice pages.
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

Hero portrait and designed pricelists: supplied by Rien. Fonts (Bodoni Moda and Hanken Grotesk) are served locally; no external font download is required. Icons: Lucide. App icon: original SVG.
