# Sidebar collapse

The desktop sidebar's collapse button (panel glyph, end of the first nav row). It lives here so
`components/left-sidebar.tsx` and `components/headers/sidebar-close-button.tsx` hold only one
call site. Compact overlays keep the shared `SidebarCloseButton`.
