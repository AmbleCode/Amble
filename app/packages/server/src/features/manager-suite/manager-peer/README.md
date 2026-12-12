# Manager peer task authority

This leaf implements ADR-0077's bounded task enrollment, daemon-key proof,
scoped live issuer leases and durable operation reservations. It owns no
transport, credentials, provider, agent, workspace filesystem or scheduler.
Remote Manager integration is unavailable until host composition supplies the
actual enrollment, source/target authority, existing queue and evidence adapters.
Unit/source checks do not establish installed paired-computer acceptance.

An exact approved selected-source placement may enroll a durable grant even when all
producers, review and outputs belong to other projects. Such a grant permits only selected
knowledge, its scoped discovery and issuer-lease renewal. It admits no native task,
worker, review, output read or cancellation mutation. The existing selected-source owner
retains current role/grant, local file and configured connector authority. A changed
source or original approval requires a new approved envelope rather than widening this grant.

The shared public contract is `@getpaseo/protocol/manager-peer`. Its v1 lane
allows only discovery, selected knowledge, exact enrolled subgraph acceptance,
status, task output content, review evidence, cancellation and issuer-lease
refresh. It cannot accept ordinary Owner, agent, terminal or filesystem RPCs.

`acceptReview` and `resumeReview` use a small attempt/result/packet-digest control request and a
separate private packet of at most 1 MiB, supplied as the third argument to
`execute(handle,payload,packet)`. It consumes the same single-use admission.
The actual owner inspection schema and existing review helper bind the unchanged
global source task, real deliverables and current result to the target reviewer
allocation. The source proof requires `assertSourceOperationCurrent(challenge)`
to verify a real persisted native prepared packet and repeats that fence after
key derivation. Missing `executeReview` or `assertReviewCurrent` ports is
unavailable. Existing target core/queue owns the actual native reviewer graph;
the leaf cannot fabricate it or relabel a target-subgraph review as global.

`resumeSubgraph` uses a nonempty unique subset of the original enrolled local step IDs.
Both resume operations are stable proof-bound mutations. The existing native core must prove
the exact prior queue identity was cancelled before it started, restore the current issuer and
target lease, and resume that same identity. Unknown acknowledgements remain uncertain and are
reconciled by read-only lookup; they never authorize another execution. A selected-knowledge-only
grant permits neither resume. `executeReview(grant,packet,authority,control)` receives the exact
proof-bound fourth control argument so the host selects acceptance or resumption explicitly.
The packet schema, actual inspection, objective helper and final current fences stay identical.

`outputBytes` is restricted to one actual associated deliverable ID, a bounded
offset and at most 512 KiB per chunk. No path is accepted. Its owning gateway
reads an actual FD snapshot of at most 32 MiB and reports full-file SHA256,
revision and size on every chunk. The source assembler must reject drift in
identity/revision/digest/size/offset and recompute SHA256 from actual assembled
bytes before the existing review decoder consumes them. Remote snapshot freshness
requires the target's actual final snapshot check; it is not a local file read.

## Host composition

Execution-aware requests carry the actual Source-global execution ref in the verified
challenge and proof. `getCurrentExecutionObservation(grantId)` reads only that current
native-key-verified lease observation; it never infers generation zero from enrollment
or creates a target task. The required `currentExecution` adapter may also supply the
actual owning target ref separately. A proposed source generation may differ from the
target's prior generation before native plan application. An omitted legacy payload
ref is accepted only under a verified current source generation zero header.

Private execution frames use the public `manager-peer-execution` owner schemas and
validators. `executeExecution(grant,packet,authority,control)` receives the unchanged
packet and exact proof-bound control. `validateExecution` and `assertExecutionCurrent`
must validate the real semantic plan, previous-output/settlement baseline, native
associations, canonical dispatch and current plan after awaits. Resume control IDs may
be a nonempty unique subset of the original frame; the native suspension owner must
certify every selected waiting row and preserve completed rows. Acceptance retains
exact frame ID equality. Missing native ports is unavailable. Retirement remains
unavailable until its native Source terminal-CAS owner is supplied.

Import this feature through `index.ts`. Construct a private `ManagerPeerStore`
with a host-owned metadata path. Construct `createManagerPeerProofPort` using
the bootstrap's existing `deriveSharedKey` closure; keep keypair loading and
credential ownership outside this leaf. Source proof generation requires a
current source task check returning a final synchronous fence, repeated after
asynchronous shared-key derivation. No generic data signing method is exposed.

`createManagerPeerService({store, proof, ports, hostId, publicPin, now?})` requires:

- `verifyEnrollment(enrollment, trustedContext)`: verify actual native human
  approval and the authenticated target principal. Return private issuer and
  target principal references with scoped authority generations and an
  `assertCurrent()` fence. Approval metadata carried on the wire is only data.
- `currentTarget(grant)`: recheck the original target principal's current role,
  required project/workspace permissions, host pin and resource authority.
- `currentSource(grant, socket, observation)`: use the authenticated source to verify its
  actual issuer, unchanged immutable task approval, resources, cancellation and
  host pin. Return a synchronous fence for that observation. A source-provided
  boolean, task status or cached approval field is insufficient. The observation
  carries the actual successfully verified challenge and a synchronous freshness
  fence, created by the leaf after native proof verification. Its task-proof
  callback must verify actual immutable source approval before signing. Use this
  fresh proof only within its remaining five-second lifetime; never synthesize
  a source observation from a wire approval field. `getVerifiedChallenge(socket,
grantId)` exposes the same trusted native record for host composition.
- `execute(grant, payload, authority)`: compose the existing Manager core and
  queue for acceptance/cancellation using `binding.targetTaskId` and
  `authority.reservationId`. Resolve uncertain dispatch by querying these IDs;
  never launch replacement work merely because a reply was lost.
- `readEvidence(grant, payload, authority)`: produce actual task-owned current
  data. Knowledge uses the selected-source owner; output content uses the
  bounded actual-byte decoder; review uses the actual inspection receipt and
  canonical native turn qualification. Public digest metadata alone cannot
  qualify a review. Repeat source/output/native current checks at final delivery.
- `assertEvidenceCurrent(grant,payload,evidence,authority)`: required with any
  evidence reader. Repeat actual current native association/task and file/source
  snapshot checks after the final await and before delivery. The fence returns a
  promise because a review read queues a settled timeline read; it is awaited, a
  rejection refuses the evidence, and the lane and packet checks run again after
  it. For
  `outputBytes`, enforce actual associated deliverable ownership before bytes are
  read, preserve the owning gateway's whole-FD revision/SHA snapshot and recheck it
  at this fence. Missing this fence makes evidence operations unavailable.
- `reconcile(grant, payload, authority)`: optional read-only lookup of the exact
  native task/operation association after a lost acknowledgement. A qualified
  existing mutation result can finish the retained reservation; absence remains
  uncertain. This port must never create or enqueue replacement work.
- `suspended(grant)`: pause/cancel affected existing queue continuations when a
  lease expires, a socket disconnects or a grant is revoked. It must be
  synchronous and must not throw. Do not stop unrelated project/task work.

Execution/evidence adapters missing from the composition return
`MANAGER_PEER_UNAVAILABLE`. The leaf does not fill them with simulated behavior.

## Encrypted lane lifecycle

An already pinned encrypted native socket object owns each challenge. Call
`issueChallenge(socket, tinyAdmission)`, then `admit(socket, proof)` and only
then parse the substantive frame through `execute(opaqueHandle, payload)`.
Challenge lifetime is five seconds; each is a random 32-byte nonce consumed
before proof verification. The admitted handle is also single-use. Bound frame
sizes apply before schema parsing; the outer transport must bound raw frames
before JSON parsing. Never attach the peer socket to a normal Owner Session.

Build admissions with `managerPeerChallengeRequest(binding, requestId, payload)`.
`managerPeerPayloadDigest` hashes the strict payload using the same sorted-key
canonical SHA256 as `managerPeerDigest`; raw `JSON.stringify` hashing is not
interchangeable. Proof HMAC domain is `lyre.manager-peer.task-proof.v1\0` and binds
the complete challenge including pins, host/task identities, grant generation,
approval/resources, request, operation, payload digest, nonce and expiry.

Every operation refreshes target/source authority and a five-second issuer lease.
Check time consumes the lease, and its end never exceeds the verified challenge's
expiry. Root heartbeat composition must supply fresh source proofs before that
deadline to continue long operations. `refreshIssuerLease(grantId)` requires a previously
proven live socket; call it from existing queue lifecycle composition as needed.
Every native dispatch/delivery fence calls `assertContinuationCurrent(grantId)`.
Leases are never persisted and cannot authorize work after a process restart.
Transport close must call `disconnect(socket)`; actual revocation calls
`revoke(grantId)` or `revokeAffected({targetPrincipalId})`,
`revokeAffected({sourceIssuerId})`, or `revokeAffected({sourceHostId,sourceTaskId})`.
The bounded store lookup retains these bindings across restart. A changed grant
to one project should revoke only its affected grant IDs; whole-principal removal
may use the principal selector. The service owns and disposes lease timers. Close the service
before its injected store.

## Persistence and evidence limits

SQLite transactions reserve one stable operation per grant/request ID and bind
its exact operation/payload digest. Unknown/running mutations retain their IDs
and return uncertain on retry; they never dispatch twice. Completed mutation
retries return their original identity after fresh authority checks. Evidence
read retries re-read actual current content rather than replaying cached passages.
The store permits at most 4096 grants and 65536 reservations, refuses corrupt
records and unsupported existing databases, and stores no native credential or
issuer lease. Source approval changes require new enrollment; revoked grants
cannot be silently reactivated.

Substantive requests contain selected IDs, not paths, resource overrides or new
proposals. The target's retained immutable enrollment supplies the proposal.
Returned project/source/output metadata is fenced to that grant's exact target
host/project/workspace. Native reviewer independence and actual output revision
qualification remain with the existing knowledge/review owners and host adapters.
