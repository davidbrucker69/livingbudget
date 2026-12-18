<?php
/**
 * wp-admin: the Living Budget screen (budget, checkup, suggestions, store sales) and its
 * settings. Every action checks the user's capability and a nonce, and calls Living Budget
 * from this server.
 *
 * @package LivingBudget
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LBWP_Admin {
	const CAP = 'manage_options';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_init', array( __CLASS__, 'register_settings' ) );
		foreach ( array( 'save_key', 'remove_key', 'checkup', 'decide', 'sync_now', 'history' ) as $a ) {
			add_action( 'admin_post_lbwp_' . $a, array( __CLASS__, 'handle_' . $a ) );
		}
		add_filter( 'plugin_action_links_' . plugin_basename( LBWP_FILE ), array( __CLASS__, 'links' ) );
	}

	public static function links( $links ) {
		array_unshift( $links, '<a href="' . esc_url( admin_url( 'options-general.php?page=living-budget-settings' ) ) . '">' . esc_html__( 'Settings', 'living-budget' ) . '</a>' );
		return $links;
	}

	public static function menu() {
		add_menu_page( __( 'Living Budget', 'living-budget' ), __( 'Living Budget', 'living-budget' ), self::CAP, 'living-budget', array( __CLASS__, 'page' ), 'dashicons-chart-area', 58 );
		add_options_page( __( 'Living Budget', 'living-budget' ), __( 'Living Budget', 'living-budget' ), self::CAP, 'living-budget-settings', array( __CLASS__, 'settings_page' ) );
	}

	public static function register_settings() {
		register_setting(
			'lbwp',
			LBWP_Settings::OPTION_SETTINGS,
			array(
				'type'              => 'array',
				'sanitize_callback' => array( __CLASS__, 'sanitize' ),
			)
		);
	}

	public static function sanitize( $in ) {
		$in  = is_array( $in ) ? $in : array();
		$out = LBWP_Settings::all();
		if ( isset( $in['api_url'] ) ) {
			$url            = esc_url_raw( trim( (string) $in['api_url'] ), array( 'https', 'http' ) );
			$out['api_url'] = '' === $url ? LBWP_Settings::DEFAULT_API : untrailingslashit( $url );
		}
		if ( isset( $in['audience'] ) && array_key_exists( $in['audience'], LBWP_Settings::audiences() ) ) {
			$out['audience'] = $in['audience'];
		}
		if ( isset( $in['title'] ) ) {
			$out['title'] = sanitize_text_field( wp_unslash( $in['title'] ) );
		}
		if ( isset( $in['accent'] ) ) {
			$color         = sanitize_hex_color( $in['accent'] );
			$out['accent'] = $color ? $color : '#1f7a4d';
		}
		$out['woo_sync'] = empty( $in['woo_sync'] ) ? 0 : 1;
		LBWP_Client::forget();
		return $out;
	}

	private static function guard( $action ) {
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'You cannot do that.', 'living-budget' ), 403 );
		}
		check_admin_referer( 'lbwp_' . $action );
	}

	private static function back( $page, $type, $message ) {
		set_transient( 'lbwp_notice_' . get_current_user_id(), array( $type, $message ), 60 );
		wp_safe_redirect( admin_url( 'living-budget' === $page ? 'admin.php?page=living-budget' : 'options-general.php?page=living-budget-settings' ) );
		exit;
	}

	private static function notice() {
		$n = get_transient( 'lbwp_notice_' . get_current_user_id() );
		if ( ! is_array( $n ) ) {
			return;
		}
		delete_transient( 'lbwp_notice_' . get_current_user_id() );
		printf( '<div class="notice notice-%1$s is-dismissible"><p>%2$s</p></div>', 'error' === $n[0] ? 'error' : 'success', esc_html( $n[1] ) );
	}

	// -----------------------------------------------------------------------------------------
	// Settings.

	public static function handle_save_key() {
		self::guard( 'save_key' );
		$key = isset( $_POST['lbwp_key'] ) ? trim( sanitize_text_field( wp_unslash( $_POST['lbwp_key'] ) ) ) : '';
		if ( ! LBWP_Settings::valid_key( $key ) ) {
			self::back( 'settings', 'error', __( 'That does not look like a site key. Copy it again from Living Budget, under WordPress.', 'living-budget' ) );
		}
		$check = LBWP_Client::call( 'GET', '/plugin/license', null, $key );
		if ( is_wp_error( $check ) ) {
			self::back( 'settings', 'error', $check->get_error_message() );
		}
		LBWP_Settings::set_key( $key );
		self::back( 'settings', 'success', __( 'Connected to Living Budget.', 'living-budget' ) );
	}

	public static function handle_remove_key() {
		self::guard( 'remove_key' );
		LBWP_Settings::set_key( '' );
		self::back( 'settings', 'success', __( 'The site key is removed from this site. To stop it everywhere, disconnect the site in Living Budget too.', 'living-budget' ) );
	}

	public static function settings_page() {
		if ( ! current_user_can( self::CAP ) ) {
			return;
		}
		$s = LBWP_Settings::all();
		echo '<div class="wrap"><h1>' . esc_html__( 'Living Budget settings', 'living-budget' ) . '</h1>';
		self::notice();

		echo '<h2>' . esc_html__( 'Site key', 'living-budget' ) . '</h2>';
		echo '<p>' . esc_html__( 'In Living Budget, open WordPress, connect this site and copy its site key here. The key is kept on this server only.', 'living-budget' ) . '</p>';
		if ( LBWP_Settings::key_from_constant() ) {
			echo '<p>' . esc_html__( 'The key is set in wp-config.php (LIVING_BUDGET_SITE_KEY).', 'living-budget' ) . '</p>';
		} else {
			echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
			wp_nonce_field( 'lbwp_save_key' );
			echo '<input type="hidden" name="action" value="lbwp_save_key" />';
			echo '<input type="password" name="lbwp_key" class="regular-text" autocomplete="off" placeholder="' . esc_attr( LBWP_Settings::has_key() ? LBWP_Settings::key_hint() : 'lbk_…' ) . '" /> ';
			submit_button( LBWP_Settings::has_key() ? __( 'Replace key', 'living-budget' ) : __( 'Connect', 'living-budget' ), 'primary', 'submit', false );
			echo '</form>';
			if ( LBWP_Settings::has_key() ) {
				echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="margin-top:8px">';
				wp_nonce_field( 'lbwp_remove_key' );
				echo '<input type="hidden" name="action" value="lbwp_remove_key" />';
				submit_button( __( 'Remove key', 'living-budget' ), 'secondary', 'submit', false );
				echo '</form>';
			}
		}

		echo '<form method="post" action="options.php">';
		settings_fields( 'lbwp' );
		$n = LBWP_Settings::OPTION_SETTINGS;
		echo '<h2>' . esc_html__( 'Budget block and shortcode', 'living-budget' ) . '</h2><table class="form-table" role="presentation">';
		echo '<tr><th scope="row">' . esc_html__( 'Who can see it', 'living-budget' ) . '</th><td><select name="' . esc_attr( $n ) . '[audience]">';
		foreach ( LBWP_Settings::audiences() as $cap => $label ) {
			echo '<option value="' . esc_attr( $cap ) . '"' . selected( $s['audience'], $cap, false ) . '>' . esc_html( $label ) . '</option>';
		}
		echo '</select><p class="description">' . esc_html__( 'Your budget is private, so visitors who are not signed in never see it.', 'living-budget' ) . '</p></td></tr>';
		echo '<tr><th scope="row">' . esc_html__( 'Title', 'living-budget' ) . '</th><td><input type="text" class="regular-text" name="' . esc_attr( $n ) . '[title]" value="' . esc_attr( $s['title'] ) . '" /></td></tr>';
		echo '<tr><th scope="row">' . esc_html__( 'Accent color', 'living-budget' ) . '</th><td><input type="text" name="' . esc_attr( $n ) . '[accent]" value="' . esc_attr( $s['accent'] ) . '" placeholder="#1f7a4d" /></td></tr>';
		echo '</table><h2>' . esc_html__( 'WooCommerce', 'living-budget' ) . '</h2><table class="form-table" role="presentation">';
		echo '<tr><th scope="row">' . esc_html__( 'Send orders', 'living-budget' ) . '</th><td><label><input type="checkbox" name="' . esc_attr( $n ) . '[woo_sync]" value="1"' . checked( (int) $s['woo_sync'], 1, false ) . ' /> ' . esc_html__( 'Send paid orders and refunds to Living Budget as store sales', 'living-budget' ) . '</label></td></tr>';
		echo '</table><h2>' . esc_html__( 'Advanced', 'living-budget' ) . '</h2><table class="form-table" role="presentation">';
		echo '<tr><th scope="row">' . esc_html__( 'Living Budget address', 'living-budget' ) . '</th><td><input type="url" class="regular-text" name="' . esc_attr( $n ) . '[api_url]" value="' . esc_attr( $s['api_url'] ) . '" /></td></tr>';
		echo '</table>';
		submit_button();
		echo '</form><p class="description">' . esc_html__( 'Living Budget. Patent pending.', 'living-budget' ) . '</p></div>';
	}

	// -----------------------------------------------------------------------------------------
	// The Living Budget screen.

	public static function handle_checkup() {
		self::guard( 'checkup' );
		$r = LBWP_Client::call( 'POST', '/plugin/checkup', array() );
		LBWP_Client::forget();
		if ( is_wp_error( $r ) ) {
			self::back( 'living-budget', 'error', $r->get_error_message() );
		}
		self::back( 'living-budget', 'success', ! empty( $r['note'] ) ? (string) $r['note'] : __( 'Checkup done.', 'living-budget' ) );
	}

	public static function handle_decide() {
		self::guard( 'decide' );
		$id  = isset( $_POST['proposal'] ) ? sanitize_text_field( wp_unslash( $_POST['proposal'] ) ) : '';
		$how = isset( $_POST['how'] ) ? sanitize_key( wp_unslash( $_POST['how'] ) ) : '';
		if ( 1 !== preg_match( '/^[0-9a-f-]{36}$/i', $id ) ) {
			self::back( 'living-budget', 'error', __( 'That suggestion was not found.', 'living-budget' ) );
		}
		$user = wp_get_current_user();
		$body = array( 'wp_user' => $user->user_login );
		if ( 'edit' === $how ) {
			$cents = LBWP_Format::cents_from_input( isset( $_POST['amount'] ) ? sanitize_text_field( wp_unslash( $_POST['amount'] ) ) : '' );
			if ( null === $cents ) {
				self::back( 'living-budget', 'error', __( 'Enter your amount like 1,234.56.', 'living-budget' ) );
			}
			$body['edited_to_cents'] = $cents;
		}
		$path = '/proposals/' . rawurlencode( $id ) . '/' . ( 'decline' === $how ? 'decline' : 'accept' );
		$r    = LBWP_Client::call( 'POST', $path, $body );
		LBWP_Client::forget();
		if ( is_wp_error( $r ) ) {
			self::back( 'living-budget', 'error', $r->get_error_message() );
		}
		$done = 'declined' === $r['status'] ? __( 'Declined. Living Budget will not suggest it again unless the amount moves.', 'living-budget' )
			: sprintf( /* translators: %s: budget version number */ __( 'Accepted. Your budget is now version %s.', 'living-budget' ), (string) $r['budgetVersion'] );
		self::back( 'living-budget', 'success', $done );
	}

	public static function handle_sync_now() {
		self::guard( 'sync_now' );
		$r = LBWP_Woo::flush();
		self::back( 'living-budget', is_wp_error( $r ) ? 'error' : 'success', is_wp_error( $r ) ? $r->get_error_message() : __( 'Orders sent.', 'living-budget' ) );
	}

	public static function handle_history() {
		self::guard( 'history' );
		LBWP_Woo::start_history();
		self::back( 'living-budget', 'success', __( 'Sending your order history in the background. This can take a few minutes.', 'living-budget' ) );
	}

	private static function button( $action, $label, $class = 'secondary', $fields = array() ) {
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="display:inline-block;margin-right:6px">';
		wp_nonce_field( 'lbwp_' . $action );
		echo '<input type="hidden" name="action" value="lbwp_' . esc_attr( $action ) . '" />';
		foreach ( $fields as $k => $v ) {
			echo '<input type="hidden" name="' . esc_attr( $k ) . '" value="' . esc_attr( $v ) . '" />';
		}
		submit_button( $label, $class, 'submit', false );
		echo '</form>';
	}

	public static function page() {
		if ( ! current_user_can( self::CAP ) ) {
			return;
		}
		echo '<div class="wrap"><h1>' . esc_html__( 'Living Budget', 'living-budget' ) . '</h1>';
		self::notice();
		if ( ! LBWP_Settings::has_key() ) {
			echo '<p>' . wp_kses_post( sprintf( /* translators: %s: settings link */ __( 'Connect this site in <a href="%s">Settings, Living Budget</a> to see your budget here.', 'living-budget' ), esc_url( admin_url( 'options-general.php?page=living-budget-settings' ) ) ) ) . '</p></div>';
			return;
		}
		$o = LBWP_Client::overview( isset( $_GET['fresh'] ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( is_wp_error( $o ) ) {
			echo '<div class="notice notice-error"><p>' . esc_html( $o->get_error_message() ) . '</p></div></div>';
			return;
		}
		$tier = 'pro' === $o['license']['tier'] ? __( 'Pro', 'living-budget' ) : __( 'Free', 'living-budget' );
		echo '<p>' . esc_html( sprintf( /* translators: 1: account name, 2: Free or Pro */ __( 'Connected to %1$s. Plugin plan: %2$s.', 'living-budget' ), $o['account']['name'], $tier ) ) . ' ';
		echo '<a href="' . esc_url( $o['links']['budget'] ) . '" target="_blank" rel="noopener">' . esc_html__( 'Open in Living Budget', 'living-budget' ) . '</a></p>';

		if ( empty( $o['budget'] ) ) {
			echo '<p>' . esc_html__( 'Pick a budget for this site in Living Budget, under WordPress.', 'living-budget' ) . '</p>';
		} else {
			$b = $o['budget'];
			echo '<h2>' . esc_html( $b['name'] ) . ' <span style="font-weight:normal">(' . esc_html( (string) $b['year'] ) . ')</span></h2>';
			echo '<p>' . esc_html( sprintf( /* translators: %s: version */ __( 'Budget version %s.', 'living-budget' ), null === $b['latestVersion'] ? '-' : (string) $b['latestVersion'] ) ) . '</p>';
			if ( ! empty( $o['can']['runCheckup'] ) ) {
				self::button( 'checkup', __( 'Run a checkup now', 'living-budget' ), 'primary' );
			}
			$review = isset( $o['checkup']['review'] ) ? $o['checkup']['review'] : null;
			if ( $review ) {
				echo '<p>' . esc_html( sprintf( /* translators: %s: date */ __( 'Last checkup: %s.', 'living-budget' ), substr( (string) $review['run_at'], 0, 10 ) ) ) . ' ' . esc_html( (string) $review['summary'] ) . '</p>';
			}
			self::suggestions( $o );
		}
		self::store( $o );
		echo '<p class="description">' . esc_html__( 'Every amount here is worked out by Living Budget. Patent pending.', 'living-budget' ) . '</p></div>';
	}

	private static function suggestions( $o ) {
		$open = array();
		foreach ( isset( $o['checkup']['open'] ) ? $o['checkup']['open'] : array() as $p ) {
			if ( 'open' === $p['status'] ) {
				$open[] = $p;
			}
		}
		echo '<h3>' . esc_html__( 'Suggestions', 'living-budget' ) . '</h3>';
		if ( ! $open ) {
			echo '<p>' . esc_html__( 'Nothing to decide right now.', 'living-budget' ) . '</p>';
			return;
		}
		$can = ! empty( $o['can']['decide'] );
		echo '<table class="widefat striped"><thead><tr><th>' . esc_html__( 'Suggestion', 'living-budget' ) . '</th><th>' . esc_html__( 'Now', 'living-budget' ) . '</th><th>' . esc_html__( 'Suggested', 'living-budget' ) . '</th><th></th></tr></thead><tbody>';
		foreach ( $open as $p ) {
			echo '<tr><td><strong>' . esc_html( $p['title'] ) . '</strong><br />' . esc_html( $p['rule_text'] );
			if ( ! empty( $p['model_explanation'] ) ) {
				echo '<br /><em>' . esc_html( $p['model_explanation'] ) . '</em>';
			}
			echo '</td><td>' . esc_html( LBWP_Format::money( $p['from_cents'] ) ) . '</td><td>' . esc_html( LBWP_Format::money( $p['to_cents'] ) ) . '</td><td>';
			if ( $can ) {
				if ( null !== $p['to_cents'] ) {
					self::button( 'decide', __( 'Accept', 'living-budget' ), 'primary', array( 'proposal' => $p['id'], 'how' => 'accept' ) );
				}
				self::button( 'decide', __( 'Decline', 'living-budget' ), 'secondary', array( 'proposal' => $p['id'], 'how' => 'decline' ) );
				if ( null !== $p['to_cents'] ) {
					echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="margin-top:6px">';
					wp_nonce_field( 'lbwp_decide' );
					echo '<input type="hidden" name="action" value="lbwp_decide" /><input type="hidden" name="how" value="edit" /><input type="hidden" name="proposal" value="' . esc_attr( $p['id'] ) . '" />';
					echo '<input type="text" name="amount" size="10" placeholder="' . esc_attr__( 'Your amount', 'living-budget' ) . '" /> ';
					submit_button( __( 'Accept my amount', 'living-budget' ), 'secondary small', 'submit', false );
					echo '</form>';
				}
			} else {
				echo '<a href="' . esc_url( $o['links']['budget'] ) . '" target="_blank" rel="noopener">' . esc_html__( 'Decide in Living Budget', 'living-budget' ) . '</a>';
			}
			echo '</td></tr>';
		}
		echo '</tbody></table>';
	}

	private static function store( $o ) {
		if ( ! LBWP_Woo::active() ) {
			return;
		}
		echo '<h2>' . esc_html__( 'Store sales', 'living-budget' ) . '</h2>';
		if ( empty( $o['can']['salesToBooks'] ) ) {
			echo '<p>' . esc_html__( 'Orders are kept in Living Budget. They count as sales in a business budget on Business or the Pro plugin.', 'living-budget' ) . '</p>';
		}
		if ( ! empty( $o['storeSales'] ) ) {
			echo '<table class="widefat striped" style="max-width:480px"><thead><tr><th>' . esc_html__( 'Month', 'living-budget' ) . '</th><th>' . esc_html__( 'Net sales', 'living-budget' ) . '</th><th>' . esc_html__( 'Orders', 'living-budget' ) . '</th></tr></thead><tbody>';
			foreach ( $o['storeSales'] as $m ) {
				echo '<tr><td>' . esc_html( $m['month'] ) . '</td><td>' . esc_html( LBWP_Format::money( $m['netSalesCents'] ) ) . '</td><td>' . esc_html( (string) $m['orders'] ) . '</td></tr>';
			}
			echo '</tbody></table>';
		}
		$status = LBWP_Woo::status();
		echo '<p>' . esc_html( sprintf( /* translators: 1: queued orders, 2: last sent */ __( 'Orders waiting to send: %1$d. Last sent: %2$s.', 'living-budget' ), $status['queued'], $status['last_sent'] ? $status['last_sent'] : __( 'never', 'living-budget' ) ) ) . '</p>';
		if ( $status['last_error'] ) {
			echo '<p class="description">' . esc_html( $status['last_error'] ) . '</p>';
		}
		self::button( 'sync_now', __( 'Send orders now', 'living-budget' ) );
		self::button( 'history', 'pro' === $o['license']['tier'] ? __( 'Send 24 months of order history', 'living-budget' ) : __( 'Send this month and last month', 'living-budget' ) );
	}
}
