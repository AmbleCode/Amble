# Native IPA export and checked download

Public entry: `features/native-builds/native-artifact-export/index.ts`. Current source implements
explicit signed iOS archive/export and artifact retrieval on the selected authorized
Mac. This is separate from store Publish: it does not upload, submit for review, change
versions/branches, install dependencies or require an App Store Connect upload key.
Ordinary Publish destinations, source preferences and final confirmations retain their
existing StoreSubmissionSession and StorePublishSheet owners.

## Composition and authority

`createNativeArtifactExportService` receives `resolveWorkspace`, `resolveSelection`,
`verifyTargetReceipt`, `acquireMutation` and `exporter(authority)` ports. Selection is
host-issued project/scheme/Release metadata, never a decoded caller path. The
[shared development host](../native-development-workflows/README.md) constructs the
service per Session and obtains its exporter from
`StoreSubmissionSession.createIosArtifactExportPort`. The incumbent publishing
permission/environment/process owner remains in force.

`NativeArtifactExportAuthority` carries principal, original transport source, signal and
live `current` / `authorize` checks. Review and execution pin source/target peers,
workspace/root/revision, source receipt, selection revision, export method and signing
facts. The existing native source-mutation reservation covers source verification,
archive/export and final artifact verification. Receipt verification is reentrant and
does not take the ordinary connected request lock. Revocation/cancellation reaches the
process tree; unknown cleanup retains the exclusion reservation rather than admitting a
competing mutation.

The RPC is `native.artifact.export.request/response`, negotiated by `nativeArtifactExport`.
Actions are inspect, explicit confirmed start, status, cancel, prepare-download and
download. Review slots, operation IDs and artifact preparation are bounded across awaits;
an atomic journal claim prevents duplicate operation effects across Session instances.
Durable status can be reconciled after interruption. A missing live owner for an
unfinished journal is unknown, not proof of failure or permission to rebuild blindly.

## Archive, storage and provenance

`features/store-publishing/store-submission/ios-artifact-export.ts` composes fixed Fastlane archive and
export invocations through the existing command/process owner. It inspects exact Xcode
settings and usable installed signing identities, without collecting passwords or
copying credentials. Unverifiable signing/profile facts remain unknown. Safe extraction
and codesign inspection verify the produced IPA before a completed artifact receipt.

Storage is injected through `IosArtifactExportStoragePort`. Public
`createConfiguredNativeArtifactExportStorage`, `inspectConfiguredNativeBuildStorage`
and `prepareConfiguredNativeBuildStorage` share the configured owner with readiness and
Flutter. Generic installations keep their configured local storage and cache behavior.
An existing enrolled `~/.config/amble-build-volume.json` policy uses the actual installed
`~/.local/bin/amble-build check` response to verify READY, configured root and volume UUID.
Export checks the layout workspace against the selected source and supplies the absolute
host-resolved project/scheme; both selected and launcher roots retain the existing
no-project-lane guard. Flutter additionally verifies the launcher working root canonically
equals its selected source. Outputs/temp stay in admitted owned paths and enrolled task
caches remain stable. Present unreadable/invalid policy or an unavailable/changed enrolled
volume fails closed, without generic/internal fallback. No policy file selects the generic
installation behavior. This runtime
policy check is not evidence that a real Mac launcher/build passed this cohort.

The receipt names source association, host selection, method, signing/toolchain facts
and final artifact size/SHA-256. It explicitly records
`evidenceKind:'reviewed-source-association'` and `compiledSourceAttestation:false`.
A synchronized source receipt alone is not immutable compiled-source attestation.

## Retrieval and UI retention

`NativeArtifactExportArtifactGateway` reuses the existing download token/transfer and
project filesystem owners for an issued artifact ID. It does not relax Developer source
policy to permit arbitrary `.ipa` or build-folder reads. Original source and current
project/Publish authority are checked around download work. The receiving streaming
save owner verifies receipt size/hash before committing its sink; handoff is distinguished
from a confirmed saved result. Unsupported old download peers receive unavailable, with
no raw-path, URL, Blob or whole-file fallback.

Client/app public entries are `packages/client/src/native-artifact-export.ts` and
`packages/app/src/features/native-builds/native-artifact-export/index.ts`. The connected native target
tools mount the real sheet/runtime. Opening the sheet starts no review/build. New
review/start effects run source preflight; same-target resync invalidates stale reviews
while preserving reviewed/running/unknown/completed operation and dialog ownership.
Status/download retain their original operation receipt.

## Verification

The [coordinator receipt](../../../../../../output/capmac-development-workflows/validation-2026-10-24T05-59-15-475Z/receipt.json) records 34 passing server tests, 3 passing
export browser tests, passing owned lint and the corrected protocol/client producer
build and parity checks. Initial failures remain recorded. Shared app/server type gates
are incomplete; these fixtures do not establish installed signing or a saved real IPA. See the
[export validation manifest](../../../../../../output/capmac-development-workflows/export/validation.json),
[plan](../../../../../../plans/capmac-development-workflows/plan.md) and
[implementation record](../../../../../../docs/implementation/capmac-development-workflows-20261024.md).
Real Mac signing/export/download, installed mixed-peer and hardware acceptance remain
separate gates. On the enrolled development Mac, the existing external-volume procedure
and launcher remain mandatory; this guide authorizes no build or release.
