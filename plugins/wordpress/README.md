# Living Budget for WordPress

The WordPress/WooCommerce companion plugin (`living-budget/`). It is a client of the Living
Budget API at `/api/v1`: no engine, amounts or decisions live in the plugin.

## How it connects

1. An owner opens **WordPress** in Living Budget (`/app/<tenant>/wordpress`), connects a site,
   picks the budget it shows and, if wanted, lets site admins decide suggestions in WordPress.
   That makes a site key (`lbk_...`), shown once. Only its SHA-256 is stored.
2. In WordPress, the **Living Budget** screen takes the key (or `LIVING_BUDGET_SITE_KEY` in
   `wp-config.php`). It is stored in `wp_options` with autoload off and sent only from the
   WordPress server in `Authorization: Bearer`. It is never printed into a page.

## API used by the plugin

| Call | What it does |
|---|---|
| `GET /api/v1/plugin/site` | Site, account, license, budget, latest checkup and suggestions, store sales by month |
| `GET /api/v1/plugin/license` | `{ tier: "free" \| "pro", source, ordersFrom }` |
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

How far back a site may send orders is decided by the server and told to the plugin
(`ordersFrom` in the license and site answers). The plugin itself locks nothing, as
WordPress.org's rules require.

## Packaging

The site builds the zip from `living-budget/` and serves it at `/downloads/living-budget.zip`
(`apps/web/lib/plugin-zip.ts`). That same file is what goes to WordPress.org for review.
`directory-assets/` holds the WordPress.org page's banner, icons and screenshots; they go in the
plugin's SVN `assets` folder, not in the zip.

Before a release: raise the version in `living-budget.php` (twice), `readme.txt` and
`blocks/budget/index.asset.php` (a test checks they match), run `php -l` on every file and
WordPress.org's Plugin Check, and `pnpm copy-check`.

For development, point the plugin at another server with
`define( 'LIVING_BUDGET_API_URL', 'http://localhost:3100' );` in `wp-config.php`.
