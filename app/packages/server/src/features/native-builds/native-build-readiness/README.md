# Project-aware native build readiness

Public entry: `features/native-builds/native-build-readiness/index.ts`. This feature inspects one exact
computer/project/workspace/target and intent: simulator preview, native build, or signed
iOS export. It composes current source, native/toolchain, project preparation, storage,
desktop-session, signing and Flutter facts. It does not prepare a project, install tools,
unlock a keychain, persist an export review or start a build.

## Public dependency-injected owners

`createNativeBuildReadinessService({serverId,resolveContext,inspectors,now?,timeoutMs?})`
exposes request, revokeSession and dispose. The resolver supplies a private canonical
workspace/root/revision, exact selection and revision, peer binding/source receipt,
signal, `current`, `authorize` and optional `verifySelection`. Cheap current authority is
checked around each awaited read/probe; exact target metadata is freshly inspected at
report boundaries. A changed source/target or cancelled/revoked authority cannot produce
a current ready report.

`NativeBuildReadinessInspectors` requires inspectNative, inspectProject, inspectSource
and inspectStorage, with optional inspectDesktopSession, inspectExport and inspectFlutter.
`createSystemNativeBuildReadinessInspectors` supplies bounded host probes and passive
project reads through the incumbent native process/filesystem owners. Dynamic project
configuration is not evaluated. Source, storage and provider adapters remain injectable;
missing evidence is unknown rather than fabricated readiness.

The public `adaptNativeArtifactExportInspection` / `adaptFlutterReadiness` adapters map
provider DTOs into fixed requirement IDs, codes, recoveries and required flags. The shared
[development host](../native-development-workflows/README.md) injects actual native
inventory, the configured storage owner, installed Flutter facts and direct export-port
inspection. Doctor inspection creates no durable export review; its review-shaped DTO
cannot authorize export execution.

## Scope, compatibility and results

`nativeBuildReadiness` negotiates the dotted inspect/cancel request/response pairs under
`native.build.readiness`. Requests carry an inspection UUID, workspace, exact source/target
binding, intent and source receipt where required. Host paths, source content, raw command
output, credentials and arbitrary recovery commands are not serialized.

`createNativeBuildReadinessSession({service,authority(workspaceId,intent),emit})` supplies
private generated inspection namespaces. A host-only optional authority `source` object
maps each original physical SessionDelivery source to its own namespace, including
same-principal sources sharing a Session. A peer cannot supply that namespace, and its
cancel cannot stop another source's inspection. Revoke/dispose retire all owned IDs.
Signed export inspection retains Publish permission; ordinary development inspection
retains the existing approved-project development authority. App-only receives neither.

Requirement statuses distinguish ready, missing, unknown, unsupported and not-required.
The aggregate uses actual required rows. Android compilation keeps Java/compiler,
SDK/component and Gradle-wrapper prerequisites; uncertain legacy Java failures remain
unknown. Simulator/emulator/device requirements apply to simulator-preview intent, not
signed archive or compile-only intent. A generic installed runtime does not prove the
selected target runtime is usable. Missing/unknown signing or storage is actionable setup,
not an assumed success. No configured output root means storage unknown.

The SDK entry is `packages/client/src/native-build-readiness.ts`; app model/panel entries
are under `packages/app/src/features/native-builds/native-build-readiness`. The connected native target
tools make doctor reachable even when launch prerequisites are missing. Reports echo
binding, selection revision and checkedAt. Checks are explicit, bounded and cancelled
when hidden; recovery actions resolve existing setup owners. No healthy-state polling
or automatic repair is added. A report is point-in-time guidance, not release permission.

## Verification

The [coordinator receipt](../../../../../../output/capmac-development-workflows/validation-2026-10-24T05-59-15-475Z/receipt.json) records 18 passing server tests, passing owned
lint and the corrected 4-file/10-test shared browser batch covering readiness and its
actual connected tools mount. Source cancellation and readiness intent remedies also have
independent source review. Full app/server type gates and installed SDK/Mac acceptance
remain incomplete; fixture reports do not establish real host probe results. See the
[readiness manifest](../../../../../../output/capmac-development-workflows/readiness/validation.json),
[shared source review](../../../../../../output/capmac-development-workflows/sync/independent-review.md)
and [implementation record](../../../../../../docs/implementation/capmac-development-workflows-20261024.md).
