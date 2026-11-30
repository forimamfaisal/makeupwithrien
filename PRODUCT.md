# byriendiaa

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Rien's clients use a mobile-friendly public site to explore makeup packages, check availability, and request studio or on-location appointments for weddings, graduations, engagements, and other occasions in South and Central Jakarta. Clients can ask Rien about other areas.
- Rien uses the private Studio workspace to manage services, availability, bookings, invoices, payments, expenses, and income.

## Product Purpose

Help clients request the right makeup appointment and give Rien one place to manage the work from request through confirmation, invoicing, and payment records. A submitted request is not a confirmed booking.

## Operating Context

- The public interface defaults to Indonesian and offers English. Studio uses English.
- The studio defaults to Asia/Jakarta (WIB) and IDR. Timezone, working hours, services, and payment details are configurable; currency locks after the first booking or financial record.
- Clients choose a package, date and time, provide contact details and a makeup address or Maps link, and receive a private booking-status link. A landmark and notes are optional.
- Rien checks availability and sends the final price and a separate transport quote before clients pay. She verifies the required deposit or full payment before manually confirming. WhatsApp bookings can also be entered directly in Studio.
- WhatsApp actions prepare drafts for a person to send. The private subscription calendar is read-only, and Google controls its refresh timing.

## Capabilities and Constraints

- This is an existing React/Vite web app deployed on Cloudflare Workers with D1. The Node/SQLite preview is for isolated local development and testing, not public hosting.
- There is one artist. Group appointments reserve consecutive time per person, never simultaneous appointments with parallel artists. Larger groups and retouch/custom-duration requests require a studio quote when the public flow cannot schedule them exactly.
- Pending requests do not hold slots. Confirmation rechecks availability; confirmed and completed appointments block their reserved time. Future cancellation and rescheduling requests require Studio approval.
- Booking terms require a 50% deposit before confirmation, full payment by H-7, and full payment for bookings inside seven days. The app records payments manually; it does not collect money.
- Private owner access uses a password session after one-time setup. Public clients do not have accounts or a name/reference lookup. Booking, invoice, and calendar bearer links must remain private.
- Invoice snapshots preserve issued details when services or bank settings change. Recorded income and expenses are operational records, not tax reporting.
- There are no automatic WhatsApp sends, two-way calendar synchronization, password-recovery email, or offline mode.
- Use fresh synthetic data and local-only credentials for development and testing. Do not change production data or send real messages, calendar events, or payments during verification.

## Brand Commitments

- Keep the name byriendiaa, Rien's supplied makeup photography, and her supplied package/pricelist content. The owner explicitly requested the Instagram-handle name during the landing-page redesign.
- Preserve the current branding and product scope. Init records the product brief; it is not approval for a redesign, new visual identity, or new capabilities.
- Keep client-facing language clear about requests versus confirmations, manual communication, deposits, deadlines, and transport quotes. Do not imply an action was completed when the app only opened an external draft.

## Evidence on Hand

- `README.md` describes the supported workflows, policies, hosting, and current limitations; `ARCHITECTURE.md` maps routing and data flows.
- `shared/catalog.js` and the D1 migrations define package content and defaults; Studio can customize current services.
- `public/pricelists/` contains Rien's supplied original PDFs and covers. `public/looks/` contains the portrait variants used by the package gallery and portfolio; their provenance is in [`docs/looks-provenance/`](docs/looks-provenance/). [`DESIGN.md`](DESIGN.md) documents the lookbook visual system.
- `src/i18n.jsx` contains the bilingual public copy. The existing application, rather than invented testimonials, claims, or example customers, is the product evidence.

## Product Principles

1. Make appointment requests understandable and usable on a phone.
2. Keep the studio in control of confirmation, scheduling changes, transport quotes, and payment verification.
3. Preserve privacy around owner access and client bearer links.
4. Represent scheduling and financial state accurately; never promise automation the app does not perform.

## Open Decisions

- No formal accessibility-conformance target or additional audience requirements have been specified. Preserve the existing keyboard, reduced-motion, native scrolling, and zoom behavior when refining interfaces.
- New features or changes to the current brand need their own brief; this initialization does not define them.
