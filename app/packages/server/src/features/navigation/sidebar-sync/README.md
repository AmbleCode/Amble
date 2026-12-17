# Sidebar presentation sync

The websocket composition owns one `SidebarSyncService` and its separate atomic
`sidebar-preferences.json` file in the daemon home. Sessions inject that owner
through `SessionOptions.sidebarSync`; no route constructs persistence.

`sidebar.sync.exchange` merges independent stamped entries by clock, then source
ID in code-unit lexical order. Equal stamps retain the stored entry. Null values
remain tombstones, and first-use seed is ignored after initialization. A host
serializes exchanges and validates both patches and the bounded merged document.
Clients retain offline edits and replay their original stamps after reconnect;
bridging a winner to another host does not create a new timestamp.

Global presentation can contain opaque path/project identifiers and group names.
Both request and response require `daemon.manage`. The live owner check excludes
Developer and app-only sessions, revalidates remote principals before access and
around asynchronous storage, and runs again at final session delivery. Revocation
after the atomic-write admission point suppresses data delivery; an already admitted
rename can finish. Errors expose fixed codes only. Old hosts omit `sidebarSync`;
updated SDKs send no exchange without the marker. Existing directory sync retains
its own methods, preferences, grants and lifecycle.

Pin and order entries are narrower than the rest: the document is shared by everyone with
`daemon.manage`, so they are accepted and returned only when the request sets `lists` and the
session is on this computer or was admitted as the account this host is signed in to
(`allowsSidebarSyncLists`, advertised as `sidebarSyncLists`). Clients that do not ask, including
older ones, never receive them.
