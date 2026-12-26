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
		add_action( 'admin_init', array( __CLASS__, 'privacy_text' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'styles' ) );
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
		add_menu_page( __( 'Living Budget', 'living-budget' ), __( 'Living Budget', 'living-budget' ), self::CAP, 'living-budget', array( __CLASS__, 'page' ), self::menu_icon(), 58 );
		add_options_page( __( 'Living Budget', 'living-budget' ), __( 'Living Budget', 'living-budget' ), self::CAP, 'living-budget-settings', array( __CLASS__, 'settings_page' ) );
	}

	/** The Living Budget mark (the L with two houses), one color: WordPress recolors it to match the admin color scheme. */
	private static function menu_icon() {
		$svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 352 376"><path fill="black" d="M0 30A30 30 0 0 1 30 0H32A30 30 0 0 1 62 30V266A14 14 0 0 0 76 280H290A30 32 0 0 1 320 312A30 32 0 0 1 290 344H34A34 34 0 0 1 0 310Z"/><path fill="black" d="M121.6 144.4Q128 138 134.4 144.4L172.4 182.4Q177 187 177 193.5L177 250.4Q177 260 167.4 260L88.6 260Q79 260 79 250.4L79 193.5Q79 187 83.6 182.4Z"/><path fill="black" fill-rule="evenodd" d="M247.8 31.3Q256.5 23 265.2 31.3L314.4 78.6Q320 84 320 91.8L320 250.4Q320 260 310.4 260L202.6 260Q193 260 193 250.4L193 91.8Q193 84 198.6 78.6Z M233 260V198A24 24 0 0 1 281 198V260Z"/></svg>';
		return 'data:image/svg+xml;base64,' . base64_encode( $svg ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode -- How WordPress takes an SVG menu icon.
	}

	public static function styles( $hook ) {
		if ( in_array( $hook, array( 'toplevel_page_living-budget', 'settings_page_living-budget-settings' ), true ) ) {
			wp_enqueue_style( 'lbwp-admin', LBWP_URL . 'assets/admin.css', array(), LBWP_VERSION );
		}
	}

	/** Suggested words for the site's own privacy policy (Tools and Settings, Privacy). */
	public static function privacy_text() {
		if ( function_exists( 'wp_add_privacy_policy_content' ) ) {
			wp_add_privacy_policy_content(
				'Living Budget',
				'<p>' . esc_html__( 'If you turn on order sending, this store sends each order to Living Budget (livingbudget.com) for its budget: the order number, date, status, currency, item total and refunded amount. No customer names, addresses, emails or payment details are sent.', 'living-budget' ) . '</p>'
			);
		}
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
		if ( isset( $in['audience'] ) && array_key_exists( $in['audience'], LBWP_Settings::audiences() ) ) {
			$out['audience'] = $in['audience'];
		}
		if ( isset( $in['title'] ) ) {
			$out['title'] = sanitize_text_field( (string) $in['title'] );
		}
		if ( isset( $in['accent'] ) ) {
			$color         = sanitize_hex_color( $in['accent'] );
			$out['accent'] = $color ? $color : LBWP_Settings::DEFAULT_ACCENT;
		}
		$out['woo_sync'] = empty( $in['woo_sync'] ) ? 0 : 1;
		LBWP_Client::forget();
		return $out;
	}

	private static function guard() {
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( esc_html__( 'You cannot do that.', 'living-budget' ), 403 );
		}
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
		self::guard();
		check_admin_referer( 'lbwp_save_key' );
		$key = isset( $_POST['lbwp_key'] ) ? trim( sanitize_text_field( wp_unslash( $_POST['lbwp_key'] ) ) ) : '';
		if ( ! LBWP_Settings::valid_key( $key ) ) {
			self::back( 'settings', 'error', __( 'That does not look like a site key. Copy it again from Living Budget, under WordPress.', 'living-budget' ) );
		}
		$check = LBWP_Client::call( 'GET', '/plugin/license', null, $key );
		if ( is_wp_error( $check ) ) {
			self::back( 'settings', 'error', $check->get_error_message() );
		}
		LBWP_Settings::set_key( $key );
		if ( ! empty( $_POST['lbwp_orders'] ) ) {
			update_option( LBWP_Settings::OPTION_SETTINGS, array_merge( LBWP_Settings::all(), array( 'woo_sync' => 1 ) ) );
		}
		self::back( 'living-budget', 'success', __( 'Connected to Living Budget.', 'living-budget' ) );
	}

	public static function handle_remove_key() {
		self::guard();
		check_admin_referer( 'lbwp_remove_key' );
		LBWP_Settings::set_key( '' );
		self::back( 'settings', 'success', __( 'The site key is removed from this site. To stop it everywhere, disconnect the site in Living Budget too.', 'living-budget' ) );
	}

	/** The top of both screens: the logo and name. */
	private static function head( $title ) {
		echo '<div class="wrap lbwp-wrap"><div class="lbwp-head"><img src="' . esc_url( LBWP_URL . 'assets/icon.svg' ) . '" alt="" width="40" height="40" /><h1>' . esc_html( $title ) . '</h1></div><hr class="wp-header-end" />';
		self::notice();
	}

	/** The start of a form that posts to one of the handlers above, with its nonce. */
	private static function form( $action, $class = 'lbwp-form' ) {
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" class="' . esc_attr( $class ) . '">';
		echo '<input type="hidden" name="_wpnonce" value="' . esc_attr( wp_create_nonce( 'lbwp_' . $action ) ) . '" />';
		echo '<input type="hidden" name="action" value="lbwp_' . esc_attr( $action ) . '" />';
	}

	private static function submit( $label, $primary = false ) {
		echo '<button type="submit" class="button' . ( $primary ? ' button-primary' : '' ) . '">' . esc_html( $label ) . '</button>';
	}

	/** Connect this site: the steps and the key form. */
	private static function connect_card() {
		$site = LBWP_Settings::api_url();
		echo '<div class="lbwp-card"><h2>' . esc_html__( 'Connect this site', 'living-budget' ) . '</h2><ol>';
		echo '<li>' . wp_kses(
			sprintf(
				/* translators: 1: sign in address, 2: sign up address */
				__( '<a href="%1$s" target="_blank" rel="noopener">Sign in to Living Budget</a>, or <a href="%2$s" target="_blank" rel="noopener">create an account</a>.', 'living-budget' ),
				esc_url( $site . '/signin' ),
				esc_url( $site . '/signup?interest=plugin' )
			),
			array( 'a' => array( 'href' => array(), 'target' => array(), 'rel' => array() ) )
		) . '</li>';
		echo '<li>' . esc_html__( 'Open your household or business, then WordPress. Add this site, pick the budget to show, and copy its site key.', 'living-budget' ) . '</li>';
		echo '<li>' . esc_html__( 'Paste the key here.', 'living-budget' ) . '</li></ol>';
		self::form( 'save_key' );
		echo '<p><label for="lbwp-key">' . esc_html__( 'Site key', 'living-budget' ) . '</label><br /><input type="password" id="lbwp-key" name="lbwp_key" class="regular-text" autocomplete="off" required placeholder="lbk_" /></p>';
		if ( LBWP_Woo::active() ) {
			echo '<p><label><input type="checkbox" name="lbwp_orders" value="1" /> ' . esc_html__( 'Send my WooCommerce orders to Living Budget as store sales', 'living-budget' ) . '</label><br /><span class="description">' . esc_html__( 'Order number, date, status, currency, item total and refunds. No customer details. You can change this in Settings.', 'living-budget' ) . '</span></p>';
		}
		self::submit( __( 'Connect', 'living-budget' ), true );
		echo '</form><p class="description">' . esc_html__( 'The key is kept on this server and sent only to Living Budget.', 'living-budget' ) . '</p></div>';
	}

	public static function settings_page() {
		if ( ! current_user_can( self::CAP ) ) {
			return;
		}
		$s = LBWP_Settings::all();
		$n = LBWP_Settings::OPTION_SETTINGS;
		self::head( __( 'Living Budget settings', 'living-budget' ) );

		if ( LBWP_Settings::key_from_constant() ) {
			echo '<div class="lbwp-card"><h2>' . esc_html__( 'Site key', 'living-budget' ) . '</h2><p>' . esc_html__( 'The key is set in wp-config.php (LIVING_BUDGET_SITE_KEY).', 'living-budget' ) . '</p></div>';
		} elseif ( ! LBWP_Settings::has_key() ) {
			self::connect_card();
		} else {
			echo '<div class="lbwp-card"><h2>' . esc_html__( 'Site key', 'living-budget' ) . '</h2>';
			echo '<p>' . esc_html( sprintf( /* translators: %s: the first characters of the key */ __( 'Connected with key %s', 'living-budget' ), LBWP_Settings::key_hint() ) ) . '</p>';
			self::form( 'save_key', 'lbwp-form lbwp-inline' );
			echo '<label class="screen-reader-text" for="lbwp-key">' . esc_html__( 'New site key', 'living-budget' ) . '</label><input type="password" id="lbwp-key" name="lbwp_key" class="regular-text" autocomplete="off" required placeholder="' . esc_attr__( 'New site key', 'living-budget' ) . '" /> ';
			self::submit( __( 'Replace key', 'living-budget' ) );
			echo '</form>';
			self::button( 'remove_key', __( 'Remove key', 'living-budget' ) );
			echo '</div>';
		}

		echo '<form method="post" action="options.php" class="lbwp-card">';
		settings_fields( 'lbwp' );
		if ( LBWP_Woo::active() ) {
			echo '<h2>' . esc_html__( 'WooCommerce', 'living-budget' ) . '</h2>';
			echo '<p><label><input type="checkbox" name="' . esc_attr( $n ) . '[woo_sync]" value="1"' . checked( (int) $s['woo_sync'], 1, false ) . ' /> ' . esc_html__( 'Send orders to Living Budget as store sales', 'living-budget' ) . '</label><br />';
			echo '<span class="description">' . esc_html__( 'Order number, date, status, currency, item total and refunds. No customer details.', 'living-budget' ) . '</span></p>';
		} else {
			// Keep the choice while WooCommerce is off.
			echo '<input type="hidden" name="' . esc_attr( $n ) . '[woo_sync]" value="' . esc_attr( (int) $s['woo_sync'] ? '1' : '' ) . '" />';
		}
		echo '<h2>' . esc_html__( 'Budget block and shortcode', 'living-budget' ) . '</h2>';
		echo '<p>' . esc_html__( 'Add the Living Budget block to a page, or type [living_budget]. Your budget is private, so visitors who are not signed in never see it.', 'living-budget' ) . '</p>';
		echo '<table class="form-table" role="presentation">';
		echo '<tr><th scope="row"><label for="lbwp-audience">' . esc_html__( 'Who can see it', 'living-budget' ) . '</label></th><td><select id="lbwp-audience" name="' . esc_attr( $n ) . '[audience]">';
		foreach ( LBWP_Settings::audiences() as $cap => $label ) {
			echo '<option value="' . esc_attr( $cap ) . '"' . selected( $s['audience'], $cap, false ) . '>' . esc_html( $label ) . '</option>';
		}
		echo '</select></td></tr>';
		echo '<tr><th scope="row"><label for="lbwp-title">' . esc_html__( 'Title', 'living-budget' ) . '</label></th><td><input type="text" id="lbwp-title" class="regular-text" name="' . esc_attr( $n ) . '[title]" value="' . esc_attr( $s['title'] ) . '" /></td></tr>';
		echo '<tr><th scope="row"><label for="lbwp-accent">' . esc_html__( 'Accent color', 'living-budget' ) . '</label></th><td><input type="color" id="lbwp-accent" name="' . esc_attr( $n ) . '[accent]" value="' . esc_attr( $s['accent'] ) . '" /></td></tr>';
		echo '</table>';
		self::submit( __( 'Save changes', 'living-budget' ), true );
		echo '</form>';
		self::foot();
	}

	private static function foot() {
		echo '<p class="description">' . esc_html__( 'Living Budget. Patent pending.', 'living-budget' ) . '</p></div>';
	}

	// -----------------------------------------------------------------------------------------
	// The Living Budget screen.

	public static function handle_checkup() {
		self::guard();
		check_admin_referer( 'lbwp_checkup' );
		$r = LBWP_Client::call( 'POST', '/plugin/checkup', array() );
		LBWP_Client::forget();
		if ( is_wp_error( $r ) ) {
			self::back( 'living-budget', 'error', $r->get_error_message() );
		}
		self::back( 'living-budget', 'success', ! empty( $r['note'] ) ? (string) $r['note'] : __( 'Checkup done.', 'living-budget' ) );
	}

	public static function handle_decide() {
		self::guard();
		check_admin_referer( 'lbwp_decide' );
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
		$done = 'declined' === ( isset( $r['status'] ) ? $r['status'] : '' ) ? __( 'Declined. Living Budget will not suggest it again unless the amount moves.', 'living-budget' )
			: sprintf( /* translators: %s: budget version number */ __( 'Accepted. Your budget is now version %s.', 'living-budget' ), isset( $r['budgetVersion'] ) ? (string) $r['budgetVersion'] : '' );
		self::back( 'living-budget', 'success', $done );
	}

	public static function handle_sync_now() {
		self::guard();
		check_admin_referer( 'lbwp_sync_now' );
		$r = LBWP_Woo::flush();
		if ( is_wp_error( $r ) ) {
			self::back( 'living-budget', 'error', $r->get_error_message() );
		}
		/* translators: %d: number of orders */
		self::back( 'living-budget', 'success', $r ? sprintf( _n( '%d order sent.', '%d orders sent.', $r, 'living-budget' ), $r ) : __( 'Every order is already sent.', 'living-budget' ) );
	}

	public static function handle_history() {
		self::guard();
		check_admin_referer( 'lbwp_history' );
		$r = LBWP_Woo::start_history();
		if ( is_wp_error( $r ) ) {
			self::back( 'living-budget', 'error', $r->get_error_message() );
		}
		self::back( 'living-budget', 'success', __( 'Sending your past orders in the background. This can take a few minutes.', 'living-budget' ) );
	}

	private static function button( $action, $label, $primary = false, $fields = array() ) {
		self::form( $action, 'lbwp-form lbwp-inline' );
		foreach ( $fields as $k => $v ) {
			echo '<input type="hidden" name="' . esc_attr( $k ) . '" value="' . esc_attr( $v ) . '" />';
		}
		self::submit( $label, $primary );
		echo '</form>';
	}

	public static function page() {
		if ( ! current_user_can( self::CAP ) ) {
			return;
		}
		self::head( __( 'Living Budget', 'living-budget' ) );
		if ( ! LBWP_Settings::has_key() ) {
			echo '<p class="lbwp-lead">' . esc_html__( 'See your budget, run a checkup and decide on its suggestions without leaving WordPress.', 'living-budget' ) . '</p>';
			self::connect_card();
			self::foot();
			return;
		}
		$o = LBWP_Client::overview();
		if ( is_wp_error( $o ) || ! isset( $o['account']['name'], $o['license']['tier'], $o['links']['budget'] ) ) {
			echo '<div class="notice notice-error"><p>' . esc_html( is_wp_error( $o ) ? $o->get_error_message() : __( 'Living Budget did not answer as expected.', 'living-budget' ) ) . '</p></div>';
			echo '<p><a href="' . esc_url( admin_url( 'options-general.php?page=living-budget-settings' ) ) . '">' . esc_html__( 'Check the site key in Settings', 'living-budget' ) . '</a></p>';
			self::foot();
			return;
		}
		$tier = 'pro' === $o['license']['tier'] ? __( 'Pro', 'living-budget' ) : __( 'Free', 'living-budget' );
		echo '<p>' . esc_html( sprintf( /* translators: 1: account name, 2: Free or Pro */ __( 'Connected to %1$s. Plugin plan: %2$s.', 'living-budget' ), $o['account']['name'], $tier ) ) . ' ';
		echo '<a href="' . esc_url( $o['links']['budget'] ) . '" target="_blank" rel="noopener">' . esc_html__( 'Open in Living Budget', 'living-budget' ) . '</a></p>';

		echo '<div class="lbwp-card">';
		if ( empty( $o['budget'] ) ) {
			echo '<h2>' . esc_html__( 'Pick a budget', 'living-budget' ) . '</h2><p>' . esc_html__( 'Choose the budget for this site in Living Budget, under WordPress. Then reload this page.', 'living-budget' ) . '</p>';
		} else {
			$b = $o['budget'];
			echo '<h2>' . esc_html( $b['name'] ) . ' (' . esc_html( (string) $b['year'] ) . ')</h2>';
			echo '<p>' . esc_html( sprintf( /* translators: %s: version */ __( 'Budget version %s.', 'living-budget' ), null === $b['latestVersion'] ? '-' : (string) $b['latestVersion'] ) );
			$review = isset( $o['checkup']['review'] ) ? $o['checkup']['review'] : null;
			if ( $review ) {
				echo ' ' . esc_html( sprintf( /* translators: %s: date */ __( 'Last checkup: %s.', 'living-budget' ), wp_date( get_option( 'date_format' ), strtotime( (string) $review['run_at'] ) ) ) ) . ' ' . esc_html( (string) $review['summary'] );
			}
			echo '</p>';
			if ( ! empty( $o['can']['runCheckup'] ) ) {
				self::button( 'checkup', __( 'Run a checkup now', 'living-budget' ), true );
			}
			self::suggestions( $o );
		}
		echo '</div>';
		self::store( $o );
		echo '<p class="description">' . esc_html__( 'Every amount here is worked out by Living Budget.', 'living-budget' ) . '</p>';
		self::foot();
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
		echo '<table class="widefat striped lbwp-table"><thead><tr><th>' . esc_html__( 'Suggestion', 'living-budget' ) . '</th><th>' . esc_html__( 'Now', 'living-budget' ) . '</th><th>' . esc_html__( 'Suggested', 'living-budget' ) . '</th><th>' . esc_html__( 'Your decision', 'living-budget' ) . '</th></tr></thead><tbody>';
		foreach ( $open as $p ) {
			echo '<tr><td><strong>' . esc_html( $p['title'] ) . '</strong><br />' . esc_html( $p['rule_text'] );
			if ( ! empty( $p['model_explanation'] ) ) {
				echo '<br /><em>' . esc_html( $p['model_explanation'] ) . '</em>';
			}
			echo '</td><td data-label="' . esc_attr__( 'Now', 'living-budget' ) . '">' . esc_html( LBWP_Format::money( $p['from_cents'] ) ) . '</td><td data-label="' . esc_attr__( 'Suggested', 'living-budget' ) . '">' . esc_html( LBWP_Format::money( $p['to_cents'] ) ) . '</td><td>';
			if ( $can ) {
				if ( null !== $p['to_cents'] ) {
					self::button( 'decide', __( 'Accept', 'living-budget' ), true, array( 'proposal' => $p['id'], 'how' => 'accept' ) );
				}
				self::button( 'decide', __( 'Decline', 'living-budget' ), false, array( 'proposal' => $p['id'], 'how' => 'decline' ) );
				if ( null !== $p['to_cents'] ) {
					self::form( 'decide' );
					echo '<input type="hidden" name="how" value="edit" /><input type="hidden" name="proposal" value="' . esc_attr( $p['id'] ) . '" />';
					echo '<input type="text" name="amount" size="10" required inputmode="decimal" aria-label="' . esc_attr__( 'Your amount', 'living-budget' ) . '" placeholder="' . esc_attr__( 'Your amount', 'living-budget' ) . '" /> ';
					self::submit( __( 'Accept my amount', 'living-budget' ) );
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
		echo '<div class="lbwp-card"><h2>' . esc_html__( 'Store sales', 'living-budget' ) . '</h2>';
		if ( ! LBWP_Woo::enabled() ) {
			echo '<p>' . wp_kses( sprintf( /* translators: %s: settings link */ __( 'Order sending is off. <a href="%s">Turn it on in Settings</a> to see your store sales here.', 'living-budget' ), esc_url( admin_url( 'options-general.php?page=living-budget-settings' ) ) ), array( 'a' => array( 'href' => array() ) ) ) . '</p></div>';
			return;
		}
		if ( 'USD' !== get_woocommerce_currency() ) {
			echo '<p><strong>' . esc_html( sprintf( /* translators: %s: currency code */ __( 'This store sells in %s. Living Budget counts orders in US dollars only.', 'living-budget' ), get_woocommerce_currency() ) ) . '</strong></p>';
		}
		if ( empty( $o['can']['salesToBooks'] ) ) {
			echo '<p>' . esc_html__( 'These sales are shown here but not counted in a budget. They are counted in a business budget with Living Budget Business or the Pro plugin.', 'living-budget' ) . '</p>';
		}
		if ( ! empty( $o['storeSales'] ) ) {
			echo '<table class="widefat striped lbwp-sales"><thead><tr><th>' . esc_html__( 'Month', 'living-budget' ) . '</th><th>' . esc_html__( 'Net sales', 'living-budget' ) . '</th><th>' . esc_html__( 'Orders', 'living-budget' ) . '</th></tr></thead><tbody>';
			foreach ( $o['storeSales'] as $m ) {
				echo '<tr><td>' . esc_html( wp_date( 'F Y', strtotime( $m['month'] . '-15 12:00:00' ) ) ) . '</td><td>' . esc_html( LBWP_Format::money( $m['netSalesCents'] ) ) . '</td><td>' . esc_html( (string) $m['orders'] ) . '</td></tr>';
			}
			echo '</tbody></table>';
		}
		$status = LBWP_Woo::status();
		echo '<p>' . esc_html( sprintf( /* translators: 1: queued orders, 2: last sent */ __( 'Orders waiting to send: %1$d. Last sent: %2$s.', 'living-budget' ), $status['queued'], $status['last_sent'] ? mysql2date( get_option( 'date_format' ) . ' ' . get_option( 'time_format' ), $status['last_sent'] ) : __( 'never', 'living-budget' ) ) );
		if ( LBWP_Woo::history_running() ) {
			echo ' ' . esc_html__( 'Your past orders are being sent now.', 'living-budget' );
		}
		echo '</p>';
		if ( $status['last_error'] ) {
			echo '<p class="lbwp-bad">' . esc_html( $status['last_error'] ) . '</p>';
		}
		self::button( 'sync_now', __( 'Send waiting orders now', 'living-budget' ) );
		self::button( 'history', __( 'Send past orders', 'living-budget' ) );
		if ( ! empty( $o['ordersFrom'] ) ) {
			echo '<p class="description">' . esc_html( sprintf( /* translators: %s: date */ __( 'Living Budget takes past orders from %s on for this site. Sending an order again never counts it twice.', 'living-budget' ), wp_date( get_option( 'date_format' ), strtotime( $o['ordersFrom'] . ' 12:00:00' ) ) ) ) . '</p>';
		}
		echo '</div>';
	}
}
