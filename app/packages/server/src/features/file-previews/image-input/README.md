# Prompt image input

`index.ts` owns what happens to a prompt's pictures between the client and the provider: it freezes
the bytes, rechecks authority before dispatch, and gives providers that need files a private,
turn-scoped copy. The manager covers its single start and two steer paths; create covers a new
session. Synchronous out-of-band handling declines image prompts.

## No host image check

The host does not decode or reject pictures. Resizing and size limits are Paseo's
`preprocessImages` (`server/agent/preprocess-image.ts`): 100 pictures a prompt, 2000 px, a 4.5 MB
encoded budget, 50 megapixels and 64 MB at the source. The provider judges the bytes.

Until 0.2.9 a supervised Sharp decoder child (512 MiB, ten seconds) and a structural check ran
before every image prompt. They were removed in 0.2.10 because a slow host missed the deadline and
blocked sending. With them went the early rejection of truncated or corrupt pictures: those now
reach the provider, which answers with its own error.

`preflight.ts` remains only as the shared queue's bound on the pictures it stores.

Authorization and source/run identity are checked again after asynchronous validation.
Session/request/revocation signals and stop/close/shutdown terminate pending image
work; they are removed from provider options. A validated array and each block are
frozen. A private weak receipt lets create's immediate send reuse those exact bytes;
it grants no authority or consent and persists no input or retry state. A steer whose
original turn ends during decoding cannot dispatch after the queued terminal event.

`build-native.mjs` builds the fixed `ImageInputFiles` helper into server `dist` on Windows x64 and
Mac. Electron packaging must unpack (and on Mac sign) it.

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
real-filesystem coverage is `darwin-staging-files.posix.test.ts`. Linux has no private
staging helper: there Codex writes the picture with Paseo's `materializeProviderImage` (a 0600 file in
the 0700 `<home>/paseo-attachments` folder, kept as Paseo keeps it). No POSIX protection is inferred from Windows checks.

Pi/OMP user-message echoes and replay replace only generated private input hints
matching the exact owner/request nonce and hash filename shape with `[Image attached]`.
Malformed near-matches, other paths, adjacent text, line endings and assistant output
remain intact. Intentional provider output/history materializers remain unchanged.

Use `LYRE_TEST_IMAGE_STAGING_NATIVE=1` and the focused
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
