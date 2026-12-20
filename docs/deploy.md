## Deploy on the Cloudflare free plan

1. Use a Cloudflare account with a `workers.dev` subdomain enabled. Authenticate Wrangler with `npx wrangler login`, or set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the environment (Workers Scripts Edit and D1 Edit permissions).
2. This repository is configured to use the existing `makeup-with-rien` D1 database. If deploying to a different account, create a new database once and set its `database_id` in `wrangler.jsonc`:

   ```sh
   npx wrangler d1 create makeup-with-rien
   ```

3. Before upgrading an existing studio, follow the backup checks below.
   Apply all pending D1 migrations through `0025_job_expenses.sql`,
   build the site and deploy the Worker:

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

### Publish the short Pages address

`https://byriendiaa.pages.dev` serves the same `dist/` as the Worker. Pages
forwards `/api/*` through the production `STUDIO_API` service binding without
changing the request URL. The `byriendiaa` Worker still owns D1, secrets,
rate limits and scheduled jobs. Keep its `workers.dev` address active for
existing links. Do not copy secrets or run migrations again for Pages.

For each release, build once. After deploying any required Worker changes,
publish the same build from the repository root:

```sh
npx wrangler pages deploy --cwd pages --project-name byriendiaa --branch production
```

`production` is the Pages direct-upload branch, not a Git push. Preview
branches have no live API binding. For local checks, run the app with
`npx wrangler dev --local --name rien-local-api` against a migrated local D1,
then run `npx wrangler pages dev --cwd pages --service STUDIO_API=rien-local-api`
in another terminal. The separate local name keeps the binding from calling
the Pages dev server itself.

Check `/`, `/studio`, `/api/public` and `/api/auth` on the new origin.
Sign in again on Pages to generate new invoice and calendar links there.
Browser history, preferences, installed apps and push subscriptions stay
with their original host. For a new Google connection from Pages, register
`https://byriendiaa.pages.dev/api/google/callback` alongside the existing
Google OAuth redirect URI. Until then, connect from the Worker address.

### Backup checks before a Studio upgrade

1. Record the deployed Worker version, the latest applied D1 migration and
   the current D1 Time Travel bookmark. Keep the existing password pepper.
   Do not run the first-time setup commands again.
2. Arrange a maintenance window. Export the database to private storage
   outside the repository. The export contains bearer links, client details,
   tax records, transfer proofs and archived PDFs. Back up any external
   photo storage separately.
3. Restore into an isolated copy without live calendar, messaging or payment
   integrations. Apply pending migrations there first. Check foreign keys,
   invoice balances, payment and refund totals, plus an archived PDF and
   a pending proof if present. Stop if the copy differs from the source.
4. After rollout, verify Studio sign-in and read-only invoice access. If a
   rollback is necessary, account for new writes first. A Worker rollback
   does not roll back D1. Older code may expire requests awaiting verification;
   keep traffic paused until the Worker and database are compatible.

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
