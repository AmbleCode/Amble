# Pending input

Inline cards project canonical session `pendingPermissions`. The runtime's
permission-request/resolved events and directory reconciliation retain ownership.
Conversation completion, new messages and visibility never resolve input.

Owner clarification (2026-10-07): agent conversations render questions and approvals
inline through the existing stream's `PermissionRequestCard`. The separate
top-of-page inbox is no longer composed by the agent panel. Child requests remain
reachable by opening their conversation from Subagents. Shared drafts and response
guards apply to inline cards as before.

`SessionProviderInternal` composes one public `PendingInputDraftLifetime` per host,
independently of visible cards. It observes the existing account session and host
runtime; the directory owner's current client generation/connection epoch, live
handshake and complete hydrated canonical list must agree before recovery or
retirement. Cached/offline lists cannot restore or discard durable answers.
`PendingInputInbox` remains available to existing callers but is not composed in
the agent panel. Do not derive authority from a client-side list.

The extracted `PermissionRequestCard` retains provider actions, plan rendering and
tool details. Stream and inbox cards share in-session answer drafts by host, agent,
request ID and canonical request content. Navigation/unmount, hidden inboxes and
unrelated child completion do not discard these drafts. A changed request gets a
fresh model. Only unsent question text, selected option indices and the current
question can survive process termination. No approval grants, response state,
provider actions or automatic submission enter the local journal.

The device-local journal uses validated AsyncStorage, with a 24-hour retention
window, at most 32 records, at most 64 KiB total and an 8 KiB per-record budget.
Size accounting conservatively bounds UTF-8 bytes; an oversized answer remains
editable in memory and displays a save failure. Expired/invalid records are
discarded. Exact host, agent, request ID/content and account/pairing/permission
scope must match; persisted fingerprints omit canonical question content and
account identifiers. Resolved/replaced requests, removed computers, changed host
keys and account retirement remove the affected drafts, including invisible cards.
Late storage/status results cannot replace current edits or a retired lifetime.
Malformed late reads cannot delete a newer checkpoint. Startup validation and
cross-window writes share the origin lock. Host retirement uses a positively
observed local removal, never absence in the first registry snapshot; an unreadable
registry or a host paired in another window cannot authorize journal deletion.

The account session owner distinguishes initial discovery from retirement. First
Main status waits for credential initialization; an unavailable result remains
unknown. Failed lookups retry only while visible and connected, with one owned
timer and a delay capped at 30 seconds; known scope, retirement and disposal cancel
the old retry. Stream updates do not trigger status reads.

This storage is local plaintext, like ordinary composer drafts. The normalized
question contract has no secret-input type. Explicit sensitive flags and
credential-related prompts therefore remain memory-only; this conservative
filter cannot recognize secrets entered into an otherwise ordinary question.
Failed storage keeps current input and explains that Amble must remain open.

Browser/Electron journals merge independent records under the origin's existing
Web Locks facility, applying bounds after the merge. Concurrent edits to the same
request use the newest checkpoint; this is not collaborative editing or live
cross-window synchronization. Native has one in-process journal. Environments
without Web Locks retain single-renderer persistence and cannot guarantee atomic
multi-window writes. An admitted checkpoint drains before another lifetime in
the same renderer reads recovery data; unfinished asynchronous writes cannot be
guaranteed after immediate OS process termination.

`PendingInputAnswerInPlace` puts the same cards on Activity rows and on the Bots
hub, behind an **Answer here** button, so a waiting agent can be answered without
opening its chat. It is not the top-of-chat inbox, which stays out of the agent
panel. The cards, drafts, response lock and live-host checks are the ones above;
there is no second way to answer.

Owner clarification (2026-10-07): per-request Hide/Show controls are removed.
Questions follow the main-agent behavior: Submit sends the answers;
Dismiss uses the provider's supplied label when present, permits empty answers only
for optional text-only questions, and denies required questions. Optional dismissal
retains any entered answer. Tool and plan approvals keep their original
provider actions. Requests remain visible until their host-owned resolution.
Each send rechecks the current hydrated session, client generation, connected client
and canonical request. The runtime's current directory snapshot also gates both
displayed actions and dispatch, so retained hydration flags cannot enable a cached
question during reconnect. Catch-up preserves input and requires a fresh explicit
submission when the current request is ready. Parallel cards share a response lock. Failed sends retain
answers for retry; RPC success leaves canonical removal to the host event owner.
