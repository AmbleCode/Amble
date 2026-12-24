# Host image validation

`index.ts` owns prompt image validation before provider startup and dispatch. The
manager checks its single start and two steer paths; create checks before creating
a provider session. Synchronous out-of-band handling declines image prompts.
Text-only prompts do not require the decoder.

The host validates canonical base64, PNG/JPEG/GIF/WebP identity, complete container structure,
PNG chunk CRCs and dimensions. PNG must be a still image; GIF and WebP may be animated, as in
the base app, and the decoder checks their first frame. Limits retain the accepted client
and qualification safeguards: 6 MiB per image, 12 MiB aggregate encoded image bytes,
16 Mi pixels per image and the existing 32 MiB request ceiling. These are technical
resource bounds, not transfer-plan or remembered-consent policy. There is no new
image-count quota.

Full decoding uses directly pinned Sharp 0.35.5. The current Windows x64
Node/Electron path passed the October 3 qualification below. Earlier Mac arm64
qualification used Sharp 0.34.5; it does not qualify the changed dependency, and
current Mac native acceptance remains pending.
Raw sharp accepts some PNG CRC corruption, so the independent CRC guard must remain.
The child decodes sequentially to bounded RGBA and returns one fixed success only
after every image passes. No pixels, partial results, native error bodies or image
scratch files leave the worker. The Job constrains committed memory to 512 MiB and
active processes to one, before its suspended child runs. A ten-second deadline,
checked teardown and kill-on-close cover hangs, cancellation and parent loss. This
is resource containment, not a filesystem or network sandbox.

The host admits concurrent validations, each with its own bounded worker. Missing
helper or worker files return `IMAGE_ATTACHMENT_CHECKER_MISSING`; unsupported
platforms return `IMAGE_ATTACHMENT_VALIDATION_UNSUPPORTED`; launch, decoder,
protocol, deadline or teardown failures return `IMAGE_ATTACHMENT_CHECKER_FAILED`.
An unconfirmed teardown prevents new worker launches only until that exact
supervisor's exit is observed. Each concurrent teardown is tracked separately.
Process exit is checked independently of stdio close; late pipe closure cannot
permanently disable image validation. The parent watchdog closes its owned pipes
when failing the request, and late completion never turns a rejected prompt into
success or automatically retries it.
The legacy `IMAGE_ATTACHMENT_VALIDATION_UNAVAILABLE` code remains recognized for
older hosts. Malformed images return
`IMAGE_ATTACHMENT_INVALID`; canceled validation returns
`IMAGE_ATTACHMENT_VALIDATION_CANCELED`. Each failure blocks the whole image prompt
with a safe instruction to keep the draft. No automatic retry or text-only fallback.
Windows ARM64, Linux and Intel Mac image runners remain unavailable until qualified.

The Mac native supervisor installs a fatal 512 MiB physical-footprint limit and
first verifies enforcement with a codec-free bounded probe. A C SETEXEC bootstrap
preserves the kernel deadline/process limits while reapplying fatal memory
attributes. The post-exec guard starts before frame parsing, verifies inherited
limits and independently terminates on parent death. Missing kernel support fails
closed. `build-native.mjs` emits universal helpers and the N-API guard; decoder
runtime admission is still arm64-only. Packaging must unpack and sign these files.
Run `AMBLE_TEST_IMAGE_NATIVE=1` with `darwin-worker.native.test.ts` for actual
Node/Electron limits and held-native-decode lifecycle checks; one worker at a time.

Authorization and source/run identity are checked again after asynchronous validation.
Session/request/revocation signals and stop/close/shutdown terminate pending image
work; they are removed from provider options. A validated array and each block are
frozen. A private weak receipt lets create's immediate send reuse those exact bytes;
it grants no authority or consent and persists no input or retry state. A steer whose
original turn ends during decoding cannot dispatch after the queued terminal event.

`build-native.mjs` builds the fixed Framework 4.x supervisor into server `dist` on
Windows x64. The normal server build emits `worker.js` and its modules. The native
executable must be unpacked by Electron packaging; the worker can use the existing
Electron run-as-Node runtime. Win32 uses the physical supervisor directory as cwd.
An assembled package still needs worker/resource and launch validation.

The accepted [11A evidence](../../../../../../../plans/v1-release-completion/handovers/qualification-11a.md)
remains unchanged. [11B attempt 2](../../../../../../../artifacts/image-decoder-11b/attempt-2/results.json)
qualifies a held native libvips instruction checkpoint on Windows x64 Node 24.19.0 and
Electron 44.2.0 in daemon run-as-Node mode. Attempt 1 preserves inconclusive sampling
and its source. GUI Electron application context, other platforms/architectures and
assembled release artifacts are separate gates.

The [October 3 release record](../../../../../../docs/releases/history/2026-10-03-v016-integration-takeover.md)
records Windows Sharp 0.35.5 with bundled libvips 8.18.7: the two-helper build,
nine existing native cases, 70 supplemental Node/Electron cases and six normal,
idle-cancellation and held-libvips cancellation cases passed. The exact receipt is
`output/agent-orchestration-20261003/release-finish/declarations/sharp-qualification/native-attempt-01/completion.json`
at the repository root. Its retained supplemental worker and helpers are hash-bound.
The nine-case suite removed its ephemeral worker before capture; that emitted
hash is not claimed. Fixture pixel/EXIF checks establish generator capability;
production's whole-request validation and denial remain its tested contract.
These results do not qualify other platforms or the assembled release package.

Focused unit tests cover preflight, all-or-nothing receipts and manager/create
authorization/lifecycle. From `app/packages/server`, explicitly schedule
native tests with `AMBLE_TEST_IMAGE_NATIVE=1` and run the locked Vitest CLI against
`src/features/file-previews/image-input/worker-process.native.test.ts --maxWorkers=1 --bail=1`.
They use generated synthetic fixtures, one Job child at a time, and remove their
owned temporary code/marker directory. Ordinary unit runs skip native probes.

`InputImageStaging` owns temporary provider input files under the explicitly injected
daemon home. `createHostImageInputStaging` is that injection: daemon startup creates it
for `<home>/image-input-staging` and closes it after providers stop. The manager creates
one lease for each validated image attempt. Codex
and the Pi/OMP text-model fallback receive a narrow file capability; direct image
converters need no disk files. The capability accepts only the captured image bytes
and MIME, checks live host authority and exposes a complete, content-hashed file
after exclusive writing, fsync and atomic publication. A converter failure denies
the entire prompt. There is no image-omission fallback or output-store reuse.

Files remain available through the owning turn, including provider reads after the
request acknowledgment. Pending admission uses source cancellation; admitted leases
detach that signal but retain session/revocation ownership. Terminal events, failed
admission, cancellation, close and shutdown dispose the matching lease. Identical
images in sibling requests have separate directories. Cleanup failures retain their
owner and emit `IMAGE_ATTACHMENT_CLEANUP_FAILED`; a subsequent open or shutdown
retries that cleanup without resending a prompt. Missing private staging protection
returns `IMAGE_ATTACHMENT_STAGING_UNAVAILABLE` and preserves the rejected draft.

Codex app-server image sends use an optional host-private final-write capability.
It rechecks source, session and authority at the synchronous guarded request write,
then transfers only delivery-signal ownership. Serialization and disposed-client
failures remain before that transition. Pipe backpressure and a possibly partial
write exception cannot prove the message was unsent. A dispatched request with
no correlated response remains unknown; only the matching successful start RPC
or native-turn-matched steer response records acceptance. An adapter return alone
does not turn a dispatched lease into an admitted one. A later valid response can
record acceptance after authority cleanup without reopening files or restoring
revoked access.

The manager binds unknown input to its originating local turn and retains an
observation/Stop owner. It emits no synthetic provider terminal and performs no
failover or automatic replay for that unknown write. Matching actual terminals,
Stop, session/grant revocation, close and shutdown retain cleanup ownership. Staged
terminals drain only for the captured agent, runtime and turn; unrelated terminals
cannot retire the lease. Codex preserves its local/native identification after a
written start times out, so Stop can wait for and interrupt a later native turn.
A verified steer response remains accepted if subsequent pending-permission
responses fail; the existing pending-input diagnostic reports that cleanup failure.

Untouched Pi, OMP and OpenCode paths retain their existing legacy lease admission.
Their detached start returns are not verified provider acknowledgments. In
particular, OMP may await runtime replacement after consent commit, so that commit
is not a generic final-write boundary. Each adapter needs its own actual write and
acknowledgment seam before adopting the Codex lifecycle. This change does not add a
public acceptance receipt or alter canonical human history. Canonical thumbnails,
provider activity and queue removal remain insufficient evidence of admission;
client receipt reconciliation, shared/direct claim arbitration and offline queue
admission are separate dependencies.

Feature units use synthetic validated bytes, fake file stores and fake app-server
streams to exercise ownership and request correlation. They do not qualify native
decoding, protected filesystem helpers, real providers or installed releases. The
output proposal's exact attempt receipts distinguish passing staging/transport
coverage from manager/adapter checks blocked by missing existing dependencies.
The separate Windows `ImageInputFiles` helper creates protected current-user/SYSTEM
directory ACLs before bytes are written and rejects reparse points, changed ACLs,
unexpected entries and malformed ownership records. Startup recovery requires the
private owner record's nonce, PID and exact process creation FILETIME. Live owners
are retained; definitely dead owners are cleaned; an inspection failure denies
recovery. This protects against other ordinary accounts, not administrators or
arbitrary code running as the same host user. Mac's separate `ImageInputFiles`
helper checks descriptor-relative no-follow paths, owner/mode and explicit ACLs,
exclusive publication and exact PID/start-time recovery under a root lock. Its
real-filesystem coverage is `darwin-staging-files.posix.test.ts`. Linux private
staging remains unavailable. No POSIX protection is inferred from Windows checks.

Pi/OMP user-message echoes and replay replace only generated private input hints
matching the exact owner/request nonce and hash filename shape with `[Image attached]`.
Malformed near-matches, other paths, adjacent text, line endings and assistant output
remain intact. Intentional provider output/history materializers remain unchanged.

Use `AMBLE_TEST_IMAGE_STAGING_NATIVE=1` and the focused
`staging-files.native.test.ts --maxWorkers=1 --bail=1` for actual Windows ACL, atomic
write, scoped cleanup and exact-process recovery checks. Feature/manager/provider
units separately cover capability membership, all egress paths and lifecycle. The
app's composed `composer/image-rejection.test.ts` exercises actual client request
correlation through host-denial acknowledgment, submission rollback and whole-draft
or queue recovery; it uses a synthetic transport and does not repeat camera/codec
acceptance. See [13A](../../../../../../../plans/v1-release-completion/implementation/phase-13a.md).

External-provider image consent, transfer progress/camera UI and any remembered
consent or retry/retention exception remain separate work. Assembled package helper
resolution and other-platform native qualification remain open. No installed
application or service is updated by building these helpers.
