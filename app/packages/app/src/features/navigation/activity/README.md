# Activity and workspace attention

The public `index.ts` composes the authorized agent directory. Existing
eligibility counts top-level, non-archived agents once. Needs your input includes
pending permissions and unread failures; Ready to review retains unread completion;
Working stays separate. Browsing acknowledges nothing. Selecting a conversation
uses the existing attention acknowledgement and route.

A **Needs your input** row with a pending question or approval also has **Answer
here**, which shows that conversation's own request cards under the row
([pending input](../pending-input/README.md)). It starts closed. Opening it answers
and acknowledges nothing, and it is offered only once the computer's agent list has
loaded.

**Page layout** (2026-12-01). The page name sits in the window header. A headline above the tabs says how many agents need the person ("2 need you") and, beneath it, how many are ready to review or working. It counts the whole selected scope whichever list filter is open, and appears only once every selected computer has loaded and is reachable: while loading, offline or showing last-known data the page keeps its plain title, so it never says nothing needs you without knowing. Each row shows its state as an icon tile and as words. A project group names its computer once in its header, so its rows do not repeat the computer or the project; the workspace Agents panel, which has no headers, keeps them on the row. No "waiting N min" is shown: a pending approval does not set the host's attention time. Answering in place is unchanged.

The sidebar project badge applies this device's saved hidden-chat exclusions to
the shared root-agent count, scoped by computer and workspace. Hiding or reopening
a chat updates the badge immediately without acknowledging its attention or
changing the host task. Activity and history retain their existing eligibility.

Reading a failed conversation clears its Failed label and attention counts through
the shared protocol status bucket, including the host workspace summary, tabs and
managed children. The lifecycle can remain `error`: the error details and timeline
are preserved, and a later failure raises attention again. Pending permissions
remain actionable. Provider-owned children have no read acknowledgement and keep
their existing failure status. See the [fix and validation record](../../../../../../docs/implementation/failed-chat-attention-20261015.md).

`session-selectors.ts` projects host membership/order and each session's immutable
agent, workspace and task maps. The Activity hooks retain that projection while
those inputs are unchanged, so unrelated timeline or focus updates do not rebuild
items/counts or commit their consumers. The existing model, directory demand and
cleanup, scope/hydration/removal, availability, acknowledgement and host authority
keep their current owners. Selector and actual-hook browser checks establish this
subscription behavior; installed responsiveness and numerical CPU/RAM gains remain
unmeasured.

Both workspace menus offer **Agents needing attention**. The themed alert-circle
item uses `buildHostWorkspaceAttentionRoute` to open the existing workspace with
`?open=attention`. The workspace route waits for focus and layout/workspace
hydration, then uses `openExplorerSidebarView` to reveal **Agents** in Explorer.
The former `/h/[serverId]/workspace/[workspaceId]/attention` route redirects to
that same workspace intent. Attention no longer opens a separate main destination.

`WorkspaceAttentionExplorer` shows input requests, failures and ready work for
the exact computer and workspace. Another computer's matching workspace ID
cannot match this scope. It remains available when Activity is hidden, without
reading navigation visibility or mounting Activity's filters, Live Wire or
schedules. Dense rows reuse the same directory, grouped sections, state/action
labels, error details and availability logic. Loading, offline, stale and empty
states remain distinct. The retained-panel activity gate unmounts the directory
demand while Explorer or its Agents tab is hidden.

**Clear notifications** in the workspace attention heading acknowledges review
indicators through the existing host `clearWorkspaceAttention` operation. It is
scoped to the exact computer and workspace, including its hidden chats; it does
not navigate, archive, stop work, change history, or answer pending permissions.
Rows update from authoritative host updates. The action prevents duplicate
requests, reports failure for explicit retry, rechecks connectivity on dispatch,
and resets its local busy/error state when the scope changes. It is unavailable
when the host is offline/loading or no completion/failure review remains.
See the [implementation and validation record](../../../../../../docs/implementation/workspace-attention-clear-20261024.md).

`workspaceAttentionPanelRegistration` registers the Explorer-only singleton
`workspace_attention` through this feature's public entry. Files, Changes, GitHub
and Agents are the desktop defaults. Layout version 4 appends Agents once to
saved Explorer panes without changing selection, visibility, order, width,
panel state or drafts; a closed GitHub tab in a version 3 layout stays closed.
Closing Agents persists. Explorer's + menu and either workspace menu can restore
it. The desktop rail retains measured label widths and scrolls when needed;
the existing main-pane tab compression and saved dock widths remain unchanged.
Compact Explorer and the wide native dock use the same scoped content and
remember Agents through the existing Explorer tab store; their tab rail scrolls
horizontally. See the [Explorer guide](../../../../../docs/explorer-sidebar.md).

Activity and Explorer share compact lists with section count badges,
two-line saved titles and trailing action labels. Each row remains one keyboard-
and touch-accessible target. Permission requests and failures keep distinct
icons and edge indicators; error details wrap without truncation. The computer
and workspace appear together above focused attention, which omits redundant
project-group headers. Cross-project Activity keeps those headers. The approved concept,
retention map and browser evidence are recorded in the
[panel redesign record](../../../../../../docs/implementation/activity-panel-redesign-20261016.md).

Activity retains its filters, Live Wire and schedules. `view-filter-store.ts`
persists computer, project and optional workspace identity; version 2 migrates
older preferences. Temporary directory hydration does not clear a saved scope.
Opening workspace attention leaves these preferences, sidebar visibility/order,
drafts and running tasks with their existing owners.

The route and authorized directory retain their permission boundaries. The menu
adds no authority and starts no agent. `WorkspaceAttentionScreen` remains an
exported composition with its prior Back/fallback behavior; the legacy route
now uses the redirect above. The earlier receiving evidence is recorded in the
[integration record](../../../../../../docs/implementation/worktree-consolidation-20261011.md).
Current Explorer verification and outstanding acceptance are tracked in the
[implementation record](../../../../../../docs/implementation/explorer-attention-20261013.md)
and [running release ledger](../../../../../../docs/releases/release-test-ledger.md).
Source/browser results and installed-device acceptance remain separate.

| Existing capability                                              | Current entry point / owner                                                   |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Workspace attention from either workspace menu or its old URL    | Workspace `open=attention` intent; Explorer Agents                            |
| Attention eligibility, scope, availability and row actions       | Shared Activity model/hooks/availability and grouped sections                 |
| Conversation acknowledgement and navigation                      | Existing `clearAgentAttentionOnSelect` and host agent-detail route            |
| Activity filters, navigation, Live Wire and schedules            | Existing Activity destination and `view-filter-store.ts`                      |
| Saved Explorer layout, closed-tab recovery and compact selection | Existing workspace layout/panel stores, manifest and semantic Explorer opener |

The current implementation entries are `workspace-attention-panel.tsx`
(`workspaceAttentionPanelRegistration`) and `workspace-attention-screen.tsx`
(`WorkspaceAttentionExplorer`, retained `WorkspaceAttentionScreen`).
`index.ts` exports the panel and content for registry and compact-shell consumers.

Right-click an Activity, workspace attention or Explorer Agents row to copy its
resume command or Amble agent ID, rename, reload or archive it. Shift+F10 and the
context-menu key open the same menu; native long press uses the shared sheet.
Browser menus remain popovers at compact widths. Tab closing and positioning
stay in the tab menu. Opening this menu does not acknowledge or open the chat.

`agent-context-menu.tsx` composes the shared menu primitives. The collection's
single `useActivityAgentActions` owner in `agent-actions.tsx` captures the exact
computer/agent pair, reads the current client before a mutation and adds no
per-row session subscriptions. Rename uses the existing adaptive modal and
update RPC, preserving failed drafts. Reload retains the current epoch cursor
when refreshing history and rejects duplicate in-flight requests. Archive uses
`features/agent-session/agent-archive` with its confirmation, cache and host authority owners.
Copy uses existing provider-native resume templates and clipboard feedback.
See the [implementation and checks](../../../../../../docs/implementation/activity-agent-actions-20261017.md)
for evidence and installed-device limits.
