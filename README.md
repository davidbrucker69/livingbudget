# Living Budget

A budget that keeps itself current. A deterministic rules engine compares actuals with the plan and proposes bounded changes; a person approves, edits or declines each one; every approved change becomes a new dated budget version.

Patent pending.

## Layout

```
/packages/money    integer-cent money, exact fractions, half-up rounding, remainder-safe splits
/packages/engine   pure, deterministic rules engines (personal, business drift, business pricing)
/apps              web app / API (Phase 1, in progress)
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
