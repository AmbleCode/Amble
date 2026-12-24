# VS Code persistence owner adapter

Public entry: `index.ts`. Producer browser-only entry:
`app/packages/vscode/src/studio-persistence/browser.ts`. Extension serializer and
controlled reload entry: `app/packages/vscode/src/studio-persistence/index.ts`.

`createStudioAsyncStorage({api:boot.api,fallback})` implements the AsyncStorage
methods used by foundation owners, with optional callbacks and bulk/merge APIs.
Approved records go synchronously to VS Code `getState/setState` in the explicit
`{namespace:"amble.studio.ui",version:2,entries}` schema. Owner JSON bytes, versions,
migrations, validation and hydration stay unchanged. Each transaction reads the
current shared snapshot so independent owners cannot overwrite other keys.

No snapshot, file content, credential, owner pairing or registry is sent through
the public message channel. The reviewed keys are in `policy.ts`. Dynamic source
drafts use the existing editor's exact `amble.file-draft.v1:[serverId,cwd,path]` key.
Relative paths and absolute paths inside that root are accepted; malformed,
traversing, outside-root and credential-file keys stay in their existing private
backing owner. This is storage routing, not permission to read/save any file.
Limits are 4096 records, 4 MiB UTF-8 per value and 16 MiB total; a limit/write
failure rejects without replacing prior work. Errors never include values/keys.
Higher snapshot versions fail closed rather than overwrite future saved work.

`fallback` is the parent's explicitly selected existing browser-origin AsyncStorage
implementation. Unknown keys stay there; no implicit migration, export, enumeration
of their values or broad clear occurs. With no private backing, unapproved reads
and writes fail with `AMBLE_STUDIO_PERSISTENCE_PRIVATE_OWNER_REQUIRED`. Approval of
one UI key never authorizes account/provider/registry storage in VS Code state.

## Exact parent overlay integration

Parent owns the AsyncStorage Metro hook and bootstrap composition. Instantiate
one storage object before importing foundation owner modules, preserving the boot
handoff for RootApp:

```ts
import { createStudioAsyncStorage } from "@/features/app-development/vscode-studio/persistence";
// boot is the explicitly injected Studio boot; fallback resolves the original
// browser AsyncStorage implementation without resolving this overlay recursively.
const storage = createStudioAsyncStorage({ api: boot.api, fallback });
export default storage;
```

The normal app import resolves this overlay only when `AMBLE_WEB_PLATFORM=vscode`
and `platform===web`. RootApp consumes the same boot once; do not consume/remove
it in the overlay before root composition. The explicit boot port can be captured
from the bootstrap handoff before app imports, then passed to this adapter.
Do not alias private storage to the old `createStudioStorage` list-based model.

Existing owners then compose unchanged:

| Owner                                     | Exact persisted key                       | Retained behavior                                                                                                                                      |
| ----------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Composer `stores/draft-store/index.ts`    | `amble-drafts`                            | Schema/version migration, lifecycle, attachments metadata, 200 ms checkpoints, explicit `flushDraftStorePersistence`.                                  |
| File pane `file-pane/pane.tsx`            | `amble.file-draft.v1:[serverId,cwd,path]` | Real FileEditorModel observations/revisions, current authorized read before recovery, conflict and failure states, removal after saved/reloaded draft. |
| Workspace tabs/layout                     | `workspace-layout-state`                  | Existing partialization, selected panes, tab/draft setup and schema migration.                                                                         |
| Files/Changes panel                       | `panel-state`                             | Existing tree expansion, checkout context and panel preferences.                                                                                       |
| Selected work                             | `amble:last-workspace-route-selection`    | Actual host/workspace selection restoration.                                                                                                           |
| Settings/sidebar/create-agent preferences | Exact keys in `policy.ts`                 | Existing owner schemas and save behavior.                                                                                                              |

Attachment **metadata** survives composer checkpoints; actual attachment blobs
remain with the existing IndexedDB attachment owner. This adapter does not move
blob bytes or claim new VS Code-restart availability for those blobs. Binary
spreadsheets have retained in-memory drafts only in the foundation; this adapter
does not add workbook draft termination persistence.

## Controlled reload and shutdown

`mountStudioPersistenceCheckpoint({sessionId,subscribe,postMessage,
flushComposerDrafts,flushFileDrafts})` runs actual owner flush callbacks, replying
with only `saved` or `failed` on `amble.studio.persistence`. The extension's
`createStudioCheckpointController` waits for that response, bounds the wait and
refuses stale/replayed/foreign-session messages. Parent must await
`controller.checkpoint()` before controlled reload; on failure preserve the tab
and explain that its checkpoint did not complete.

Composer uses `flushDraftStorePersistence`. The file owner now exports
`flushFileDraftPersistence` through `file-pane/editor/index.ts`: it drains actual
active persistence owners, hydration and queued writes before checkpoint
acknowledgement. Studio presentation composes both callbacks above renderer
recovery. A failed drain preserves the renderer and pending edits. Pagehide alone
does not qualify abrupt termination.

`readStudioRestoredTab({isTrusted,state,route})` validates VS Code serializer state.
Parent registers a serializer for its exact Studio panel type and reattaches the
normal boot/controllers. Untrusted workspaces receive no restored draft data.
Keep restored source out of HTML and logs; VS Code's own webview state is restored
through `getState`, not through public initialization messages.

## Verification and remaining acceptance

Focused tests exercise actual foundation composer persistence/schema and file
editor recovery against VS Code state. They prove saved checkpoints reload,
changed host content yields a conflict, wrong host/project cannot overwrite a
document, and unavailable host observations preserve recovery bytes. Protocol
tests cover checkpoint ownership/failure/timeouts and public-message privacy.

The parent overlay, file-owner drain and serializer are composed. Candidate11
installed Windows acceptance proves controlled reload of a genuine unsaved
conflict draft without overwriting independent host contents. Abrupt editor
restart, attachment-origin durability and other platforms remain unqualified. Saved host/account/provider/private connections retain their owners;
no broader persistence parity is claimed from a pure model or fixture.
