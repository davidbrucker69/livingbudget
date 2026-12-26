<?php
/**
 * Showing amounts exactly as Living Budget computed them (integer cents).
 *
 * @package LivingBudget
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LBWP_Format {
	/** Integer cents (int or numeric string) as $1,234.56. */
	public static function money( $cents ) {
		if ( null === $cents || '' === $cents ) {
			return '';
		}
		$s   = (string) $cents;
		$neg = '-' === substr( $s, 0, 1 );
		$s   = ltrim( $s, '-' );
		if ( ! ctype_digit( $s ) ) {
			return '';
		}
		$s     = str_pad( $s, 3, '0', STR_PAD_LEFT );
		$whole = substr( $s, 0, -2 );
		$part  = substr( $s, -2 );
		$whole = ltrim( $whole, '0' );
		$whole = '' === $whole ? '0' : $whole;
		$whole = strrev( implode( ',', str_split( strrev( $whole ), 3 ) ) );
		return ( $neg ? '-' : '' ) . '$' . $whole . '.' . $part;
	}

	/** A typed dollar amount (1,234.56) as integer cents, or null. No floats are used. */
	public static function cents_from_input( $raw ) {
		$s = str_replace( array( ',', '$', ' ' ), '', (string) $raw );
		if ( 1 !== preg_match( '/^(\d{1,13})(?:\.(\d{1,2}))?$/', $s, $m ) ) {
			return null;
		}
		$part = isset( $m[2] ) ? str_pad( $m[2], 2, '0' ) : '00';
		return ltrim( $m[1] . $part, '0' ) === '' ? '0' : ltrim( $m[1] . $part, '0' );
	}

	/**
	 * A WooCommerce decimal amount in millionths of a dollar. WooCommerce keeps up to six
	 * decimals on a line (prices that include tax), so lines are added exactly and rounded once.
	 */
	public static function micros( $value ) {
		$s    = function_exists( 'wc_format_decimal' ) ? wc_format_decimal( $value, 6 ) : number_format( (float) $value, 6, '.', '' );
		$s    = (string) $s;
		$neg  = '-' === substr( $s, 0, 1 );
		$bits = explode( '.', ltrim( $s, '-' ) . '.' );
		$n    = (int) $bits[0] * 1000000 + (int) str_pad( substr( $bits[1], 0, 6 ), 6, '0' );
		return $neg ? -$n : $n;
	}

	/** Millionths of a dollar (zero or more) as integer cents, rounded half up. */
	public static function cents_from_micros( $micros ) {
		return intdiv( $micros + 5000, 10000 );
	}
}
