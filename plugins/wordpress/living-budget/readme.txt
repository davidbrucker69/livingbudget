=== Living Budget ===
Contributors: livingbudget
Tags: budget, woocommerce, finance, small business, accounting
Requires at least: 6.4
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

See your Living Budget in WordPress, run its checkup, decide on its suggestions, and send WooCommerce sales to it. Patent pending.

== Description ==

Living Budget keeps a budget current with what actually happened. It compares your plan with your real numbers and suggests changes, with the math. You accept, change or decline each one, and every accepted change becomes a new dated version of your budget.

This plugin brings your Living Budget into WordPress:

* **Your budget in wp-admin.** See the budget, its last checkup and its open suggestions. Run a checkup with one click.
* **Decide where you work.** If you allow it for this site in Living Budget, site admins can accept, change or decline a suggestion in wp-admin. Otherwise each suggestion links to Living Budget.
* **WooCommerce sales.** Turn on order sending and your paid orders and refunds go to Living Budget as store sales. An order sent twice is counted once.
* **A block and a shortcode.** Show the budget and its suggestions on any page with the Living Budget block or `[living_budget]`. Only signed in users you choose can see it. Visitors who are not signed in never do.

You need a Living Budget account. A household can start free at [livingbudget.com](https://livingbudget.com/wordpress), with no card.

= Free and Pro =

The plugin is complete and free. How much the Living Budget service does for a site depends on your Living Budget plan:

* **Free:** your budget and checkups in WordPress, and store orders from this month and last month.
* **Pro, $99.00 per site per year:** store sales counted in your business budget, orders from the last 24 months, scheduled checkups and plain English explanations. Pro is included for one site with Living Budget Business.

== External services ==

This plugin connects to Living Budget (https://livingbudget.com), the service that holds your budget and does all of its math. The plugin does nothing until you add a site key from your Living Budget account.

What is sent, and when:

* **With every request:** your site key and the plugin's version. Requests are made when an admin connects the site or opens the Living Budget screen, when a page with the block or shortcode is shown to someone allowed to see it (at most once every five minutes), and when an admin uses one of the plugin's buttons.
* **When an admin accepts, changes or declines a suggestion:** the decision, the amount if they typed one, and their WordPress username, so your Living Budget history shows who decided.
* **Only if you turn on order sending:** for each WooCommerce order, its number, date, status, currency, item total after discounts (without tax or shipping) and refunded amount. Orders are sent when they are placed or change, and when an admin sends past orders. Customer names, addresses, emails and payment details are never sent.

Living Budget is provided by Living Budget: [terms of service](https://livingbudget.com/terms), [privacy policy](https://livingbudget.com/privacy).

== Installation ==

1. Install and activate the plugin.
2. In Living Budget, open your household or business, then **WordPress**. Add this site, pick the budget to show, and copy the site key.
3. In WordPress, open **Living Budget** in the admin menu and paste the key.
4. On a WooCommerce store, check the box to send orders. Then click **Send past orders** once to include earlier sales.

The key is kept in this site's database. To keep it out of the database, set `LIVING_BUDGET_SITE_KEY` in wp-config.php instead.

== Frequently Asked Questions ==

= Can visitors see my budget? =

No. The block and shortcode show nothing to visitors who are not signed in, and show the budget only to the users you choose in the settings.

= Can the plugin change my budget? =

Only when an admin accepts a suggestion, and only if you allowed that for this site in Living Budget. It is off unless you turn it on.

= Which orders count as sales? =

Orders that are processing, completed or refunded, in US dollars. Tax and shipping are left out, and refunds are taken off.

= What if my books already include store sales? =

Store sales go into their own income account in Living Budget, named after the site. If the books you load into Living Budget already include the same sales, leave order sending off so they are not counted twice.

= What happens when I remove the plugin? =

Deleting it removes its settings and site key from WordPress. Your budget stays in Living Budget. Disconnect the site there to end the key.

== Screenshots ==

1. Your budget, its last checkup, its suggestions and your store sales in wp-admin.
2. Connecting a site with a site key.
3. The Living Budget block, seen by a signed in admin.

== Changelog ==

= 1.0.0 =
* First release: the budget, checkups and suggestions in wp-admin, WooCommerce sales, and a block and shortcode.
