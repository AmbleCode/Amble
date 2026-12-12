# Workspace tools composition

**Currently hidden.** To offer it again, set `WORKSPACE_TOOLS_SHOWN` to `true` in `shown.ts`. That
one switch adds **Workspace tools** to the workspace menu and lets the
`/h/<serverId>/workspace-tools` route open; while it is off, the route returns to the workspace. The
screen holds the board, environments and cleanup panels, so they are hidden with it.
`WorkspaceToolsCatalog` is not mounted in Settings. The rest of this page describes the tools as
they behave when shown.

Public entry: `index.ts`. `WorkspaceToolsCatalog({ serverId })` embeds the existing
native feature owners in Settings. It supplies its own independent query and
expansion state to `ToolsCatalogDrawer`. The explicit Workspace selector reads only
the selected host's permitted project/workspace directory; it never selects a
default or changes the active workspace. Search matches public labels, provider
names and metadata, and has a distinct no-matches state.

`WorkspaceToolsPanel({ serverId, workspaceId, tool, active?, intent? })` is the
headerless retained composition used by the catalog modal and the existing
`WorkspaceToolsScreen`. The screen retains its contextual route, tool selector and
Back behavior. Project identity always comes from the current canonical workspace.

The composition root supplies common Environment/Board model providers above
Settings and host routes. The catalog creates no second model/journal owner.
The native/compact portal must retain those same contexts. Visited panels survive
search, switches and dismissal.
Board and Cleanup have one model per project and Environment one per workspace. Inactive panels receive explicit inactive props;
Cleanup does not rely on an inherited visibility context. Directory demand and
feature activity include parent visibility, expansion and connection state.
Header Add remains available when collapsed if its other gates permit, and expands
the drawer when it opens a form.

| Capability                                                                           | Retained owner and entry                                                       |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Local tasks, board statuses, notes and column drafts                                 | Public `HostWorkspaceBoardPanel`; Add focuses the existing Add status form     |
| Recipe JSON draft, save/reload, review/run, unknown recovery and explicit connection | Public `HostWorkspaceEnvironmentsPanel`; Add reveals/focuses the recipe editor |
| Cleanup scan, protection reasons, selection, exact review and archive confirmation   | Public `HostWorkspaceCleanupPanel`; Open only, no Add                          |
| Contextual workspace route and return navigation                                     | `WorkspaceToolsScreen`, `WorkspaceToolsMenuItem` and the existing route        |

All Add intents are optional presentation props. They never save, execute, pair,
transition or remove anything. Environment/Cleanup require negotiated capability
plus management/write authority; Board retains project read/write. Offline,
unavailable and denied states do not dispatch feature requests. Host validation and
revocation remain authoritative.

Catalog, admission, seven shared-presentation cases and actual Add bridge checks
pass in the combined selected run and warmed renderer run; receipts are in the
Tools implementation record and release ledger. `catalog-model.test.ts`
covers workspace filtering and admission states. `catalog.browser.test.tsx` covers
composition, explicit selection, provider search, retained drafts, collapse/Add,
host changes, denial and hidden Cleanup activity through instrumented public-owner
boundaries. It does not claim native form appearance or provider acceptance. The
existing real-control Board/Environment/Cleanup browser suites passed at the recorded inputs. The four real catalog composition visuals
also pass. App/config/Desktop types and full Settings/live/installed acceptance
remain pending the shared memory gate.
