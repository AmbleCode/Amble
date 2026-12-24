# Connected Mac builds

Public entry: `features/native-builds/connected-build/index.ts`. This feature transfers admitted saved
source between two already-connected, explicitly authorized workspaces. It does not
create a repository, grant, shell command or independent build executor. After sync,
the selected Mac's native preview and Publish owners perform the actual work.

Both peers must advertise `connectedBuild`; continuous updates additionally require
`connectedBuildLiveSync` on both connections. Session composition binds the original
actor, session lifetime, exact project/workspace placements and current read/write and
source-trust authority. Every async result and outgoing reply rechecks those bindings.
The transfer itself works between supported host platforms; Mac-only build readiness,
signed IPA export and Publish checks remain on their own macOS owners. Native preview
uses this path automatically for a selected connected target (a Mac for iOS simulators,
any connected host for Android emulators) without a second Mac/workspace picker.

Capture includes saved modified and eligible untracked source, preserving bytes. The
canonical manifest binds paths, hashes, sizes and supported executable modes to both
peer identities. Private files, credentials, dependencies and build caches stay local.
Transfer uses bounded chunks and a private staged store, verifies complete content,
then applies through the existing filesystem gateway's revision fences. Deletions affect
only previously acknowledged files belonging to that source binding. Destination edits
and unrelated Mac files are preserved or reported as conflicts.

An interrupted application has a durable pending journal and cannot yield a successful
receipt. Check and recovery verify live target content; readiness also requires current
source verification. A receipt identifies synchronized files, not a compiled artifact.
Native build and source materialization share the native workspace mutation guard.
Only a negotiated live commit supplies `includeLiveSync:true` and waits up to 90 seconds
for that guard before opening a new pending journal. It rechecks current authority and
target CAS after the wait; cancellation reaches the wait. Manual commits retain the
previous immediate BUSY behavior. No transaction callback or exactly-once build claim is
added. `verifyTargetReceipt({workspaceId,receipt},authority)` provides read-only,
reentrant verification for export while its existing native reservation is held.

The client bridges existing authenticated connections. The app's public
`features/native-builds/connected-build/index.ts` injects existing native preview and Publish controls;
it does not open service URLs or execute client-supplied commands. Publish is pinned to
the synchronized current tree and retains normal destination setup, review and release
confirmation. It never silently restores a different saved branch choice. The optional
selected-target `renderBuildActions` / `renderBuildTools` slots compose the actual Mac
readiness and export owners. Same-target native preview, tool drafts, export operations
and dialogs remain mounted through resync; a stale receipt disables new effects.

## Continuous saved-source updates

Enable automatic updates only after reviewing and synchronizing an exact source/Mac
workspace binding. `model.ts` and `auto-update.ts` serialize the existing capture,
review, chunk and commit workflow, with one dirty follow-up watermark. Unchanged content
is verified without another target journal. This is source-only observation: the feature
never writes back to the source or starts another build executor or SSH connection.

`source-watch.ts` subscribes through the injected recursive FileObserver, before final
snapshot verification closes the enrollment race. Watch roots use absolute exclusions.
Private content, `.git`/`.amble`, dependencies and build noise do not transfer. Flutter
host-generated package paths are excluded while authored pubspec/lock/metadata, Dart,
assets and `ios/Flutter` source configuration remain eligible. Windows supports ordinary
wrapper executable conventions; custom POSIX executable metadata remains unavailable.

New actions are `watch-start {includeLiveSync:true,snapshotId}`, `watch-ack {watchId,
sequence}` and `watch-stop {watchId}`. The host assigns the subscription ID through
SessionDelivery. `connected.build.watch` carries exact peer/workspace identity and a
bounded sequence plus changed/paused state and fixed diagnostic; it contains no paths,
source bytes or raw errors. The SDK `connectedBuild.watch` subscribes before requesting
start, retains bounded early events, and returns an awaited stop handle. No healthy-watch
timer captures full source snapshots.

`ConnectedBuildOptions` injects `fileObserver`, `subscribeScopeChanges`, current workspace
resolution and the existing `acquireMutation` guard. The feature Session receives
`delivery`, `liveSupported` and optional `watchCreated({source,watchId,workspaceId})`
returning policy cleanup. This registers original-source Developer egress before early
events, without granting access. Subscription limits include in-flight starts.

Conflicts, exclusion drift, private-source policy failures and unknown/interrupted
outcomes pause automatic updates for actual review or existing Check/Recover. Stop,
hide, selection changes, disconnect/generation replacement, revocation and disposal close
owned observation/timers and fence late work. Selection and source drafts survive.
Publish/export pre-effect verification pauses observation, waits for current sync and
revalidates original source plus live target; a last acknowledgement alone is insufficient.
Mac Metro or the existing native/Flutter watcher applies the materialized changes.

On the enrolled development Mac, new workspaces, staged source, temporary data and
native outputs must follow the existing external-volume/`amble-build` procedure. Windows
fixtures do not establish that storage or real Xcode acceptance. See the
[prior implementation record](../../../../../../docs/implementation/capmac-build-workflows-20261023.md)
for historical evidence. The
[new development workflow record](../../../../../../docs/implementation/capmac-development-workflows-20261024.md)
and [sync validation manifest](../../../../../../output/capmac-development-workflows/sync/validation.json)
describe the added slice. The [coordinator receipt](../../../../../../output/capmac-development-workflows/validation-2026-10-24T05-59-15-475Z/receipt.json) records 38 passing
server tests, 2 passing connected browser tests and passing owned lint. Shared protocol/
SDK checks also pass. Full app/server type gates remain incomplete; fixtures do not
establish real Windows-to-Mac execution, installed receiver or mixed-peer acceptance.
