# Transcript search

Searches the chat messages this computer has saved, including archived chats and provider
subagents. `searchTranscripts` takes the chats the caller was **already authorized** for; it
grants nothing. The Session builds that list with the same per-chat check History uses, and
checks each result again before sending it.

- Source: the stored timeline. Only user and assistant text; no reasoning or tool output. No
  provider is started and no provider files are read, so a chat this computer never saved is
  reported as `withoutMessages`.
- Index: `<data folder>/history-search/messages.db`, a disposable FTS5 copy brought up to date by
  each search, newest chats first. A chat whose history changed (including a rewind) is not
  searched until its copy is replaced. Deleted chats are dropped on the next search.
- Bounds: about 4 seconds of indexing per request (the rest is `pending`), 64 KiB per message,
  2 seconds for exact and pattern scans. Patterns run in `vm` with that limit.
