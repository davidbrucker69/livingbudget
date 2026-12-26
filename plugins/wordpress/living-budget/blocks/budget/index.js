// The block's editor side, plain JavaScript with no build step. The block is drawn on the
// server (see includes/class-lbwp-widget.php); the editor shows that same server preview.
( function ( blocks, element, blockEditor, components, serverSideRender, i18n ) {
	var el = element.createElement;
	var __ = i18n.__;
	var icon = el(
		'svg',
		{ viewBox: '0 0 64 64', xmlns: 'http://www.w3.org/2000/svg' },
		el( 'path', { d: 'M8 53V37L16 30L24 37V53Z', fill: '#f7b63f' } ),
		el( 'path', { d: 'M24 53V26L32 19L40 26V53Z', fill: '#c93426' } ),
		el( 'path', { d: 'M40 53V17L48 10L56 17V53Z', fill: '#0e6f6b' } )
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
