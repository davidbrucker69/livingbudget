<?php
/**
 * Server to server calls to the Living Budget API. The key goes in the Authorization header of
 * a request from this server; it is never put in a page, a script or a URL.
 *
 * @package LivingBudget
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LBWP_Client {
	const CACHE = 'lbwp_overview';

	/**
	 * Call the API. Returns the decoded body, or a WP_Error with Living Budget's message.
	 *
	 * @param string     $method GET or POST.
	 * @param string     $path   Path under /api/v1.
	 * @param array|null $body   JSON body for POST.
	 * @param string     $key    A key to try instead of the saved one.
	 */
	public static function call( $method, $path, $body = null, $key = '' ) {
		$key = '' !== $key ? $key : LBWP_Settings::key();
		if ( '' === $key ) {
			return new WP_Error( 'lbwp_no_key', __( 'Add your site key from Living Budget first.', 'living-budget' ) );
		}
		$args = array(
			'method'      => $method,
			'timeout'     => 20,
			'redirection' => 0,
			'headers'     => array(
				'Authorization'        => 'Bearer ' . $key,
				'Accept'               => 'application/json',
				'X-LB-Plugin-Version'  => LBWP_VERSION,
			),
		);
		if ( null !== $body ) {
			$args['headers']['Content-Type'] = 'application/json';
			$args['body']                    = wp_json_encode( $body );
		}
		$res = wp_remote_request( LBWP_Settings::api_url() . '/api/v1' . $path, $args );
		if ( is_wp_error( $res ) ) {
			return new WP_Error( 'lbwp_unreachable', __( 'Living Budget could not be reached. Try again in a minute.', 'living-budget' ) );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$data = json_decode( wp_remote_retrieve_body( $res ), true );
		if ( $code >= 200 && $code < 300 && is_array( $data ) ) {
			return $data;
		}
		$message = is_array( $data ) && isset( $data['error']['message'] ) ? (string) $data['error']['message'] : __( 'Living Budget did not answer as expected.', 'living-budget' );
		return new WP_Error( 'lbwp_api_' . $code, $message, array( 'status' => $code ) );
	}

	/** The site's overview, kept five minutes so pages do not call the API each time. */
	public static function overview( $fresh = false ) {
		if ( ! $fresh ) {
			$hit = get_transient( self::CACHE );
			if ( is_array( $hit ) ) {
				return $hit;
			}
		}
		$data = self::call( 'GET', '/plugin/site' );
		if ( ! is_wp_error( $data ) ) {
			set_transient( self::CACHE, $data, 5 * MINUTE_IN_SECONDS );
		}
		return $data;
	}

	public static function forget() {
		delete_transient( self::CACHE );
		delete_transient( 'lbwp_license' );
	}

	/** 'pro' or 'free', kept twelve hours. Living Budget checks again on every call anyway. */
	public static function tier() {
		$hit = get_transient( 'lbwp_license' );
		if ( 'pro' === $hit || 'free' === $hit ) {
			return $hit;
		}
		$data = self::call( 'GET', '/plugin/license' );
		$tier = ( ! is_wp_error( $data ) && isset( $data['tier'] ) && 'pro' === $data['tier'] ) ? 'pro' : 'free';
		if ( ! is_wp_error( $data ) ) {
			set_transient( 'lbwp_license', $tier, 12 * HOUR_IN_SECONDS );
		}
		return $tier;
	}
}
