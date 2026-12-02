# Song host pages

Public entry: `index.ts`. `BotsPagesService` owns optional computer-backed Song
metadata through injected persistence and current host authority. It owns no
provider, repository or conversation runtime. Pending review calls own bounded
timers and abort listeners, retired on settlement or `dispose()`.
The existing Amble tool catalog composes `registerSongPageToolsInScope`; root
composition supplies the session RPC, canonical agent identity and history port.

Linking creates an **empty** Space. It does not import, enumerate or disclose
device pages. The client must explicitly share each page through `create_page`;
its stable ID is accepted only when absent, including deletion tombstones.
Parent pages must already exist in that Space. Owner stores are isolated by
host-injected principal, never by a supplied tool/RPC owner key. Storage is
plaintext daemon metadata, independent of projects and cloud sign-in.

The authenticated owner can link Spaces and bind a canonical agent to several
explicit Space IDs, a separate default destination, read/write mode and specialist
ID. Binding replacement uses its current revision. An empty grant list revokes
access. Pairing, a computer link, a default Space or a specialist label alone
grants nothing. Host composition must independently enforce current device,
session, project (where applicable), provider and specialist policy; app-only
viewers are denied before dispatch. `authorizeAgent` must verify canonical agent
ownership for binding, history export and source review approval.
Optional reviewed Slack targets retain their private principal and exact native
launch proof through the scoped host authorizer. Their internal `agentCeiling`
also fixes Dot, exact Spaces, default and page mode inside the canonical metadata
lane. A later generic binding expansion cannot expand the channel's review.
This grants no Owner APIs, history export or review decisions to that principal.

Agent tools expose authorized-Space listing, page metadata listing, read,
create, revision-checked edit, review proposal and review receipt lookup.
They cannot grant access, approve/decline drafts, delete pages or export another
conversation. Page content is untrusted reference data. Existing provider tool
policy and execution approvals retain their owners.

Reviews persist immutable title/content/destination/parent/provenance with a
SHA-256 digest. Human approval submits that exact digest; a changed proposal or
opposite terminal decision is rejected. No page exists before approval.
Agent-origin review approval additionally requires the original specialist
binding revision and current grant: revocation/regrant cannot silently revive a
pending proposal. Duplicate requests restore the same review or mutation receipt.
Terminal proposal retries compare the exact draft with its immutable original
source under the caller's current same-specialist Space authority. Rebinding
does not change that digest or lose an approved/declined receipt. Pending
approval and waiting retain the original binding revision fence.
Receipts survive deletion and report saved-then-deleted without recreating pages.
`review_space_page` keeps its actual tool-handler promise pending for the exact
owner decision, for at most 30 seconds. Timeout/cancellation preserves the
proposal and returns its ID/digest for recovery, never a synthetic decline or
automatic retry. This bounded wait is not an indefinite provider continuation.

`export_conversation` uses an injected authorized, committed canonical timeline
snapshot and includes only user/assistant text, with exact epoch/sequence
provenance. It creates a review, never an automatic page. Retrying an export
recovers its original snapshot. No Intelligence service, inferred provider
history, tool arguments, system prompts or credentials are imported. This text
projection includes MIT-licensed work; its notices remain in the existing attribution owner.

Each request checks current authority before parsing, after storage/history
awaits, before committing and before returning. One service serializes its
store access. Root must keep one service/writer per directory and provide a
bounded/cancellable canonical-history port; the service does not launch a
provider to load history. A revocation during an already committed write may
produce an unknown outcome: retry with the **same** request ID to recover the
receipt, after authority has been restored. Never replay with a new ID.
Agent responses retain an in-flight binding admission through the final awaited
host check. A binding replacement invalidates it before the write await, also
covering unknown commit outcomes; the response compares that fence without
another await before returning captured page/review data. Cancellation callbacks
still run outside the metadata lane.

Active bounds per owner: 64 Spaces, 256 pages, 512 canonical-agent bindings,
128 reviews, 512 mutation receipts, 100,000 characters per page/review and 64 MiB
active JSON. Production file persistence offloads only closed reviews/receipts
and empty bindings when a slot is needed. Full original records and exact
request/review indexes are durable before active removal. Pending reviews are
never offloaded. Per-ID files use bounded reads and hashed directories; there is
no lifetime-sized array or archive scan. Unknown outcomes remain recoverable by
the same request or review ID after restart. The optional archive port is needed
for this behavior; an injected persistence without it retains the explicit cap.

The existing `list_reviews` result remains a bounded active/recent view. Offloaded
closed reviews are reachable through exact `get_review` and original request
retry; unlimited archive browsing/pagination is not claimed by that wire shape.
Immutable archives retain saved outcomes while authoritative active page
presence supplies the current saved-then-deleted status. A permanent used-page
index prevents supplied page-ID reuse. Source proof is retained before deletion
or offload whenever it exists; legacy records cannot invent missing provenance.
Empty binding retirement retains its last revision: CAS 0 against no active row
can regrant, but its new revision exceeds the retired one, so old proposals
cannot revive. No history is deleted, and no account/device migration occurs.

Page deletion retains children at the deleted
page's parent and increments their revisions. Stale edits fail with
`SONG_PAGES_CONFLICT`; the client preserves its draft and can read the new page.

`FileBotsPagesPersistence(directory)` uses owner hashes as filenames, bounded
reads, mode-restricted atomic replacements and preserved corrupt bytes. It is
for daemon-owned Song data, never arbitrary project filesystem access. There
are no supplied filesystem paths and no project gateway bypass.

`waitForReview(access, reviewId, digest, signal?)` registers before rereading
persisted state and waits outside the serial metadata lane. It owns a hard
30-second deadline plus one pre-deadline recovery read, with 16 waits per owner
and 64 per service. Cancellation, `authorizationChanged()` and binding commits
refresh current authority; `dispose()` rejects waits and removes timers/listeners.
Root must compose disposal and existing revocation notifications. Optional
`onReviewWaiting(agentId, review)` may return a projection cleanup callback;
owner `decide_review` is still the only decision writer. Optional
`onBindingChanged(agentId)` runs after the metadata lane releases, so mediated
tool cancellation can reenter Pages without deadlocking; response delivery
checks current authority again afterward. No synthetic provider permissions or
automatic follow-up turns are introduced.

Implementation, retention and validation:
[Song page completion record](../../../../../../docs/implementation/song-pages-completion-20261018.md).
