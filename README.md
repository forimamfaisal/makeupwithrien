# Makeup with Rien

A mobile-friendly first version of a makeup artist booking and studio-management app.

## Run

Requires Node.js 24 or later (uses built-in `node:sqlite`).

```sh
npm ci
npm run build
DATA_DIR=/absolute/persistent/studio-data PORT=3000 npm start
```

Open `/` for the login-free client service menu and booking flow. Open `/studio` to create the initial owner password using the one-time setup key, then manage the business. Setup fails closed without a valid key and stops accepting any setup key after the password is set. The default preview is behind Devin organization authentication.

For development, start `npm start` for the API and `npm run dev` for Vite. Run `npm test` for API integration tests with an isolated temporary database.

## First setup

1. Before first setup, run `DATA_DIR=/absolute/persistent/studio-data node scripts/create-owner-key.js`. Read the private `owner-setup.key` in that directory, open `/studio`, and enter the key with your new password. Store the key securely and remove its plaintext file afterward; never commit it or put it in a URL. The server uses only the SHA-256 hash in `owner-setup.hash`. The managed preview's key is already provisioned separately.
2. Set the business name, contact number, timezone, working hours, bank details, and currency in Settings.
3. Replace the sample services and prices for **Makeup with Rien**; default prices are examples in IDR, and the timezone defaults to Asia/Makassar.
4. Remove or replace the sample-prices notice once pricing is ready.
5. Test a booking, confirm it, then create an invoice from it.

The currency locks after the first booking or financial record to avoid mixing currencies in income totals. Changing a service does not change existing bookings. Changing bank details does not change existing invoices.

## Included

- Service catalog, categories, editable prices and durations.
- Live availability in the studio timezone, 30-minute start increments, 90-day booking window, weekly hours, and blocked dates.
- Client requests with name, phone, email, notes, a booking reference and a private status link. Recent links are kept on the same device; no public lookup by name or reference is provided. Clients contact the studio to correct/cancel a request.
- Rien’s 22 editable package variants use the supplied pricelists, with burgundy/olive/champagne glass styling and her own bridal photograph. Designed PDFs are available on the client page; the unfinished Additional clause is omitted from the published terms pages. Source attachments are unchanged.
- Client requests for 2–4 people in the same two-hour package reserve a consecutive two-hour block per person only after owner confirmation. A ready-by deadline filters starts and the total is per-person price × headcount. Public 5+ and retouch/custom-duration groups go to WhatsApp for an exact quote. Studio intake supports exact groups up to eight; there are no parallel artists.
- Studio can enter WhatsApp bookings directly, edit their location, confirm, invoice, record deposits and open a WhatsApp reminder containing the date, time, address and on-the-day checklist. Sending remains manual; there is no automated reminder service.
- New studios default to 04:00–20:00 daily in Asia/Makassar. Hours, days off, booking gap, services and payment details remain editable. Linked invoices default to H-7 (today when inside seven days). Terms require 50% DP before confirmation and full payment for bookings inside seven days; the owner checks receipt before manually confirming. Transport is calculated manually and can be included in the editable invoice total and description.
- Standard makeup duration is two hours per person. Solo retouch packages conservatively reserve up to five hours including the three-hour retouch window; the owner can change service durations. Group retouch schedules require a separate studio quote.
- Only owner-confirmed appointments reserve calendar time. Anonymous requests never hold slots, preventing fake requests from blocking availability. Confirmation rechecks current availability and atomically rejects overlap; competing requests require the owner to contact clients. Unconfirmed requests expire after 24 hours. Cancellations reopen availability. Completed bookings cannot be reopened.
- Private owner login with salted scrypt password hashing, HTTP-only session cookies, rate-limited authentication, and origin checks on write requests.
- Booking confirmation, cancellation, completion, and invoice creation.
- One-tap **Add to Google Calendar** on confirmed bookings. This opens a prefilled event for the owner to save. It is not two-way synchronization; subsequent changes and cancellations do not update Google Calendar.
- Invoice creation, deposits, additional payment recording with dates, booking-level DP and balance tracking, share links, and printable PDF-friendly invoice pages.
- Product, transport, equipment, and other expenses, monthly income and estimated profit, and payment / expense CSV export. Expense entries can be edited. Incorrect payments can be voided with a reason and re-entered, retaining an audit history; this is not a refund feature.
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

Hero portrait: [Unsplash](https://unsplash.com/photos/5cebf100ffc2), downloaded from `images.unsplash.com/photo-1487412947147-5cebf100ffc2`. Typography uses local system fallbacks (no render-blocking external font requests). Icons: Lucide. App icon: original SVG.
