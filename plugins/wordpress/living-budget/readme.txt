=== Living Budget ===
Contributors: livingbudget
Tags: budget, woocommerce, finance, small business, accounting
Requires at least: 6.4
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

A budget that keeps itself current, inside WordPress. Sends your WooCommerce sales to Living Budget and brings its checkup back. Patent pending.

== Description ==

Living Budget keeps a budget current with what actually happened. Its rules engine compares your actual numbers with your plan and suggests bounded changes. You accept, change or decline each one, and every accepted change becomes a new dated budget version.

This plugin brings Living Budget into WordPress:

* **Your budget in wp-admin.** See the budget, its latest checkup and its open suggestions. Run a checkup with one click.
* **Decide where you work.** If you allow it for this site in Living Budget, site admins can accept, change or decline a suggestion right in wp-admin. Otherwise each suggestion links to Living Budget.
* **WooCommerce sales.** Paid orders and refunds are sent to Living Budget as store sales. An order sent twice is counted once.
* **A block and a shortcode.** Show the budget and its suggestions on any page with the Living Budget block or `[living_budget]`. Only signed in users you choose can see it; visitors who are not signed in never do. Set your own title and accent color.

Every amount is worked out by Living Budget on its servers. The plugin never computes or changes an amount on its own.

= Free and Pro =

The free plugin shows your budget, runs a checkup when you ask, and sends this month's and last month's orders.

Pro adds scheduled checkups, plain English explanations, store sales in your business budget, and up to 24 months of order history. Pro is $99.00 per site per year, and is included for one site with Living Budget Business.

= Privacy and the site key =

You connect the plugin with a site key that you make in Living Budget. The key is kept in this site's database (or in wp-config.php as `LIVING_BUDGET_SITE_KEY`) and is only ever sent from this server to Living Budget. It is never put in a page or sent to a browser.

For each order the plugin sends its order number, date, status, currency, the line totals after discounts (without tax or shipping) and the refunded line totals. It sends no customer names, addresses, emails or payment details.

This plugin connects to the Living Budget service at https://livingbudget.com. See the [terms](https://livingbudget.com/terms) and [privacy policy](https://livingbudget.com/privacy).

== Installation ==

1. Install and activate the plugin.
2. In Living Budget, open **WordPress**, connect this site, pick the budget to show, and copy the site key.
3. In WordPress, open **Settings, Living Budget** and paste the key.
4. Open **Living Budget** in the admin menu. On a WooCommerce store, click **Send this month and last month** (or the 24 month history on Pro) once to send past orders.

== Frequently Asked Questions ==

= Can visitors see my budget? =

No. The block and shortcode show nothing to visitors who are not signed in, and only show the budget to the users you choose in the settings.

= Which orders count as sales? =

Orders that are processing, completed or refunded, in US dollars. Tax and shipping are left out, and refunds are taken off.

= What if my books already include store sales? =

Store sales go into their own income account in Living Budget, named after the site. If the books you load into Living Budget already include the same sales, turn off order sending in the plugin settings so they are not counted twice.

== Changelog ==

= 1.0.0 =
* First release: budget and checkup in wp-admin, decisions from WordPress when allowed, WooCommerce sales, block and shortcode, Pro license.
