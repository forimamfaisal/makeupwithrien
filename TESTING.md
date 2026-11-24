# Run an isolated tester copy

No Devin login is needed at localhost. This archive includes the source and a production build; it contains no client database or password.

1. Extract it into a new folder and use Node.js 24+ (on the standard VM, prepend `/home/ubuntu/.nvm/versions/node/v24.22.2/bin` to PATH, or source `~/.nvm/nvm.sh`).
2. Run `npm ci`. Run `npm run build` only if changing code; the archive includes the build.
3. Bind `ATELIER_TESTER_PASSWORD` using the saved Bot secret `secret:personal:ATELIER_TESTER_PASSWORD` (discover its exact qualified reference with `list_secrets`). Do not print it or put it into a command literal. Give the exec tool an `env` binding for that reference.
4. With that binding, run `DATA_DIR=/home/ubuntu/atelier-demo-data node scripts/seed-demo.js` once. This creates only synthetic test data, temporary tester login, and a `test-links.json` file with the invoice path. It does not claim the owner's first-time password. Use a new directory to reseed.
5. Start the server in a separate shell: `DATA_DIR=/home/ubuntu/atelier-demo-data PORT=3000 npm start`.
6. Open `http://localhost:3000/` in your browser for client scenarios, or `http://localhost:3000/studio?tester=1` for the owner workspace. Type the stored secret reference `${secret:personal:ATELIER_TESTER_PASSWORD}` in the browser, using the exact qualified reference returned by `list_secrets`.
7. Open `http://localhost:3000/invoice/demo-atelier-bridal-invoice` to act as the client receiving an invoice. This predictable link serves synthetic test data only; real invoices use random private links.

Use `http://localhost`, not a preview URL. Do not use `/studio` to set an owner password. Do not send any WhatsApp message or save events into a real calendar; inspect the prefilled external destinations instead. All `TEST` records and bank details are synthetic. Confirmed bookings have Calendar links. The seeded bridal booking has a deposit of Rp 500,000; it has a linked invoice. The other two bookings have no recorded deposit yet.

Temporary login expires after eight hours; its sessions expire after two. Deleting `DATA_DIR/tester-access.json` immediately revokes all tester sessions without affecting an owner password. The app manager will remove this temporary access path after testing.

## Browser regression suite

`npm test` also runs booking and Studio checks in Chrome, with independent synthetic data. It uses a standard Chrome installation on macOS or Linux, or the browser binary at `CHROME_PATH`. CI requires Chrome; the browser suite skips locally if no binary is available. To capture screenshots, set `UI_SCREENSHOTS_DIR` to a local directory before running the suite.
