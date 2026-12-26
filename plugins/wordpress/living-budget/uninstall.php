<?php
/**
 * Removing the plugin removes its settings, its key and its queue from this site (every site of
 * a network). Your data in Living Budget stays; disconnect the site there to end its key.
 *
 * @package LivingBudget
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

function lbwp_uninstall_site() {
	foreach ( array( 'lbwp_site_key', 'lbwp_settings', 'lbwp_wc_queue', 'lbwp_wc_state', 'lbwp_wc_history' ) as $name ) {
		delete_option( $name );
	}
	delete_transient( 'lbwp_overview' );
	delete_transient( 'lbwp_down' );
	wp_clear_scheduled_hook( 'lbwp_wc_flush' );
	wp_clear_scheduled_hook( 'lbwp_wc_history' );
}

if ( is_multisite() ) {
	foreach ( get_sites( array( 'fields' => 'ids', 'number' => 0 ) ) as $lbwp_site ) {
		switch_to_blog( $lbwp_site );
		lbwp_uninstall_site();
		restore_current_blog();
	}
} else {
	lbwp_uninstall_site();
}
