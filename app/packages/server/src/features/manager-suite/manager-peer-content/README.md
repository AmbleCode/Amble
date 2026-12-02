# Task-bound Manager output bytes

Import through `index.ts`. This leaf consumes native task association, current role/scope,
peer proof/issuer lease and the existing filesystem gateway through injected ports.
It constructs no file gateway, credentials, provider, transport or scheduler.

`createManagerPeerContent(ports).readChunk(grant, payload, targetAuthority, peerAuthority,
{ signal })` resolves the requested deliverable ID in the actual associated native task
before reading. The resolved descriptor must be available, in the enrolled target
placement and an exact approved output path. Each chunk reads the whole actual file
through its owner, verifies revision, size and full-byte SHA-256, then returns canonical
base64 for at most 512 KiB. A file snapshot is at most 32 MiB. No wire path is accepted.
Its required `assertCurrent()` rechecks the actual native descriptor/task association,
current target/peer authority and a synchronous reread/hash of the owning file. Root
must retain this guard and call it at its final evidence-delivery boundary.

`createManagerPeerOutputReader(ports).read(binding, actualDeliverable, { requestId, signal })`
requests serial chunks through the proof-admitted task-only channel. Root owns the
persisted request and authenticated connection. Chunk IDs are deterministic digests
of that request, binding, exact output descriptor and offset. The reader rejects any
identity, revision, digest, size, offset, encoding or EOF drift and verifies the assembled
full-byte SHA-256. A fresh terminal EOF request causes another actual whole-file snapshot
at the target after the preceding chunks. The result is real bytes for the unchanged
bounded review decoder; passages are never turned into fabricated file bytes.

The returned source guard checks the current source task/target association, live pinned
transport/issuer lease and the fresh target snapshot receipt. That authenticated remote
receipt is observation evidence, not a source-local filesystem reread or perpetual proof
that a disconnected target file remains unchanged. Root must supply the actual final
target/transport/current-task fences and reject offline or revoked snapshots. Root also
owns private producer/reviewer canonical witnesses; byte delivery alone qualifies no review.

Both adapters own request cancellation. `close()` aborts their outstanding work and
invalidates retained guards; await `settled()` during teardown. Injected file/socket
owners retain resource disposal. No installed peer, live network or provider acceptance
is supplied by isolated leaf tests.
