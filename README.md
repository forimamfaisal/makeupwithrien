# Atelier Beauty

A mobile-friendly first version of a makeup artist booking and studio-management app.

## Run

Requires Node.js 24 or later (uses built-in `node:sqlite`).

```sh
npm ci
npm run build
DATA_DIR=/absolute/persistent/studio-data PORT=3000 npm start
```

Open `/` for the client service menu and booking flow. Open `/studio` to create the initial owner password, then manage the business. Initial setup is available only until the first password is set; set it before any public launch. The default deployment is behind Devin organization authentication.

For development, start `npm start` for the API and `npm run dev` for Vite. Run `npm test` for API integration tests with an isolated temporary database.

## First setup

1. Create your private studio password and save it securely.
2. Set the business name, contact number, timezone, working hours, bank details, and currency in Settings.
3. Replace the sample services and prices. The temporary brand is **Atelier Beauty**; default prices are examples in IDR, and the timezone defaults to Asia/Makassar.
4. Remove or replace the sample-prices notice once pricing is ready.
5. Test a booking, confirm it, then create an invoice from it.

The currency locks after the first booking or financial record to avoid mixing currencies in income totals. Changing a service does not change existing bookings. Changing bank details does not change existing invoices.

## Included

- Service catalog, categories, editable prices and durations.
- Live availability in the studio timezone, 30-minute start increments, 90-day booking window, weekly hours, and blocked dates.
- Client requests with name, phone, email, notes, and a booking reference.
- Conflict prevention across all services, including pending requests. Unconfirmed requests expire after 24 hours and release their slots; cancellations reopen availability. Completed bookings cannot be reopened.
- Private owner login with salted scrypt password hashing, HTTP-only session cookies, rate-limited authentication, and origin checks on write requests.
- Booking confirmation, cancellation, completion, and invoice creation.
- One-tap **Add to Google Calendar** on confirmed bookings. This opens a prefilled event for the owner to save. It is not two-way synchronization; subsequent changes and cancellations do not update Google Calendar.
- Invoice creation, deposits, additional payment recording with dates, booking-level DP and balance tracking, share links, and printable PDF-friendly invoice pages.
- Product, transport, equipment, and other expenses, monthly income and estimated profit, and payment / expense CSV export.
- **Open in WhatsApp** with client, invoice items, total, recorded payments, due date, bank details, and the invoice link. The owner still taps Send inside WhatsApp. The app records when WhatsApp is opened; it cannot confirm that a message was sent, delivered, or read.
- Optional client-side **Notify studio on WhatsApp** after a booking request, using the studio WhatsApp number in Settings. This is not an automatic notification.
- Home-screen manifest and PNG icons. No service worker or offline capability.

## Data and hosting

SQLite is stored in `DATA_DIR`, outside the build directory; default is `../../atelier-data` relative to the project. Keep this directory on a persistent disk. Back up `studio.sqlite` with SQLite's online backup API or stop the process and copy the database along with its WAL files. Do not commit the database, credentials, or session cookies.

Invoices are accessible by unguessable bearer links. Anyone who has a link can see that invoice, so share only with the intended recipient. The public endpoint excludes client contact details. Client service and booking endpoints do not expose the owner workspace.

**Devin App URLs require organization access.** This deployment is a private first-version preview for the owner, not a public customer launch. Client booking and invoice links need public hosting before being sent to customers outside the organization. A persistent Node host with a durable disk is the simplest fit for this SQLite version; serverless hosting requires moving the database to a managed service.

Public hosting must terminate HTTPS at a trusted reverse proxy and prevent direct external access to Node's HTTP port. Direct HTTP is for localhost development only; never send studio passwords or session cookies over an unencrypted network. Initialize the owner account before allowing other visitors.

Payments are manually recorded; no money is collected in the app. Monthly income uses the recorded payment date and expenses use their expense date. The initial deposit on a new invoice uses its invoice date. Estimated profit is received payments minus recorded expenses; it excludes unrecorded costs and taxes and is not a tax report. The first version does not include automated WhatsApp notifications, two-way calendar synchronization, password recovery email, or public customer accounts.

## Assets

Hero portrait: [Unsplash](https://unsplash.com/photos/5cebf100ffc2), downloaded from `images.unsplash.com/photo-1487412947147-5cebf100ffc2`. Fonts: DM Sans and DM Serif Display from Google Fonts with system fallbacks. Icons: Lucide. App icon: original SVG.
