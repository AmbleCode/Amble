# Chat and workspace list sync

General Settings exposes **Sync chat and workspace lists**, scoped to this device.
It is enabled by default. Everything it syncs travels through the person's own
connected hosts: chat visibility through host agent metadata, and pins, list order
and sidebar preferences through the host's sidebar document. No sign-in is needed.
The setting is local; turning it off never changes another device's preference.

Updated Hosts also synchronize sidebar expansion, grouping and filters through
`sidebar-sync/index.ts`. The existing sidebar-view, collapsed-section and named
project-group stores remain the UI owners. Their watcher runs while enabled even
offline, persists stamped edits, and forwards accepted stamps unchanged between
connected Hosts. First use seeds an empty Host; an established Host supplies its
saved preferences. Disabling keeps this device's current view and stops capture
and exchange. Re-enabling consumes shared state; edits made while disabled are
not uploaded to established Hosts. An empty Host can still seed existing local
preferences on first use.

`sidebarSync` is optional and requires the updated Host daemon and its existing
Owner authority (`daemon.manage`). Restricted developer/app-only sessions receive
neither the capability nor global presentation data. Old Hosts keep existing
chat/account sync and local sidebar behavior. Once this device has joined shared
sidebar state, absent computers/labels no longer erase saved filters; local-only
devices retain existing catalog cleanup. Cleanup waits for policy hydration.
The phone's computer selector, primary-navigation expansion, drafts, pane layout,
selected work and running tasks remain with their device-local owners.

The bounded protocol is `@getpaseo/protocol/sidebar-sync` at beta.152. Higher
logical clock, then source ID, resolves a field conflict; null retains a deletion.
Named project groups are one atomic field. Local persistence has a separate 4 MiB
budget and retains the previous durable envelope on refusal, with the existing
Settings save warning. Host persistence/authorization belong to the
[server feature](../../../../server/src/features/navigation/sidebar-sync/README.md).
See [scope and verification](../../../../../../docs/implementation/sidebar-sync-20261016.md).

The authorized host directory supplies existing and newly created workspace-root
chats whether list sync is on, off or signed out. A missing account chat entry
means no visibility choice has been made; it never implicitly closes that chat.
The host is the source of truth for shared chat visibility. Explicit opens and
closes go to its authenticated agent metadata RPC, then its directory broadcast
updates participating devices. Account open/hidden entries, including cached
and signed-out backup entries, cannot close or reopen chats.
Closing an ordinary chat's tab archives it(see agent-lifecycle.md), and
archiving applies on every device. Archive finished agents does the same for every
finished chat except Bot chats. Closing a Bot chat's tab only dismisses the view. When sync is off, those dismissals stay on this device
and survive reload; new chats continue to appear. Same-workspace subagents retain their
existing track and manual-open behavior.

## Pins and list order

`sidebar-sync/lists.ts` maps the existing stores onto entries of the sidebar document.

| Presentation                          | Entry                                                  |
| ------------------------------------- | ------------------------------------------------------ |
| Pinned chat                           | `["pin","chat",workspaceKey,agentId]`                  |
| Pinned project                        | `["pin","project",projectKey]`                         |
| Project order, pinned workspace order | `["order","projects"]`, `["order","pinnedWorkspaces"]` |
| Workspace order within a project      | `["order","workspaces",projectKey]`                    |

Rules that keep this from losing anything:

- A missing entry never clears a pin or an order. Unpinning writes a null entry.
- Keys only this device knows about are kept when a synced order is applied.
- The sidebar appends newly discovered projects and workspaces to its lists by itself.
  That is not stamped, so a fresh install cannot replace a saved order with its default.
- Values a device held before upgrading are offered once, at clock 0, and only for keys
  with no entry.
- A synced chat pin waits until the chat appears in an authorized host session.
- A detached window neither reads nor applies pins and order.

Pins and order name projects, so unlike the rest of the document they stay with one person:

- The app sends and accepts them only for its own computer, or one that admitted it through
  the signed-in account (`sidebar-sync/own-computers.ts`), and only when that host
  advertises `sidebarSyncLists`.
- The host accepts and returns them only for requests with `lists`, from a session on the
  computer itself or a device signed in to the host's account. A device paired by
  invitation, including with Full Access, does not take part.

A device that shares no such host with another keeps its pins and order to itself.
Drafts, panes, terminals, app previews, files and the active route stay device-local.

## Host chat visibility

`host-chat-watch.tsx` composes the hydrated layout/session stores, with no account
requirement. `host-chat-sync.ts` sends only explicit gestures, serializes writes
per host, and suppresses outgoing writes while applying host state. Hydration,
directory reconciliation, tab moves, and a missing chat are never close gestures.
Moving a chat to a new window persists a separate local source exclusion.
A detached window applies shared closes but never opens a chat from the host list, and
runs no account list exchange: both would copy chats shown in other windows into it.
Host refreshes respect that placement; explicit reopen clears the exclusion.
The legacy account projection still reports a moved chat as open, so the source
window cannot close it on older account clients.
New root chats default to visible; subagents without an explicit shared visibility
choice retain their track/manual-open behavior. Archived history keeps its owner.

The host persists `lyre.chat.visibility` as a bounded JSON label containing a
boolean and a change id through the existing `update_agent_request` contract.
The host's agent lifecycle lane orders writes; live and stored-only records both
broadcast only after persistence. No provider is resumed, archived or stopped.
No RPC permission is broadened: the existing host authorization still decides
who may update metadata, and app-only viewers have no agent directory access.

`host-chat-store.ts` persists unsent gestures separately from account snapshots.
An offline retry addresses the exact host/workspace/agent and keeps a newer local
reopen ahead of an older acknowledgement. Responses from a replaced client or
after disposal cannot clear pending work. Acknowledgements that precede their
directory delivery do not briefly reopen a closed tab; the next host visibility
change releases that acknowledgement fence. Disabling sync retains local
dismissals; re-enabling consumes the host state and does not upload gestures made
while disabled. Drafts, focus, pane structure and non-agent tabs stay local.

## Ownership and authority

`index.ts` is the UI entry point. `watch.tsx` composes the host chat watcher and
`sidebar-sync/watch.tsx`; the sidebar engine owns exchange, retry and disposal.
Incoming state never pairs, navigates, archives, stops or grants access.

## The older account copy

Before 0.2.6, pins and list order were saved with the signed-in account through
`exchange_account_list_state`. `sidebar-sync/account-copy.ts` reads that copy once per
device and account and offers it to the sidebar document. That read is the only
remaining use of the service: `transport.ts` refuses a request carrying changes or a
seed. Edits an older version had queued but not sent are included, and a backup left
by an older version is dropped without being restored.

The account protocol, the Main bridge and the local storage envelope in `storage.ts`
remain so the read works and older envelopes still parse. They can be removed once
the service no longer holds any saved lists.
