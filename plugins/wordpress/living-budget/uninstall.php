<?php
/**
 * Removing the plugin removes its settings, its key and its queue from this site. Your data in
 * Living Budget stays; disconnect the site there to end its key.
 *
 * @package LivingBudget
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}
foreach ( array( 'lbwp_site_key', 'lbwp_settings', 'lbwp_wc_queue', 'lbwp_wc_state', 'lbwp_wc_history' ) as $option ) {
	delete_option( $option );
}
delete_transient( 'lbwp_overview' );
delete_transient( 'lbwp_license' );
wp_clear_scheduled_hook( 'lbwp_wc_flush' );
wp_clear_scheduled_hook( 'lbwp_wc_history' );
