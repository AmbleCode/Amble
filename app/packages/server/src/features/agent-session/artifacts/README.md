# Agent artifacts

Documents an agent publishes for a conversation: reports, plans, diagrams and
dashboards that open beside the transcript instead of being re-read from a tool
result. This feature owns artifact persistence and the artifact actions. It does
not own sharing links, comments, agent execution or file observation.

## Host model

`createArtifactsService` owns one host-shared service. Artifacts persist to
`$PASEO_HOME/artifacts/state.json` through the existing private atomic writer.
An artifact holds its kind, title, timestamps, archive state and an ordered
version list; version content is stored inline.

The store is bounded by artifact count, versions per artifact, content bytes and
serialized state size. Exceeding a bound returns `ARTIFACTS_LIMIT`. Corrupt or
oversized storage fails closed as `ARTIFACTS_UNAVAILABLE` and the file is never
silently replaced, so a damaged artifact library cannot be mistaken for an empty
one.

Publishing content identical to the current version does not add a version. It
returns the current version with `deduped: true` and leaves `updatedAt` alone.
Publishing older content again does add a version, so an artifact can be
reverted. The kind is fixed at the first version.

Archived artifacts stay readable and listable with `includeArchived`, but they
cannot receive new versions until they are restored. Deleting removes the
artifact and every version. A deleted or missing artifact reports `ARTIFACTS_NOT_FOUND`
with the calm message "This artifact is no longer available."; `publish_artifact` returns
that removal as a non-error result, and a source file deleted on disk is reported the same
way, so an agent's turn continues and a later publish works normally. Open viewers and
`show_page` cards show the same calm state instead of an alert.

## Live pages

An `html` artifact is a live page: the agent keeps publishing versions to the same
id, and the page keeps a little data of its own that survives those versions. It
reaches it as `window.amble.storage` (`get`, `set`, `remove`, `keys`). The data is
one private file per artifact under `$PASEO_HOME/artifacts/data/`, named by hash,
so saving does not rewrite `state.json` and an older host still reads the library.

`data.get`, `data.set` and `data.remove` are bounded to 256 KiB per value, 256 keys
and 1 MiB per page. Values must be JSON. Non-HTML artifacts keep no data, archived
pages are read-only, and deleting an artifact deletes its data. The host advertises
`features.artifactPageData`; the viewer offers an older version read-only.

The host never renders a page. The app runs it in its sandboxed HTML frame with no
network, and the only thing the page can ask for is its own data.

The same page can run inside a reply: the Bot calls `show_page` with the id after
publishing, and the app draws the live page in the conversation with the same frame,
storage and read-only rules. The host still renders nothing; `show_page` only checks
the id's shape. A page the host does not have, or an item that is not an HTML page,
shows a short failure instead of running anything.

## Kept files

A person's own copy of an attachment with a note (`kept.ts`, `kept.*` actions, host flag
`features.artifactKeptFiles`). Any file type, up to the upload limit. The copy is made from a
finished upload into `$PASEO_HOME/uploads/kept/<id>/`, so the upload download route opens it; the
index is `$PASEO_HOME/artifacts/kept.json`. The artifact store limits above do not apply. The
same authority and write fence apply.

## Authority

`handle(input, authority)` requires a current session authority. It asserts
`assertDeveloper` before parsing, and `assertCurrent` as the final fence before
each write and before any result leaves the host. Mutations are serialized
through one queue so two sessions cannot interleave versions.

## Checks

`service.test.ts`, `store.test.ts`, `page-data.test.ts`, `tools.test.ts`,
`tool-results.test.ts`.

## Entry points

Import `index.ts`. No timers, listeners or processes are started by import.

## Host wiring

The daemon owns one host-shared service in `workspace-management/host.ts`. The
session routes `artifacts.request` under the `workspace.write` permission and
emits `artifacts.response`; `features.artifacts` is advertised only to sessions
that allow workspace management. `publish_artifact` in
`server/agent/tools/paseo-tools.ts` lets an agent publish a file it wrote.

The app reads artifacts through `DaemonClient.artifacts()` and shows them in the
Artifacts page's Published source.
