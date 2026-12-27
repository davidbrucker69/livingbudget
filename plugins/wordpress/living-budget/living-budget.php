<?php
/**
 * Plugin Name:       Living Budget
 * Plugin URI:        https://livingbudget.com/wordpress
 * Description:       Your Living Budget in WordPress: the budget, its checkup and your suggestions in wp-admin, a block and shortcode for your site, and WooCommerce orders sent to Living Budget as sales. Patent pending.
 * Version:           1.0.0
 * Requires at least: 6.4
 * Requires PHP:      7.4
 * Author:            Living Budget
 * Author URI:        https://livingbudget.com
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       living-budget
 * WC requires at least: 8.0
 * WC tested up to:      11.3
 *
 * The plugin is a client of the Living Budget API. The site key is kept in this site's
 * database and sent only from this server to Living Budget; it never goes to a browser.
 * Every checkup, amount and decision is worked out by Living Budget, not here.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'LBWP_VERSION', '1.0.0' );
define( 'LBWP_FILE', __FILE__ );
define( 'LBWP_DIR', plugin_dir_path( __FILE__ ) );
define( 'LBWP_URL', plugin_dir_url( __FILE__ ) );

require_once LBWP_DIR . 'includes/class-lbwp-settings.php';
require_once LBWP_DIR . 'includes/class-lbwp-client.php';
require_once LBWP_DIR . 'includes/class-lbwp-format.php';
require_once LBWP_DIR . 'includes/class-lbwp-admin.php';
require_once LBWP_DIR . 'includes/class-lbwp-widget.php';
require_once LBWP_DIR . 'includes/class-lbwp-woo.php';

// WooCommerce: this plugin reads orders through the CRUD API, so it works with order storage
// in custom tables (HPOS) as well as in posts.
add_action(
	'before_woocommerce_init',
	static function () {
		if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', LBWP_FILE, true );
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', LBWP_FILE, true );
		}
	}
);

LBWP_Admin::init();
LBWP_Widget::init();
LBWP_Woo::init();

register_deactivation_hook( __FILE__, array( 'LBWP_Woo', 'deactivate' ) );
