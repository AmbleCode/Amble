# Agent memory

Isolated source on `feat/agent-memory-hermes-20261027`; public exports are in
`index.ts`. No daemon, provider reader, UI route or wire schema changes.

The tool adapter stages additions, unique substring patches and removals through
`ProjectLessonsService.executeMemoryChange`. Agents cannot approve, enable memory,
create snapshots or index history. The host resolves the original caller and
scope and captures a synchronous authority epoch for queued output. Dependencies
must never return unredacted exceptions through a tool boundary.

`UserProfileMemory` is a separate owner-keyed scope, default off. `setConsent` is
an explicit owner action using the displayed revision. `FileUserMemoryStorage`
stores its state and proposal queue in a host-supplied private directory, with
hashed owner filenames, atomic CAS and pre-rename authority checks. There is no
project fallback. Malformed bytes are retained, and foreign writer locks conflict.
Application receipts recover a Memory save whose proposal-sidecar write failed.

Call `AgentMemorySessions.startSession` once per scope at canonical session creation.
A turn, resume or compaction must not create another snapshot. Edits/additions
apply next session; Memory Off, lost consent/source authority and removal/disable
retire the snapshot. A failed/disabled start cannot enroll later in the session.
The host calls `revokeAgent`/`revokeScope` synchronously for permission or Memory
Off changes so idle snapshots are retired even across an Off/On transition.
`scans` are frozen with the content digest; fresh `recallScans` are outside it.
Close only at canonical session end, never on pane close; dispose at host teardown.
Returned text is unsent
reference data; the module does not insert instructions into provider prompts.

`fenceMemoryContext` wraps text delivered into an agent's instructions in a `<memory-context>`
block (fence tags inside the text are escaped) and `stripMemoryContext` removes echoed blocks,
including unterminated ones, at delivery boundaries. Today that is `ask_person` question, context
and choices and `handoff_to_bot` task text. Text that was only memory becomes empty and is not
raised or delivered; there is no fallback copy. A live snapshot held for one `ownerId` makes
`startSession` for the same agent under a different owner fail with `DENIED`. Ideas from
Written for Amble.

Inject `scanContent(text, {source?})`. Findings use UTF-16 offsets. Scanning occurs
on admission and recall; `block-recommended` remains advisory. A changed admission
scan requires a new proposal/review digest. No scanner directory is imported here.

`searchPastConversations` adapts the existing authorized content cache and labels
it partial/unavailable and potentially stale. Citations include conversation ID,
canonical message timestamp/sequence, snippet and cache time. Metadata-only hits
are excluded. Cache and FTS search have a three-second outer deadline.

`ConversationMemoryIndex` is an optional FTS5 projection using the existing
`node:sqlite` runtime pattern. Its trusted path must be a new host-private file.
Version 1 initializes only an empty database and refuses foreign/unknown versions;
no canonical database is migrated. Construction indexes nothing. The host must
default indexing consent off. Owner-only `indexConversation` reads an injected
canonical source; only its visible user/assistant text is stored. Reasoning/tool
rows are excluded. No provider startup, home reader or crawler is added. The
scanner runs on returned snippets, not indexed text.

The projection expires after 90 days and caps conversations, text rows, text bytes
and SQLite pages. Old whole conversations are evicted; missing data is reported.
Only complete/current coverage of every currently visible conversation may report
complete. Every query checks live project and agent visibility before reading and
before delivery; stale/revoked rows are purged and secure deletion is enabled.

**Integration required:** the canonical host calls `forgetConversation` or
`reconcile` before acknowledging deletion, archive visibility or grant changes.
Cleanup works with Memory Off/revoked indexing consent under current owner/project
authority. Dispose subscriptions and SQLite at teardown. The cache remains the
fallback when FTS is disabled/unavailable.

Other pending bindings: Session authority/epoch proofs, existing project Memory
apply adapter with atomic CAS and durable proposal-ID dedupe, private user storage root,
owner review/consent controls, canonical session creation, history reads and index
enablement. Do not advertise this source-only module as live before those bindings
and their denial tests pass. Evidence: `docs/implementation/agent-memory-20261027.md`.
