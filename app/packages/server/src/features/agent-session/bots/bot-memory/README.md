# Bot memory

Host-side explicit memory store for Bots. Each Bot has a private Markdown-style note list of
facts an Owner or the Bot deliberately chose to keep. This module is self-contained and is
**not yet wired to RPC, tools or UI**. It deliberately does **not** auto-extract facts from chats.

## Semantics

- Facts are explicit only. Nothing is inferred or summarised from conversation history.
- Every note is one single-line fact of at most 2000 characters. A doc holds at most 500 active
  and 500 archived facts.
- Archiving ends a note without deleting its record; archived facts never appear in recall.
  `restore` returns an archived note to the active list.
- `remember` trims text and dedupes exact trimmed text within the active list. `forget` removes a
  fact permanently from either list.
- Isolated docs are visible only when `doc.botId === asker.botId`.
- Shared memory is opt-in per doc. A shared doc is visible only when it has a Space id and
  `doc.spaceId === asker.spaceId`. Any Bot asking in that Space can recall it.
- Memory is context, not permission. Recalled facts never grant tools, access or approvals; the
  host must keep enforcing its normal authority checks.
- Recall filters case-insensitively with all query tokens, then orders newest first (highest
  `createdAt`, then `updatedAt`). Without a query it returns newest active facts.
- `budgetChars` counts the rendered Markdown bullet text, including `- ` prefixes and newlines.
  Recall stops before the next fact would exceed the budget or fact limit and reports
  `truncated: true`; `usedChars === text.length`.

## Key and identity arguments

All identity arguments are supplied by the host, never by the model.

- `botId` — the owning Bot's id. Also part of every store key.
- `spaceId` — the current Space id, or `null` when there is none. Required for `scope: "shared"`
  and used to filter shared docs at recall.
- `scope` — `"isolated"` (private to one Bot, across Spaces) or `"shared"` (visible in one Space).
- `docKey({ botId, spaceId, scope })` returns:
  - isolated: `${botId}:isolated`
  - shared: `${botId}:space:${spaceId}`

The store never uses these strings as filenames. Each key is SHA-256 hashed to
`<64 hex>.json`. `save` validates docs strictly, verifies the doc identity matches the key,
bounds file size, writes a temp file with mode `0600` and atomically renames it in a directory
created with mode `0700` where the platform honours POSIX modes.
`listSummary()` returns only `{ botId, spaceId, scope, activeCount, archivedCount }` and never
fact text.

`createBotMemoryService({ store, now?, newId? })`:

- `remember({ botId, spaceId, scope, text, source? })` creates and saves a fact, deduping exact
  trimmed active text.
- `edit(...)`, `archive(...)`, `restore(...)`, `forget(...)` target a fact by `id`.
- `recall({ asker: { botId, spaceId }, query?, budgetChars, limit? })` reads the asker's isolated
  doc and every shared doc in the asker's current Space, merges visible facts, dedupes by exact
  trimmed text, ranks and returns the bounded recall.

## Integration hooks (later)

- A Bot memory tool for explicit remember/edit/archive/restore/forget/recall calls.
- Owner-facing UI for reviewing, editing and archiving notes.
- Host composition of `createBotMemoryStore` with a host-private directory and the service.
- RPC handlers bound to authenticated Bot/Space identity. Identity is resolved by the host,
  never accepted from model arguments.

## Provenance

Adapted from Rakazo (`elie222/rakazo`, Apache-2.0). Implementation is original Amble code; see
root `NOTICE` and `legal/licenses/rakazo-Apache-2.0.txt`.
