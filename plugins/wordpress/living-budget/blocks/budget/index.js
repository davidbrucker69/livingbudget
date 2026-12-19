// The block's editor side, plain JavaScript with no build step. The block is drawn on the
// server (see includes/class-lbwp-widget.php); the editor shows that same server preview.
( function ( blocks, element, blockEditor, components, serverSideRender, i18n ) {
	var el = element.createElement;
	var __ = i18n.__;
	blocks.registerBlockType( 'living-budget/budget', {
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
