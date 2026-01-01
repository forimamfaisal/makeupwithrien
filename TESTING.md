# Run an isolated tester copy

No Devin login is needed at localhost. Use a fresh repository checkout or an isolated tester archive. Do not use a client database or deployment credentials.

1. Use Node.js 24 or later and run `npm ci` in the project directory.
2. Run `npm run build` from a checkout or after changing code. You can skip the build if your tester archive already contains a current `dist/`.
3. Use `list_secrets` to find the saved Bot secret for `ATELIER_TESTER_PASSWORD` and bind its exact qualified reference in the exec tool's `env`. Do not print it or put it into a command literal.
4. With that binding, run `DATA_DIR="$HOME/atelier-demo-data" node scripts/seed-demo.js` once. The directory must be new or empty and its path must contain `test` or `demo`. This seeds synthetic data and temporary tester access, writes an invoice path to `test-links.json`, and leaves the owner password unset. Use a new directory to reseed.
5. Start the server in a separate shell with the same data directory: `DATA_DIR="$HOME/atelier-demo-data" PORT=3000 npm start`.
6. Open `http://localhost:3000/` for client scenarios, or `http://localhost:3000/studio?tester=1` for the tester workspace. Type the secret reference in the browser using `${...}` with the exact qualified reference returned by `list_secrets`.
7. Open `http://localhost:3000/invoice/demo-atelier-bridal-invoice` to act as the client receiving an invoice. This predictable link serves synthetic test data only; real invoices use random private links.

Use `http://localhost`, not a preview URL. Do not use `/studio` to set an owner password. Do not send any WhatsApp message or save events into a real calendar; inspect the prefilled external destinations instead. All `TEST` records and bank details are synthetic. Confirmed bookings have Calendar links. The seeded bridal booking has a deposit of Rp 500,000; it has a linked invoice. The other two bookings have no recorded deposit yet.

Temporary login expires after eight hours; its sessions expire after two. Deleting `DATA_DIR/tester-access.json` immediately revokes all tester sessions without affecting an owner password.

## Browser regression suite

`npm test` also runs booking and Studio checks in Chrome, with independent synthetic data. It uses a standard Chrome installation on macOS or Linux, or the browser binary at `CHROME_PATH`. CI requires Chrome; the browser suite skips locally if no binary is available. To capture screenshots, set `UI_SCREENSHOTS_DIR` to a local directory before running the suite.
