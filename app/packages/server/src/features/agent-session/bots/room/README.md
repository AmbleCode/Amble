# Project room (host)

Public entry: `index.ts`. Stage 9, ADR-0186. Two Amble-owned pieces that share one roster.

- `roster.ts`: who is in a room, read from the Owner's Bots document (the project's `dotIds` plus `coordinator-<projectId>`), with each
  Bot's own live conversations. An agent whose descriptor label names another Bot is never counted. Membership is a grouping only.
- `transcript.ts`: the Owner's attributed room transcript behind the optional `song.room-transcript.request`. Owner authority is checked
  before the document, before any conversation, and after the reads; each conversation must pass the hand-off tool's authority at the
  start and the end. Bounded window, entries, members and time; one page per request with a cursor; never starts a provider; stored
  nowhere. No Bot tool reaches it.
- `reply-watch.ts`, `mentions.ts`, `reply-handoff.ts`: `@Name, task` in a Bot's finished reply becomes the existing hand-off to a Bot of
  the same room. The watcher is a third subscriber on the agent manager, started from `../composition`; it reads only the turn that
  finished and only a turn the host saw start. The parser ignores code, quotes and block quotes. The dispatcher adds the same-room
  filter and its own bounds and calls `ChordsBotHardening.handoffFromReply`; it has no handle on permissions, modes or grants.

Tests: `npx vitest run src/features/agent-session/bots/room --maxWorkers=1`.
