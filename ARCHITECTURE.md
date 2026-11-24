# Architecture

## Request routing and storage

The same React build and Express API run on Cloudflare in production and in the isolated Node preview. The two runtimes use separate databases.

```mermaid
flowchart TD
    Browser["React client: catalog, Studio, booking and invoice links"]
    Assets["Cloudflare Workers Static Assets: dist"]
    Worker["Cloudflare Worker adapter"]
    Node["Local Node preview: API and dist"]
    API["Shared Express API"]
    D1[("Cloudflare D1")]
    Adapter["SQLite adapter"]
    SQLite[("DATA_DIR/studio.sqlite")]

    Browser -->|Production pages and assets| Assets
    Browser -->|Production /api requests| Worker
    Browser -->|Local pages, assets and /api requests| Node
    Worker -->|Passes API requests and the DB binding| API
    Node -->|Mounts the API| API
    API -->|Production queries and batches| D1
    API -->|Local queries and batches| Adapter
    Adapter -->|node:sqlite| SQLite
```

Both HTML entries load [the React router](src/main.jsx), and its [API helper](src/ui-shared.jsx) uses same-origin `/api` requests. In production, [Wrangler](wrangler.jsonc) routes `/api` to [the Worker](worker.js) before asset handling, and [the root rewrite](public/_redirects) selects the catalog entry. [The Node preview](server.js) serves the catalog at `/`, falls back to the app shell for deep links, and uses [the SQLite adapter](sqlite-adapter.js) for the same [API](api.js). Optional [Vite hot reload](vite.config.js) serves the UI and proxies `/api` to the preview on port 3000.

Studio operations require an HTTP-only session cookie. The private booking and invoice pages instead use the token in their URL. WhatsApp links open drafts in the browser; the app does not send messages. Google Calendar can fetch the token-protected `.ics` feed, while an event added with **Add to Google Calendar** is a separate, one-off copy. See [Studio](src/studio.jsx) and [calendar serialization](shared/booking-calendar.js).

## Booking and change requests

```mermaid
sequenceDiagram
    participant Client as Client browser
    participant Studio as Signed-in Studio
    participant API as Express API
    participant DB as D1 or SQLite

    Client->>API: GET /api/availability
    API-->>Client: Starts in studio time
    Client->>API: POST /api/bookings
    API->>DB: Check slot and insert pending booking
    API-->>Client: Reference and private status token

    Studio->>API: PATCH /api/bookings/:id to confirm
    API->>DB: Confirm only if the slot is still open
    alt Confirmed
        API-->>Studio: Success
    else Slot no longer available
        API-->>Studio: Reject confirmation
    end

    opt Client requests a change to an eligible booking
        Client->>API: Request cancellation or reschedule
        API->>DB: Save one pending change request
        Studio->>API: GET /api/studio to review
        Studio->>API: Submit the review decision
        alt Studio approves
            API->>DB: Approve if still eligible<br/>and new slot is open for a reschedule
            Note over DB: On approval, the trigger cancels<br/>or moves the booking
        else Studio declines
            API->>DB: Decline without changing the booking
        end
    end
```

The [booking form](src/booking.jsx) submits the request, and the [private status page](src/public-booking.jsx) reads the booking and its latest change request. Clients can request changes to future pending or confirmed appointments. Pending bookings and proposed times do not reserve a slot. Availability checks confirmed and completed bookings, studio hours, days off, and the configured gap. Pending bookings older than 24 hours are cancelled on the next API request, not by a background job. See [the booking routes and availability checks](api.js) and [the change-request triggers](migrations/0005_booking_change_requests.sql).

## Booking and invoice data

```mermaid
erDiagram
    services |o..o{ bookings : "referenced by"
    bookings ||..o{ booking_change_requests : "has"
    bookings |o..o| invoices : "may have"
    invoices ||..o{ payments : "has"

    services {
        integer id PK
    }
    bookings {
        text id PK
        integer service_id FK
    }
    booking_change_requests {
        text id PK
        text booking_id FK
    }
    invoices {
        text id PK
        text booking_id FK "optional and unique"
    }
    payments {
        text id PK
        text invoice_id FK
    }
```

Only relationship columns are shown. New bookings snapshot the service name, price and duration. An invoice can stand alone or link to one booking; it snapshots bank details and can have multiple manually recorded payments. A booking can have multiple change requests over time, but only one can be pending. An approved reschedule can [move the due date earlier](migrations/0007_reschedule_invoice_h7.sql) on a linked invoice with a remaining balance. The database also stores settings, blocked dates, sessions and expenses. See the [initial D1 schema](migrations/0001_studio.sql), [change-request schema](migrations/0005_booking_change_requests.sql) and [preview schema](server.js).
