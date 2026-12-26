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
		// woocommerce_update_order covers edits to an order's items; the rest are changes it misses.
		foreach ( array( 'new_order', 'update_order', 'order_status_changed', 'order_refunded', 'trash_order', 'untrash_order', 'delete_order' ) as $h ) {
			add_action( 'woocommerce_' . $h, array( __CLASS__, 'queue_order' ), 10, 1 );
		}
		add_action( 'woocommerce_refund_deleted', array( __CLASS__, 'queue_refunded' ), 10, 2 );
		// Stores that keep orders as posts trash and delete them through WordPress.
		add_action( 'trashed_post', array( __CLASS__, 'queue_post' ), 10, 1 );
		add_action( 'untrashed_post', array( __CLASS__, 'queue_post' ), 10, 1 );
		add_action( 'deleted_post', array( __CLASS__, 'queue_post' ), 10, 2 );
		add_action( 'init', array( __CLASS__, 'schedule' ) );
		add_action( self::HOOK, array( __CLASS__, 'cron' ) );
		add_action( self::HISTORY, array( __CLASS__, 'history_step' ) );
	}

	public static function active() {
		return class_exists( 'WooCommerce' ) && function_exists( 'wc_get_order' );
	}

	public static function enabled() {
		return self::active() && LBWP_Settings::has_key() && (int) LBWP_Settings::get( 'woo_sync' ) === 1;
	}

	/** The hourly send, on while orders are being sent and off otherwise. */
	public static function schedule() {
		$next = wp_next_scheduled( self::HOOK );
		if ( self::enabled() ) {
			if ( ! $next ) {
				wp_schedule_event( time() + 300, 'hourly', self::HOOK );
			}
		} elseif ( $next ) {
			wp_clear_scheduled_hook( self::HOOK );
		}
	}

	public static function deactivate() {
		wp_clear_scheduled_hook( self::HOOK );
		wp_clear_scheduled_hook( self::HISTORY );
	}

	/**
	 * The queue: order id => a mark that changes each time the order does. Read from the
	 * database, not this request's cache, because another request may have added to it.
	 */
	private static function queue() {
		wp_cache_delete( self::QUEUE, 'options' );
		$q = get_option( self::QUEUE, array() );
		return is_array( $q ) ? $q : array();
	}

	/** Add ids to the queue. A cap keeps the option small; past orders can always be sent again. */
	private static function add_ids( $ids ) {
		$q = self::queue();
		foreach ( $ids as $id ) {
			unset( $q[ (int) $id ] );
			$q[ (int) $id ] = uniqid( '', true );
		}
		update_option( self::QUEUE, array_slice( $q, -5000, null, true ), false );
	}

	public static function queue_order( $order_id ) {
		if ( ! self::enabled() || (int) $order_id < 1 ) {
			return;
		}
		self::add_ids( array( $order_id ) );
		$next = wp_next_scheduled( self::HOOK );
		if ( ! $next || $next > time() + 120 ) {
			wp_schedule_single_event( time() + 60, self::HOOK );
		}
	}

	public static function queue_refunded( $refund_id, $order_id ) {
		self::queue_order( $order_id );
	}

	public static function queue_post( $post_id, $post = null ) {
		$type = $post instanceof WP_Post ? $post->post_type : get_post_type( $post_id );
		if ( 'shop_order' === $type ) {
			self::queue_order( $post_id );
		}
	}

	public static function cron() {
		self::flush();
	}

	/** The fields Living Budget needs for one order, or null for something that is not a placed order. */
	public static function payload( $order_id ) {
		$order = wc_get_order( $order_id );
		if ( ! $order ) {
			// Deleted for good: a row that counts for nothing replaces what was sent before.
			return array(
				'id'                => (int) $order_id,
				'date'              => current_time( 'Y-m-d' ),
				'status'            => 'deleted',
				'currency'          => 'USD',
				'items_total_cents' => 0,
				'refunded_cents'    => 0,
			);
		}
		$created = is_a( $order, 'WC_Order' ) ? $order->get_date_created() : null;
		if ( ! $created || in_array( $order->get_status(), array( 'auto-draft', 'checkout-draft', 'draft' ), true ) ) {
			return null;
		}
		$items = 0;
		foreach ( $order->get_items( 'line_item' ) as $item ) {
			$items += LBWP_Format::micros( $item->get_total() );
		}
		$refunded = 0;
		foreach ( $order->get_refunds() as $refund ) {
			$lines = $refund->get_items( 'line_item' );
			foreach ( $lines as $item ) {
				$refunded += abs( LBWP_Format::micros( $item->get_total() ) );
			}
			// A refund of an amount with no items: count it less any tax and shipping it names.
			if ( ! $lines ) {
				$refunded += max( 0, LBWP_Format::micros( $refund->get_amount() ) - abs( LBWP_Format::micros( $refund->get_total_tax() ) ) - abs( LBWP_Format::micros( $refund->get_shipping_total() ) ) );
			}
		}
		// Setting an order to Refunded makes one refund for its whole total, tax and shipping
		// included. Sales can never be refunded past what the items sold for.
		$refunded = min( $refunded, max( 0, $items ) );
		return array(
			'id'                => (int) $order->get_id(),
			'date'              => $created->date( 'Y-m-d' ),
			'status'            => (string) $order->get_status(),
			'currency'          => (string) $order->get_currency(),
			'items_total_cents' => LBWP_Format::cents_from_micros( max( 0, $items ) ),
			'refunded_cents'    => LBWP_Format::cents_from_micros( $refunded ),
		);
	}

	/** Send the queue in batches. An order that changed while it was being sent stays for the next batch. */
	public static function flush() {
		if ( ! self::enabled() ) {
			return new WP_Error( 'lbwp_off', __( 'Order sending is off, or the site key is missing.', 'living-budget' ) );
		}
		$sent = 0;
		// Enough for the whole queue; a store busier than this finishes on the next run.
		for ( $i = 0; $i < 50; $i++ ) {
			$batch = array_slice( self::queue(), 0, self::BATCH, true );
			if ( ! $batch ) {
				break;
			}
			$orders = array_values( array_filter( array_map( array( __CLASS__, 'payload' ), array_keys( $batch ) ) ) );
			if ( $orders ) {
				$r = LBWP_Client::call( 'POST', '/woocommerce/sync', array( 'orders' => $orders ) );
				if ( is_wp_error( $r ) ) {
					self::record( null, $r->get_error_message() );
					return $r;
				}
				$sent += count( $orders );
			}
			update_option( self::QUEUE, array_diff_assoc( self::queue(), $batch ), false );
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
	 * Queue past orders, a page at a time in the background. Living Budget says how far back it
	 * takes orders for this site.
	 */
	public static function start_history() {
		if ( ! self::enabled() ) {
			return new WP_Error( 'lbwp_off', __( 'Turn on order sending in Settings, Living Budget first.', 'living-budget' ) );
		}
		$r = LBWP_Client::call( 'GET', '/plugin/license' );
		if ( is_wp_error( $r ) ) {
			return $r;
		}
		if ( ! isset( $r['ordersFrom'] ) || 1 !== preg_match( '/^\d{4}-\d{2}-\d{2}$/', (string) $r['ordersFrom'] ) ) {
			return new WP_Error( 'lbwp_answer', __( 'Living Budget did not answer as expected.', 'living-budget' ) );
		}
		self::save_history( array( 'from' => $r['ordersFrom'], 'page' => 1, 'tries' => 0 ), 5 );
		return true;
	}

	private static function save_history( $h, $wait ) {
		update_option( self::HISTORY, $h, false );
		wp_clear_scheduled_hook( self::HISTORY );
		wp_schedule_single_event( time() + $wait, self::HISTORY );
	}

	public static function history_step() {
		$h = get_option( self::HISTORY );
		if ( ! is_array( $h ) || ! self::enabled() ) {
			delete_option( self::HISTORY );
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
		if ( $ids ) {
			self::add_ids( $ids );
		}
		if ( is_wp_error( self::flush() ) ) {
			// Wait and try this page again, for about two hours. The orders also stay in the queue.
			$h['tries'] = (int) $h['tries'] + 1;
			if ( $h['tries'] > 12 ) {
				delete_option( self::HISTORY );
			} else {
				self::save_history( $h, 600 );
			}
			return;
		}
		if ( ! $ids ) {
			delete_option( self::HISTORY );
			return;
		}
		self::save_history( array( 'from' => $h['from'], 'page' => (int) $h['page'] + 1, 'tries' => 0 ), 5 );
	}

	public static function history_running() {
		return is_array( get_option( self::HISTORY ) );
	}
}
