<?php
/**
 * The budget widget: a block (living-budget/budget) and a shortcode ([living_budget]). It is
 * drawn on this server from Living Budget's answer, so the page holds only the figures, never
 * the key. Only signed in users the settings allow can see it; everyone else sees nothing.
 *
 * @package LivingBudget
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class LBWP_Widget {
	public static function init() {
		add_shortcode( 'living_budget', array( __CLASS__, 'shortcode' ) );
		add_action( 'init', array( __CLASS__, 'register' ) );
	}

	public static function register() {
		wp_register_style( 'lbwp-widget', LBWP_URL . 'assets/widget.css', array(), LBWP_VERSION );
		register_block_type( LBWP_DIR . 'blocks/budget', array( 'render_callback' => array( __CLASS__, 'render_block' ) ) );
	}

	public static function shortcode( $atts ) {
		$atts = shortcode_atts( array( 'title' => '' ), $atts, 'living_budget' );
		return self::render( (string) $atts['title'] );
	}

	public static function render_block( $attributes ) {
		return self::render( isset( $attributes['title'] ) ? (string) $attributes['title'] : '' );
	}

	public static function can_see() {
		return is_user_logged_in() && current_user_can( LBWP_Settings::audience() );
	}

	public static function render( $title = '' ) {
		if ( ! self::can_see() || ! LBWP_Settings::has_key() ) {
			return '';
		}
		wp_enqueue_style( 'lbwp-widget' );
		// The figures are private: ask page caches not to keep this page.
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedConstantFound -- The name page cache plugins look for.
		}
		$title  = '' !== $title ? $title : (string) LBWP_Settings::get( 'title' );
		$accent = sanitize_hex_color( (string) LBWP_Settings::get( 'accent' ) );
		$o      = LBWP_Client::cached_overview();
		$html   = '<div class="lbwp-budget" style="--lbwp-accent:' . esc_attr( $accent ? $accent : LBWP_Settings::DEFAULT_ACCENT ) . '">';
		$html  .= '<h3 class="lbwp-title">' . esc_html( $title ) . '</h3>';
		if ( is_wp_error( $o ) ) {
			return $html . '<p class="lbwp-muted">' . esc_html__( 'The budget is not available right now.', 'living-budget' ) . '</p></div>';
		}
		if ( empty( $o['budget'] ) ) {
			return $html . '<p class="lbwp-muted">' . esc_html__( 'No budget is picked for this site yet.', 'living-budget' ) . '</p></div>';
		}
		$b     = $o['budget'];
		$html .= '<p class="lbwp-muted">' . esc_html( sprintf( /* translators: 1: budget name, 2: year, 3: version */ __( '%1$s, %2$s, version %3$s', 'living-budget' ), $b['name'], (string) $b['year'], null === $b['latestVersion'] ? '-' : (string) $b['latestVersion'] ) ) . '</p>';
		$open  = array();
		foreach ( isset( $o['checkup']['open'] ) ? $o['checkup']['open'] : array() as $p ) {
			if ( 'open' === $p['status'] ) {
				$open[] = $p;
			}
		}
		if ( $open ) {
			$html .= '<ul class="lbwp-list">';
			foreach ( array_slice( $open, 0, 5 ) as $p ) {
				$html .= '<li><strong>' . esc_html( $p['title'] ) . '</strong>';
				if ( null !== $p['to_cents'] ) {
					$html .= ' <span class="lbwp-amount">' . esc_html( sprintf( /* translators: 1: amount now, 2: suggested amount */ __( '%1$s to %2$s', 'living-budget' ), LBWP_Format::money( $p['from_cents'] ), LBWP_Format::money( $p['to_cents'] ) ) ) . '</span>';
				}
				$html .= '<br /><span class="lbwp-muted">' . esc_html( $p['rule_text'] ) . '</span></li>';
			}
			$html .= '</ul>';
			if ( current_user_can( LBWP_Admin::CAP ) ) {
				$html .= '<p><a class="lbwp-button" href="' . esc_url( admin_url( 'admin.php?page=living-budget' ) ) . '">' . esc_html__( 'Review suggestions', 'living-budget' ) . '</a></p>';
			}
		} else {
			$html .= '<p>' . esc_html__( 'The budget is on track. Nothing to decide.', 'living-budget' ) . '</p>';
		}
		if ( ! empty( $o['storeSales'] ) ) {
			$m     = $o['storeSales'][0];
			$html .= '<p class="lbwp-muted">' . esc_html( sprintf( /* translators: 1: month, 2: amount */ __( 'Store sales in %1$s: %2$s', 'living-budget' ), wp_date( 'F Y', strtotime( $m['month'] . '-15 12:00:00' ) ), LBWP_Format::money( $m['netSalesCents'] ) ) ) . '</p>';
		}
		return $html . '</div>';
	}
}
