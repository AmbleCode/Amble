# Native development workflow composition

Public entry: `features/native-builds/native-development-workflows/index.ts`. This module composes
the existing connected source, native preview, readiness and StoreSubmissionSession
owners. It adds no independent orchestration core, transport, account or build executor.

`createNativeDevelopmentHost(options)` returns createSession and platform export support.
Host DI supplies server identity/data directory/environment, current resolveWorkspace,
native inspectTarget/inspectInventory, connected verifyReceipt, native acquireMutation
and optional inspectFlutterEnvironment. Session DI supplies original actor authority,
the incumbent createExporter port and correlated emit. Entry points allocate no workspace
or runtime manager of their own.

`host.ts` resolves exact project/workspace placements and host-issued target metadata.
Connected receipt source/target/digest must match the requested binding. Local readiness
uses the same peer and no synthetic synchronized digest. Current actor, transport,
registry/root and permission checks survive every awaited operation; target selection
verification is separated from cheap authorization to avoid repeatedly running inventory
probes. Export remains Release; ordinary native build configuration and Expo Live/Bundled
selection retain their existing owners.

`readiness.ts` injects native target requirements, current source verification, passive
configured storage, desktop-session checks, Flutter readiness and direct export-port
inspection. `readinessTargetRequirements` keeps build prerequisites separate from
simulator/device prerequisites. An export doctor's inspection DTO is not stored as an
executable release review.

Bootstrap creates the host from its existing workspace/project registries, shared
FileObserver/native host and connected receipt owner. Session composes its service
adapters using the existing StoreSubmissionSession environment/process authority.
Replacing a host/service revokes prior adapters; cleanup awaits owned work. Websocket
flags are additive: connectedBuildLiveSync, nativeRuntimeConsole, nativeBuildTimeline,
nativeFlutter, nativeBuildReadiness and nativeArtifactExport are independently advertised
where the actual service/driver, platform and permissions support them. Request opt-ins
retain strict old response shapes; no connection method or saved pairing is replaced.

Session/Developer policy checks approved project access before dispatch and again on
egress. Export also requires Publish authority. Watch events use host-assigned IDs bound
to the original physical source before early delivery. Readiness cancellation uses its
source-private namespace. Neither paired access nor a hidden UI grants these operations.

The app mounts connected targets inside `app-preview/native-panel.tsx` through
`native-connected-sync.ts` and `native-connected-target-tools.tsx`; the old paired-Mac
destination button/picker was removed on 2026-12-15. `native-connected-build-tools.tsx`
stays attached to the selected connected Mac target, including build readiness, signed IPA
export and Publish. The actual preview controls remain retained while tools receive
freshness/visibility independently. Before new export effects the source owner pauses
automatic sync, settles current work and verifies both peers; the app also fences current
connection generations. Normal Publish remains reachable through its existing review.

See the [connected-build](../connected-build/README.md),
[native preview](../native-app-preview/README.md),
[readiness](../native-build-readiness/README.md) and
[IPA export](../native-artifact-export/README.md) guides for their public contracts.
The [coordinator receipt](../../../../../../output/capmac-development-workflows/validation-2026-10-24T05-59-15-475Z/receipt.json) records passing focused server/client/protocol,
118 app unit tests, corrected shared browser checks and all five lane/primary lint.
Protocol/client/desktop type checks and architecture pass. Server types retain the
installed MCP maxToolInputElements mismatch; app types were memory-guard stopped without
a TypeScript diagnostic and have not passed. Installed receiver/Mac/SDK/device acceptance
remains separate. The
[implementation record](../../../../../../docs/implementation/capmac-development-workflows-20261024.md)
links the plan and exact lane manifests.
