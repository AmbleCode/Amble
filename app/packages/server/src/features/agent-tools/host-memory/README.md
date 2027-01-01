# Host memory

Persistent memory for ordinary chats, modelled on Hermes Agent's built-in memory
([NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent), MIT,
`tools/memory_tool.py`). No Hermes code is copied.

- Two files under `<paseoHome>/memory`: `MEMORY.md` (2,200 characters) and `USER.md`
  (1,375), entries separated by `§`. One memory per computer, shared by every provider and account.
- Off by default for ordinary chats, on for Bots. A new session with memory on gets a frozen copy in
  its instructions; writes made during a session show up in the next one.
- The `memory` tool adds, patches and removes. Writes are saved at once unless the owner turns on
  approval, in which case they wait in `pending.json`.
- Entries that look like instructions to a later agent, or that hold a password or key, are
  refused (`scan.ts`). This is a pattern check, not proof of safety.
- Each Bot has its own memory under `bots/<bot id>`, with the same files and limits. Of the
  computer's switches, only write approval applies to Bots. Each Bot has two of its own, in
  `switches.json`: memory (both files and the look back) and the look back alone. A Bot never reads
  the owner's memory or another Bot's.
- The last 30 changes to a Bot's files are kept in its `history.json`, and the owner can undo one
  while the file is still as that change left it. A change is not recorded when the file holds text
  the screening refuses, so deleting a password leaves no copy.
- The owner's memory is for chats the owner started here or from a device with full access. It is
  left out of shared chats, app-only devices, chat channels, chats delegated by another computer,
  internal helpers, and helper agents started by any of those. The rule is `access.ts`.
- A chat somebody else could write into (a share link, or a chat channel pointed at a Bot) loses
  memory for good: a running session is reopened without it, after its turn if one is running.
  Anything the agent already said stays in the chat's history.
- Delivery needs a provider adapter that appends session instructions (Claude, Codex, OpenCode,
  OMP). Others get the tools but no loaded memory.
- After every 10th message the chat's own provider and model review it with no tools and propose
  changes (`review.ts`), which go through the same switches, limits, screening and approval. Only
  what the person said is sent, never assistant replies or tool output. Providers without a proven
  no-tool mode (anything but Claude, Codex and OpenCode) are not reviewed.
- `session_search` (`search.ts`) lists, searches and reads stored chats that share the caller's
  memory, up to the 200 newest. No index and no model call.

Follows Hermes Agent's `agent/background_review.py` and `tools/session_search_tool.py` in
behaviour; neither file's code or prompt text is copied.
