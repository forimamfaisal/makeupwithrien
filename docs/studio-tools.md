# Studio tools

Follow the [upgrade and backup checks](deploy.md#backup-checks-before-a-studio-upgrade)
and apply all pending migrations in order before releasing the Worker.
Local Node previews apply the Studio migrations automatically.
Use an isolated `DATA_DIR` and synthetic bookings.
Use an owner login to test: temporary testers cannot access client profiles,
inventory, templates, the private photo library or publication controls.

## Daily work

- Open Search with Cmd/Ctrl + K. Open Quick actions from the sidebar or the
  plus button in the phone header. Appearance defaults to System and follows
  changes while Studio is open. Choose Light or Black Cherry to override it,
  or select System to resume following the device. Existing choices are kept.
  Appearance and sidebar width are per device; the greeting, visible Today
  sections and planning times are shared.
- On desktop, collapse individual groups or switch to the icon rail.
  On a phone, Today, Bookings, Calendar and Invoices stay in the bottom bar.
  More contains the remaining sections, the public booking page and Sign out.
  Today flags paid bookings that still need an availability check. Open
  notifications to review transfers, balances and missing Bukti Potong.
- Day and Week show preparation and travel estimates. They do not reserve
  slots. The existing Studio buffer still governs availability. Drag between
  days or use Move to review a new date and time. Confirmation shifts any
  ready-by deadline by the same interval and can shorten an unpaid invoice
  deadline. A pending change request must be reviewed first.
- Clients suggests matches by email or normalised phone number. Verify the
  person and select their bookings. Unlinked bookings never contribute to
  a profile's spending or returning-client count. Never put sensitivities
  in ordinary notes. Get consent before recording sensitivities or photos.
- In Messages, select a booking, language and template. Save template changes
  before switching language or message. WhatsApp opens a draft only.
- In Kit, prices are per unit. Record purchase opens the regular expense
  form for review. Saving a product never changes the ledger. Reset the
  reusable packing list between appointments.
- Insights groups cash by payment or expense date, unpaid balances by
  invoice issue date and bookings by appointment date. Expected collections
  are remaining amounts, not additional revenue on top of invoices.

## Smart Paste

Open Quick actions > Smart Paste, or Bookings > Paste from WhatsApp. Paste
one conversation at a time (up to 20,000 characters). Auto detect suggests
a workflow. Use Edit pasted chat and Import as to change it. Parsing runs in
the tab, without a remote AI service. Leaving the workspace discards the
draft. Check every field before saving, especially text shown to the client.

- New booking: check the date, package, people, finish time and location.
  A possible match lets you switch to an update. Prepare WhatsApp reply
  lists missing details. Append a reply to update the draft without losing
  manual edits. The existing one-package group rules still apply.
- Update booking: compare the proposed values with the selected appointment.
  Only checked fields change. Move the date separately to check availability.
  Cancellation requests open the existing booking for owner review, without
  cancelling anything from the import screen.
- Client profile: check possible matches before creating a record. Phone and
  email matches require selecting the existing profile or correcting the
  contact details. Link appointments and manage consent in Client Book.
- Brand or collaboration: save or update a Brand Book profile, or continue
  straight to the invoice builder. Use one priced line per deliverable, e.g.
  `2x Story @Rp500.000`. Confirm unit prices, taxes, shoot time and due date.
  The system does not infer when a company received its invoice.
- Personal invoice: check for an existing invoice first. A linked booking
  uses the stored booking price. A standalone draft can use pasted fees.
- Payment: choose the invoice and verify the credit in the bank statement.
  This records a payment, not a message. Pending proof requires separate review.
- Expenses: list one cost per line, e.g. `Grab 85rb` or `Assistant 300rb`.
  Check the shared date and edit or remove individual entries. Save up to 50
  together. Link them to an invoice for billed margin and cash after costs
  under Private records. Removing the booking never removes the expenses.

Smart Paste recognises rupiah amounts. Other currencies require manual input.
Ambiguous chat details may need correction. Never paste login codes or
private links. No WhatsApp message is sent automatically.

## Invoices and transfers

1. Agree the price outside Studio. In Invoices, start from a booking without
   an invoice, a Client Book profile or a new client. Only the booking option
   links the invoice to a slot. Add extras, quantities, transport and a fixed
   discount. Review the preview before issuing. Kolaborasi keeps its own
   payment terms and PPh 21 calculation.
2. Choose a 50% deposit or full payment. At H-7 or closer, request the entire
   balance. Enter an initial payment only after checking the bank statement.
   Share the private link through a WhatsApp draft. Anyone with the link can
   see the invoice and download documents, so check the recipient first.
3. Clients can upload a JPEG, PNG or WebP image, amount and date. The browser
   converts the image to WebP under 900 KiB. Browsers without native WebP
   export load a local WebAssembly encoder on demand in a separate worker.
   The original file stays on the device. D1 stores one pending image per
   invoice, separate from the photo library. Only the owner can retrieve it.
   The upload does not change the balance. Check the bank statement for the
   amount, date and possible duplicates before verifying. Decline a mismatch
   and contact the client to request another upload. Review removes the image.
   Review the transfer before cancelling or deleting its booking or invoice.
   Correcting an earlier payment invalidates proof against the old balance.
4. After a qualifying payment, Studio checks availability again. If the slot
   is unavailable, the payment stays on record. Contact the client before
   confirming another time. Pending bookings do not expire during proof
   review or while a payment is recorded. Declining an unpaid proof gives
   the client another 24 hours. Only the owner can confirm below the
   threshold, with a reason. Record the balance on the same invoice.
5. Documents generates A4 PDFs on demand from the invoice, current appointment
   and active ledger entries. Each active payment has a receipt number.
   Voiding an entry removes its receipt from the link. These are not immutable
   file versions: upload the exact issued PDF in **Private records → PDF
   archive**. This also accepts contracts, PO, BAST and tax documents, up
   to 30 PDFs per invoice, each up to 1,500 KiB. Owner access only.
   Archived files prevent deletion of the invoice and linked booking.
   The direct PDF download omits the private link. For browser printing,
   disable headers and footers.

### Company invoices and receipts

Under **Brands**, save issuer details and a billing profile for each
company. Selecting a profile copies its fields to a new invoice. Changes
to the profile do not revise past invoices. Bank details come from Settings.
Contract / SPK, service period and BAST references are visible to the client.
IDR documents in Indonesian spell out the invoice or receipt amount.
With a signatory named, the owner can add a PNG to downloads on this device.
This is not a certified electronic signature. The image is not uploaded
separately, but an archived signed PDF contains it.

In **Invoices → New invoice → Kolaborasi**, enter the legal names, addresses
and PO. Enable **NPWP, PPN & tax documents** to enter either NPWP, the DPP
and PPN, or the number and issue date of a Faktur Pajak or Bukti Potong.
Use fees before PPN. Studio adds the PPN amount you enter, then subtracts
the existing PPh 21 calculation or an agreed deduction. DPP is informational.
Studio does not determine whether tax applies or issue official tax documents.

Studio owner PDFs include full NPWPs. Choose English or Bahasa Indonesia in
Documents and send the PDF only to the intended finance contact. The private
link, its downloads and tester sessions show only the last four NPWP digits.
Tax document references and dates are visible on the link. After payment,
use **Faktur Pajak & Bukti Potong** in invoice details to update references
without changing amounts, payments or earlier downloads.

### After payment

On a confirmed booking's invoice link, the client can download a calendar
copy and read the package guide from **Settings → Client preparation
guides**. Calendar copies do not sync. Do not include private notes in guides.

For a paid-in-full invoice or a cancelled booking, **Private records →
Record a refund** logs an outgoing transfer already made. It does not
initiate a transfer, change the original receipt or reopen the balance.
Check the amount, date and reason first. Once recorded, refunds lock
corrections and deletion. The link shows only the refunded total.
Activity shows booking and payment changes and previous billing details
from migration 0022 onward, not an immutable backup. Before deploying,
back up D1 and private files, verify restore on an isolated copy and apply
all migrations through 0025 before switching the Worker.

## Photos and publishing

The browser resizes JPEG, WebP or PNG input and re-encodes a still WebP
(long edge up to 2,048 pixels, below 900 KiB). Uploads are immediately
private, even if the edit is later abandoned. Delete unused originals in
Portfolio after unlinking them. Removing consent clears profile references
but does not itself erase the original. Removing a published portrait requires
saving and publishing the revised collection before deleting its original.

Only portfolio-purpose uploads can be placed in the collection. Confirm
permission for each look, including both photos of any pair. Save a draft
before publishing. The previews show the collection and cover crop, not a
full site simulation. Publication adds the collection to the supplied
gallery and optionally changes the first hero slide. Publish an empty
collection to restore the original arrangement.

By default the image bytes use SQLite/D1. To store new uploads in R2, bind
a **private** bucket as `STUDIO_PHOTOS` on the Worker. Do not expose the
bucket via a public URL. Existing database photos remain readable. Keep the
binding for the lifetime of any R2-backed photos. Back up both stores.
Photo requests check owner access or current publication on each request.

Document writes are revision-checked, with a 512 KiB request limit per
collection and up to 60 published looks. If another tab saves first, reload
and review its changes before reapplying edits. Separate large collections
into paginated records before outgrowing these limits.
