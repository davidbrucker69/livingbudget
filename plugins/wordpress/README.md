# Living Budget for WordPress

The WordPress/WooCommerce companion plugin (`living-budget/`). It is a client of the Living
Budget API at `/api/v1`: no engine, amounts or decisions live in the plugin.

## How it connects

1. An owner opens **WordPress** in Living Budget (`/app/<tenant>/wordpress`), connects a site,
   picks the budget it shows and, if wanted, lets site admins decide suggestions in WordPress.
   That makes a site key (`lbk_...`), shown once. Only its SHA-256 is stored.
2. In WordPress, **Settings, Living Budget** takes the key (or `LIVING_BUDGET_SITE_KEY` in
   `wp-config.php`). It is stored in `wp_options` with autoload off and sent only from the
   WordPress server in `Authorization: Bearer`. It is never printed into a page.

## API used by the plugin

| Call | What it does |
|---|---|
| `GET /api/v1/plugin/site` | Site, account, license, budget, latest checkup and suggestions, store sales by month |
| `GET /api/v1/plugin/license` | `{ tier: "free" \| "pro", source }` |
| `POST /api/v1/plugin/checkup` | Runs a checkup on the site's budget |
| `POST /api/v1/proposals/{id}/accept` | `{ wp_user, edited_to_cents? }`; only when the site may decide |
| `POST /api/v1/proposals/{id}/decline` | `{ wp_user }`; only when the site may decide |
| `POST /api/v1/woocommerce/sync` | `{ orders: [{ id, date, status, currency, items_total_cents, refunded_cents }] }`, up to 500 |

Amounts are integer cents. The key acts as the person who made it, with their role.

## Free and Pro

- Free: budget and checkup in wp-admin, block and shortcode, this month's and last month's orders.
- Pro ($99.00 per site per year, or included for one site with Business and Multi-Entity):
  store sales in the business budget's books, 24 months of order history, and the plan's
  scheduled checkups and explanations.

## Packaging

```
cd plugins/wordpress && zip -r living-budget-1.0.0.zip living-budget
```

Check before a release: `php -l` on every file, and `pnpm copy-check` (the readme and
plugin header may say only "Patent pending").
