# Disposable host history snapshots

Import through `index.ts`. `createAgentHistoryCache` takes a private host-owned
`directory`, optional injected `now`/`filesystem`, and positive integer limits.
Defaults: 7-day saved-time TTL, 200 projected rows, 512 KiB per serialized entry,
32 MiB across entries. The store prunes at startup, reads and writes; `prune()`
also removes expired entries without another chat request. One instance owns one
directory. The composed runtime prunes at startup and hourly, coalesces snapshot
writes for one second, and disposes its timers at shutdown. It starts no provider.

`read(agentId, identity)` returns `{ snapshot, cachedAt } | null`.
`capture(agentId)` synchronously returns a validity closure bound to that agent's
current deletion generation and cache lifetime. Capture before asynchronous
record/project lookups and recheck after every await and immediately before
delivery; delete invalidates the closure immediately, even before disk cleanup.
An unrelated agent's deletion leaves it valid; disposal invalidates all captures.

`put` accepts an
authoritative projected **tail** `AgentTimelineFetchResult`. `delete` synchronously
advances a generation before queued filesystem work, fencing outstanding reads
and writes, and blocks newly captured reads until a successful current-generation
authoritative replacement commits. An empty private `.deleted` marker is written
before unlink: if unlink fails, the marker prevents the old file being admitted
after reopening. Startup and `prune` retry cleanup without reopening invalidated
history. Failed, stale or oversized replacements retain the admission block.
Filesystem failures remain observable on the individual operation; if the marker
itself cannot be written, only the current process's admission block is guaranteed.
`flush` waits for already queued work; `dispose` rejects new operations
and fences pending paints/writes while waiting for cleanup. Call `flush` before
`dispose` to retain queued snapshots at orderly shutdown. Await individual
operations to observe filesystem failures; `flush` is a drain, not an error report.

`resolveAgentHistoryCacheIdentity(record, projectId)` accepts stored or managed
record fields structurally. Missing persistence returns null. Canonical JSON hashes
bind persistence provider, session ID, arbitrary JSON native handle and all metadata,
including home/account/configuration. Metadata changes conservatively cause misses.
Non-JSON or cyclic persistence returns null. The helper stores no raw persistence;
the disk envelope stores only a combined identity hash.

Caller authorization against a fresh persisted record is required before reads and
again before delivery. The cache grants no permission. Cached responses are display
only, marked by the route owner, and must never establish synchronization cursors,
provider context, pending approvals or canonical runtime history. Revocation/delete
owners call `delete`; archive does not erase snapshots. Runtime release is independent.

Snapshot text and positions survive; image/attachment bytes, arbitrary extra fields,
tool input/output/errors/metadata and plugin payloads do not. Tool rows become
name/status placeholders; failed tools retain only a fixed non-null error notice
so the cached page satisfies the existing timeline wire contract. Version 1
snapshots with a failed tool's old null error are normalized on read, preserving
their rows and positions without restoring private error details. Plugin/to-do
rows become updating notices. Sanitization
keeps row positions and original window; trimming adjusts retained tail bounds and
sets `hasOlder`. An item larger than the entry bound can leave no useful snapshot,
which removes the previous entry instead of painting obsolete content.

Agent IDs become SHA-256 filenames; writes use exclusive 0600 temporary files and
atomic rename. The dedicated directory uses 0700 where platform modes apply. The
host must locate it inside its existing private application-data owner (POSIX modes
alone are not Windows ACL setup). Startup rejects directory/file symlinks, removes
owned temporary debris and invalid/version-mismatched/expired/oversized envelopes,
then evicts least recently used entries. Access times survive reopen via file mtime;
TTL remains anchored to saved time. No canonical provider path is read or removed.
