# Living Budget

A budget that keeps itself current. A deterministic rules engine compares actuals with the plan and proposes bounded changes; a person approves, edits or declines each one; every approved change becomes a new dated budget version.

Patent pending.

## Layout

```
/packages/money    integer-cent money, exact fractions, half-up rounding, remainder-safe splits
/packages/engine   pure, deterministic rules engines (personal, business drift, business pricing)
/apps              web app / API (Phase 1, in progress)
/plugins/wordpress WordPress/WooCommerce plugin (an API client; see its README)
/scripts           build checks (public copy guard)
```

## Commands

```
pnpm install
pnpm test        # Vitest, including the spec's worked examples
pnpm typecheck
pnpm copy-check  # fails on any patent wording except "Patent pending"
pnpm check       # all three
```

## Deploying on Railway

One project with a Postgres (16 or newer) service and an app service from this repo. `railway.json` builds the web app, runs `pnpm db:deploy` before each deploy (migrations as the owner, then the app's own `lb_web` login in the `lb_app` role) and starts it. App service variables:

- `DATABASE_OWNER_URL`: `${{Postgres.DATABASE_URL}}` (a reference; the owner connection)
- `LB_APP_PASSWORD`: a random string of 24 characters or more (the `lb_web` login's password)
- `CRON_SECRET`: a different random string of 32 characters or more

The app connects as `lb_web`, so row level security always applies. Scheduled checkups: a cron job that sends `POST /api/cron/checkups` with `Authorization: Bearer <CRON_SECRET>` every 15 minutes.

### Bank linking (Plaid) and billing (Stripe)

Both stay off until their variables exist. Start with sandbox and test keys.

- `LB_SEAL_KEY`: 32 random bytes as hex (64 characters). Seals bank access tokens; never change it once banks are linked.
- `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV` (`sandbox` or `production`). Plaid sends webhooks to `/api/webhooks/plaid`.
- Plaid OAuth return: with PLAID_ENV=production and APP_URL=https://livingbudget.com, Link tokens use https://livingbudget.com/plaid/oauth-return. Register that address under Allowed redirect URIs in the Plaid dashboard before deploying. Sandbox and other addresses leave the redirect off by default. To turn it on for another environment, register APP_URL followed by /plaid/oauth-return in that Plaid environment and set PLAID_REDIRECT_URI to the same address. Set PLAID_REDIRECT_URI=off to turn redirects off. The Link token waits in an encrypted, HttpOnly cookie tied to the signed in user.
- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Run `pnpm billing:setup` once per Stripe account to make the products and prices (a live key needs `--live`); run it again after an update that adds a price, such as `plugin_pro_annual` for the WordPress plugin. Add a webhook endpoint at `/api/webhooks/stripe` for `checkout.session.completed` and `customer.subscription.created`, `updated`, `deleted`, `paused` and `resumed`, and turn on the customer portal in Stripe. The admin income dials need no extra webhook: the checkups cron reads new payments from Stripe (`/v1/balance_transactions`), so a restricted key needs read access to balance transactions and charges.
- `APP_URL`: the public address, `https://livingbudget.com`. Email links, Stripe returns and Plaid webhooks use it, and pages opened on any other host (the Railway address) move to it. `/api` answers on every host. Without it, the Railway domain is used.

### Email (SendGrid)

- `SENDGRID_API_KEY` (mail send permission only) and `MAIL_FROM`, an address on a domain verified in SendGrid. `MAIL_FROM_NAME` is optional. Replies go to support@livingbudget.com unless `MAIL_REPLY_TO` is set.
- Without them nothing is sent: password reset links and the scheduled checkup notice stay quiet.
