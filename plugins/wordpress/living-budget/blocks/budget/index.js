// The block's editor side, plain JavaScript with no build step. The block is drawn on the
// server (see includes/class-lbwp-widget.php); the editor shows that same server preview.
( function ( blocks, element, blockEditor, components, serverSideRender, i18n ) {
	var el = element.createElement;
	var __ = i18n.__;
	var icon = el(
		'svg',
		{ viewBox: '0 0 512 512', xmlns: 'http://www.w3.org/2000/svg' },
		el( 'rect', { width: 512, height: 512, rx: 112.64, fill: '#0a5f5b' } ),
		el(
			'g',
			{ transform: 'translate(98.83 87.04) scale(0.9823)' },
			el( 'path', { d: 'M0 30A30 30 0 0 1 30 0H32A30 30 0 0 1 62 30V266A14 14 0 0 0 76 280H290A30 32 0 0 1 320 312A30 32 0 0 1 290 344H34A34 34 0 0 1 0 310Z', fill: '#fff8f1' } ),
			el( 'path', { d: 'M121.6 144.4Q128 138 134.4 144.4L172.4 182.4Q177 187 177 193.5L177 250.4Q177 260 167.4 260L88.6 260Q79 260 79 250.4L79 193.5Q79 187 83.6 182.4Z', fill: '#ffb04d' } ),
			el( 'path', { d: 'M247.8 31.3Q256.5 23 265.2 31.3L314.4 78.6Q320 84 320 91.8L320 250.4Q320 260 310.4 260L202.6 260Q193 260 193 250.4L193 91.8Q193 84 198.6 78.6Z', fill: '#ff8a6b' } ),
			el( 'path', { d: 'M233 260V198A24 24 0 0 1 281 198V260Z', fill: '#0a5f5b' } )
		)
	);
	blocks.registerBlockType( 'living-budget/budget', {
		icon: icon,
		edit: function ( props ) {
			return el(
				'div',
				blockEditor.useBlockProps(),
				el(
					blockEditor.InspectorControls,
					null,
					el(
						components.PanelBody,
						{ title: __( 'Living Budget', 'living-budget' ) },
						el( components.TextControl, {
							label: __( 'Title (leave empty for the one in settings)', 'living-budget' ),
							value: props.attributes.title,
							onChange: function ( v ) {
								props.setAttributes( { title: v } );
							},
						} )
					)
				),
				el( serverSideRender, { block: 'living-budget/budget', attributes: props.attributes } )
			);
		},
		save: function () {
			return null;
		},
	} );
} )( window.wp.blocks, window.wp.element, window.wp.blockEditor, window.wp.components, window.wp.serverSideRender, window.wp.i18n );
