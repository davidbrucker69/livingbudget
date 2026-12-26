<?php
/**
 * Settings, kept in wp_options. The site key is stored with autoload off and is never
 * printed back into a page: the settings screen shows only its first characters.
 *
 * @package LivingBudget
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LBWP_Settings {
	const OPTION_KEY      = 'lbwp_site_key';
	const OPTION_SETTINGS = 'lbwp_settings';
	const DEFAULT_API     = 'https://livingbudget.com';
	const DEFAULT_ACCENT  = '#0a5f5b';

	/** The site key, from a LIVING_BUDGET_SITE_KEY constant in wp-config.php or the option. */
	public static function key() {
		if ( defined( 'LIVING_BUDGET_SITE_KEY' ) && is_string( LIVING_BUDGET_SITE_KEY ) ) {
			return LIVING_BUDGET_SITE_KEY;
		}
		$k = get_option( self::OPTION_KEY, '' );
		return is_string( $k ) ? $k : '';
	}

	public static function key_from_constant() {
		return defined( 'LIVING_BUDGET_SITE_KEY' );
	}

	public static function has_key() {
		return '' !== self::key();
	}

	/** The first characters of the key, safe to show. */
	public static function key_hint() {
		$k = self::key();
		return '' === $k ? '' : substr( $k, 0, 8 ) . '…';
	}

	public static function set_key( $key ) {
		update_option( self::OPTION_KEY, $key, false );
		LBWP_Client::forget();
	}

	public static function valid_key( $key ) {
		return is_string( $key ) && 1 === preg_match( '/^lbk_[A-Za-z0-9_-]{43}$/', $key );
	}

	public static function all() {
		$saved = get_option( self::OPTION_SETTINGS, array() );
		return wp_parse_args(
			is_array( $saved ) ? $saved : array(),
			array(
				'audience' => 'manage_options',
				'title'    => __( 'Our budget', 'living-budget' ),
				'accent'   => self::DEFAULT_ACCENT,
				// Orders are sent only after an admin turns this on.
				'woo_sync' => 0,
			)
		);
	}

	public static function get( $name ) {
		$all = self::all();
		return isset( $all[ $name ] ) ? $all[ $name ] : null;
	}

	/** The API's address: livingbudget.com, or LIVING_BUDGET_API_URL in wp-config.php for development. */
	public static function api_url() {
		if ( ! defined( 'LIVING_BUDGET_API_URL' ) ) {
			return self::DEFAULT_API;
		}
		$url    = untrailingslashit( (string) LIVING_BUDGET_API_URL );
		$host   = wp_parse_url( $url, PHP_URL_HOST );
		$scheme = wp_parse_url( $url, PHP_URL_SCHEME );
		if ( 'https' === $scheme || ( 'http' === $scheme && in_array( $host, array( 'localhost', '127.0.0.1', 'host.docker.internal' ), true ) ) ) {
			return $url;
		}
		return self::DEFAULT_API;
	}

	/** Who may see the block and shortcode. The budget is private: never the public. */
	public static function audiences() {
		return array(
			'manage_options'     => __( 'Site admins', 'living-budget' ),
			'manage_woocommerce' => __( 'Site admins and shop managers', 'living-budget' ),
			'read'               => __( 'Anyone signed in to this site', 'living-budget' ),
		);
	}

	public static function audience() {
		$a = self::get( 'audience' );
		return array_key_exists( $a, self::audiences() ) ? $a : 'manage_options';
	}
}
