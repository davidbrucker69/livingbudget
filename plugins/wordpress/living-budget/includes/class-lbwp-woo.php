<?php
/**
 * WooCommerce orders to Living Budget as store sales. When an order changes status or is
 * refunded its id joins a queue; WP-Cron sends the queue in batches. Living Budget keeps one
 * row per order, so sending an order again replaces it and nothing counts twice.
 *
 * What is sent per order: its id, date (site time zone), status, currency, the line totals
 * after discounts without tax or shipping, and the refunded line totals. No customer data.
 *
 * @package LivingBudget
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LBWP_Woo {
	const QUEUE   = 'lbwp_wc_queue';
	const STATE   = 'lbwp_wc_state';
	const HOOK    = 'lbwp_wc_flush';
	const HISTORY = 'lbwp_wc_history';
	const BATCH   = 200;

	public static function init() {
		add_action( 'woocommerce_order_status_changed', array( __CLASS__, 'queue_order' ), 10, 1 );
		add_action( 'woocommerce_order_refunded', array( __CLASS__, 'queue_order' ), 10, 1 );
		add_action( 'woocommerce_new_order', array( __CLASS__, 'queue_order' ), 10, 1 );
		add_action( self::HOOK, array( __CLASS__, 'cron' ) );
		add_action( self::HISTORY, array( __CLASS__, 'history_step' ) );
	}

	public static function active() {
		return class_exists( 'WooCommerce' ) && function_exists( 'wc_get_order' );
	}

	public static function enabled() {
		return self::active() && LBWP_Settings::has_key() && (int) LBWP_Settings::get( 'woo_sync' ) === 1;
	}

	public static function activate() {
		if ( ! wp_next_scheduled( self::HOOK ) ) {
			wp_schedule_event( time() + 300, 'hourly', self::HOOK );
		}
	}

	public static function deactivate() {
		wp_clear_scheduled_hook( self::HOOK );
		wp_clear_scheduled_hook( self::HISTORY );
	}

	private static function queue() {
		$q = get_option( self::QUEUE, array() );
		return is_array( $q ) ? array_values( array_unique( array_map( 'intval', $q ) ) ) : array();
	}

	public static function queue_order( $order_id ) {
		if ( ! self::enabled() ) {
			return;
		}
		$q   = self::queue();
		$q[] = (int) $order_id;
		// A cap keeps the option small; the history step can always send orders again.
		update_option( self::QUEUE, array_slice( array_values( array_unique( $q ) ), -5000 ), false );
		if ( ! wp_next_scheduled( self::HOOK ) || wp_next_scheduled( self::HOOK ) > time() + 120 ) {
			wp_schedule_single_event( time() + 60, self::HOOK );
		}
	}

	public static function cron() {
		self::flush();
	}

	/** The fields Living Budget needs for one order, or null for something that is not an order. */
	public static function payload( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order || ! is_a( $order, 'WC_Order' ) || is_a( $order, 'WC_Order_Refund' ) ) {
			return null;
		}
		$created = $order->get_date_created();
		if ( ! $created ) {
			return null;
		}
		$items = '0';
		foreach ( $order->get_items( 'line_item' ) as $item ) {
			$items = self::add( $items, LBWP_Format::cents_from_decimal( $item->get_total() ) );
		}
		$refunded = '0';
		foreach ( $order->get_refunds() as $refund ) {
			$lines = '0';
			$any   = false;
			foreach ( $refund->get_items( 'line_item' ) as $item ) {
				$any   = true;
				$lines = self::add( $lines, ltrim( LBWP_Format::cents_from_decimal( $item->get_total() ), '-' ) );
			}
			// A refund of an amount with no items: count the whole amount less refunded tax and shipping.
			if ( ! $any ) {
				$amount = LBWP_Format::cents_from_decimal( $refund->get_amount() );
				$tax    = ltrim( LBWP_Format::cents_from_decimal( $refund->get_total_tax() ), '-' );
				$ship   = ltrim( LBWP_Format::cents_from_decimal( $refund->get_shipping_total() ), '-' );
				$lines  = self::add( $amount, '-' . self::add( $tax, $ship ) );
				$lines  = '-' === substr( $lines, 0, 1 ) ? '0' : $lines;
			}
			$refunded = self::add( $refunded, $lines );
		}
		return array(
			'id'                => (int) $order->get_id(),
			'date'              => $created->date( 'Y-m-d' ),
			'status'            => (string) $order->get_status(),
			'currency'          => (string) $order->get_currency(),
			'items_total_cents' => $items,
			'refunded_cents'    => $refunded,
		);
	}

	/** Add two integer-cent strings exactly (no floats). */
	private static function add( $a, $b ) {
		if ( function_exists( 'bcadd' ) ) {
			return bcadd( $a, $b, 0 );
		}
		return (string) ( (int) $a + (int) $b );
	}

	/** Send the queue in batches. Ids that were sent leave the queue; on an error the rest wait. */
	public static function flush() {
		if ( ! self::enabled() ) {
			return new WP_Error( 'lbwp_off', __( 'Order sending is off, or the site key is missing.', 'living-budget' ) );
		}
		$q    = self::queue();
		$sent = 0;
		while ( $q ) {
			$ids    = array_slice( $q, 0, self::BATCH );
			$orders = array();
			foreach ( $ids as $id ) {
				$p = self::payload( $id );
				if ( $p ) {
					$orders[] = $p;
				}
			}
			if ( $orders ) {
				$r = LBWP_Client::call( 'POST', '/woocommerce/sync', array( 'orders' => $orders ) );
				if ( is_wp_error( $r ) ) {
					self::record( null, $r->get_error_message() );
					return $r;
				}
				$sent += count( $orders );
			}
			$q = array_values( array_diff( self::queue(), $ids ) );
			update_option( self::QUEUE, $q, false );
		}
		if ( $sent ) {
			LBWP_Client::forget();
		}
		self::record( current_time( 'mysql' ), '' );
		return $sent;
	}

	private static function record( $sent_at, $error ) {
		$s = get_option( self::STATE, array() );
		$s = is_array( $s ) ? $s : array();
		if ( $sent_at ) {
			$s['last_sent'] = $sent_at;
		}
		$s['last_error'] = $error;
		update_option( self::STATE, $s, false );
	}

	public static function status() {
		$s = get_option( self::STATE, array() );
		$s = is_array( $s ) ? $s : array();
		return array(
			'queued'     => count( self::queue() ),
			'last_sent'  => isset( $s['last_sent'] ) ? (string) $s['last_sent'] : '',
			'last_error' => isset( $s['last_error'] ) ? (string) $s['last_error'] : '',
		);
	}

	/**
	 * Queue past orders, a page at a time in the background. The free plugin sends this month
	 * and last month; Pro sends up to 24 months. Living Budget checks the same limits.
	 */
	public static function start_history() {
		$months = 'pro' === LBWP_Client::tier() ? 23 : 1;
		$from   = gmdate( 'Y-m-01', strtotime( '-' . $months . ' months', current_time( 'timestamp' ) ) ); // phpcs:ignore WordPress.DateTime.CurrentTimeTimestamp.Requested
		update_option( self::HISTORY, array( 'from' => $from, 'page' => 1 ), false );
		wp_schedule_single_event( time() + 5, self::HISTORY );
	}

	public static function history_step() {
		$h = get_option( self::HISTORY );
		if ( ! is_array( $h ) || ! self::enabled() ) {
			return;
		}
		$ids = wc_get_orders(
			array(
				'type'         => 'shop_order',
				'date_created' => '>=' . $h['from'],
				'limit'        => 100,
				'page'         => (int) $h['page'],
				'orderby'      => 'ID',
				'order'        => 'ASC',
				'return'       => 'ids',
			)
		);
		if ( ! $ids ) {
			delete_option( self::HISTORY );
			self::flush();
			return;
		}
		update_option( self::QUEUE, array_slice( array_values( array_unique( array_merge( self::queue(), array_map( 'intval', $ids ) ) ) ), -5000 ), false );
		self::flush();
		$h['page'] = (int) $h['page'] + 1;
		update_option( self::HISTORY, $h, false );
		wp_schedule_single_event( time() + 5, self::HISTORY );
	}
}
