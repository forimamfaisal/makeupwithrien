# Local server latency benchmark

From the repository root, with Node 24+ and dependencies installed:

```sh
npm run bench
npm run --silent bench -- --samples 300 --warmup 30 --json > "$HOME/rien-bench.json"
```

Run the second command three times on an otherwise idle machine for a before/after comparison, using identical options on each revision. Compare the median of each run's p95 and p99 rather than treating one noisy tail sample as conclusive.

The harness starts the shared Express API and preview's `node:sqlite` adapter on an ephemeral loopback port. It only writes a fresh temporary database, removes it on exit, and ignores any configured `DATA_DIR` or deployment secrets. The SQLite database uses the **D1 migrations**, including the production indexes, rather than the smaller preview bootstrap schema. Credentials are generated in memory for synthetic owner and tester flows. The harness fetches the calendar feed from localhost only, never opens external links, and needs no Cloudflare login, assets, browser or Internet connection.

## Dataset and measurement

The scenario models five years for one artist: roughly 20 historical appointments or requests per month, plus 45 across the next 90 days. It uses the migrated catalog, 800 synthetic client identities (embedded in booking and invoice rows, not a separate table), mostly completed historical bookings, linked invoices with a deposit and a final payment plus a few voids, and eight expenses per month. It includes a few blocked dates and some client change requests. Names, contact and payment details are fictional. Dates are relative to the studio's current day, so future booking paths stay usable.

The harness uses serial HTTP requests over one keep-alive connection, with the same order per pass. It measures request start to full response receipt, not browser JSON parsing, and checks status codes. Untimed fixture writes reset one-way actions. A separate client/DB probe records SQL prepare and execute time including row materialization, not batch transaction overhead, and captures `EXPLAIN QUERY PLAN` for every observed statement. A Studio load is also the backend cost of opening Income: month filtering, summaries, and CSV export are browser-only and do not issue a separate API request.

The loopback benchmark does not run the Worker's scheduled Google Calendar sync, Sheets copy or Studio push reminder jobs. Idle expiry middleware runs on every API call. The output shows its common no-op in the SQL ranking along with a separate sample that forces it to cancel one elapsed pending booking, including the cost of the triggered updates.

These are wall-clock loopback timings, not production forecasts. They exclude Worker startup, D1 RPC and contention, TLS, workload concurrency, browser processing and background activity on production. SQL and HTTP percentiles are calculated over separate distributions and should not be subtracted from one another.

## Frequency assumptions

Weights are estimated calls per 100 visits under an explicit model, **not telemetry**. The score for an endpoint is p95 × weight, in milliseconds of p95 exposure per 100 visits; it is a prioritization heuristic, not a percentile of cumulative latency. The JSON includes p99 and raw weight so the ranking can be recalculated for different traffic.

- **Public reads:** 75 catalog/booking starts and two Studio entries fetch the catalog through `src/main.jsx`. About 25 clients reach date selection, averaging 1.5 week reads (37 total) and six additional out-of-week date lookups via `src/booking.jsx`. Assume 12 requests submitted, 22 private status opens, four reschedule-date checks, two submitted changes, and 14 invoice link opens.
- **Studio reads:** two owner sessions, six visible minutes in each, produce 24 interval refreshes. Assume four focus refreshes and 24 post-action reloads, for 54 authenticated `/studio` calls, each paired with `/auth`; add two signed-out checks. This follows `src/studio.jsx`, which polls every 30 seconds only while visible and refreshes after focus, login and mutations. The benchmark does not model retries or sessions with repeated failed authentication requests.
- **Other paths:** mutation weights approximate the mix of manual owner actions in those sessions. A private calendar subscription is optional and external-provider fetch cadence is not known; use 0.5 expected reads and 0.1 link rotations. One-time setup and local-only tester login have zero recurring product weight but are measured.
- **SQL:** a statement's weight sums its measured executions per request × the matching endpoint's weight, including repeated per-day queries on the weekly availability request. Ranked SQL percentiles use only samples from positive-weight routes. Zero-weight cases still appear in the route breakdown, and statements seen only in those cases retain their own timings with a zero score. The isolated expiry-write case is reported separately from the ordinary request middleware.
