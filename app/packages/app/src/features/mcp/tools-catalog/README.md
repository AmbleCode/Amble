# Tools catalog layout

Import `ToolsCatalogLayout` and `ToolsCatalogDrawer` from this module's `index.ts`.
The layout measures its own available width: at least 640px gives two columns,
and narrower Settings details stack the same mounted drawers. It does not use
window width to choose columns. In two columns, open drawers stretch to the same
outer height as their tallest sibling using the existing flex layout. A collapsed
drawer keeps its natural header/subtitle height independently; reopening restores
the shared outer height. Stacked drawers keep their natural heights. No card
height, minimum height or additional measurement is introduced.

Each drawer owns independent expansion, initially open. Supplying `expanded`
makes expansion controlled; `onExpandedChange` reports toggle intent. Query text
is controlled through `query` and `onQueryChange`. The shared SearchField retains
its typing/IME owner, and an external query change updates that editing surface
without replacing the drawer. Callers supply localized title, optional subtitle,
search label, action and children. The clear action reuses the existing localized
Clear search label.

Header, action, optional `toolbar` and search sit outside the list's 360px maximum
scroll viewport. Use the toolbar for explicit scope controls such as a workspace picker.
The action is a sibling of the disclosure toggle. Named scroll regions and the
toggle's expanded/control relationship retain keyboard access. Collapsing hides
the existing body without unmounting children or replacing scroll owners.

Children inherit the intersection of parent panel visibility and expansion. Their
existing owners must honor `usePanelVisible()` for portals, polling and disposal.
An action in the fixed header retains parent visibility while collapsed; a sheet
rendered elsewhere must use its own visibility owner or the expansion callback.
The module does not fetch, filter, create a connection, grant access or decide
which status/no-match state is truthful. The public pure `matchesCatalogSearch`
helper normalizes NFKC/case/whitespace and matches every query token across supplied
public text fields. Host keys, item identity, filtering,
authorization and feature-specific retention stay with the caller. In particular,
diagnostic owners may intentionally discard transient reviews when hidden.

Focused component coverage lives in `drawer.browser.test.tsx`. The coordinating
agent owns execution, integrated appearance checks and the release test ledger.

From the worktree root, the prepared focused checks are:

```powershell
pnpm --dir app/packages/app exec vitest run --project unit src/features/mcp/tools-catalog/search.test.ts --maxWorkers 1
pnpm --dir app/packages/app exec vitest run --project browser src/features/mcp/tools-catalog/drawer.browser.test.tsx --maxWorkers 1
```

The prior coordinating run passed these checks, including eight drawer browser
cases, and four integrated MCP/Workspace source-renderer visual cases. The later
equal-height change adds geometry cases at 640px and 1000px with unequal toolbar
and content, retained independent scroll/query/draft state, independent collapse
and natural stacking on resize. This revision needs fresh coordinating browser,
style and type validation; earlier receipts apply only to their recorded inputs.
Input-bound receipts and limits live in the release ledger and
`docs/implementation/tools-catalog-drawers-20261021.md`.
