# Message reactions

Reactions on chat messages ([ADR-0361](../../../../../../../docs/adr/0361-chat-reactions-reach-the-agent.md)),
the app side is
`app/src/features/agent-session/message-reactions`.

| File             | Role                                                                          |
| ---------------- | ----------------------------------------------------------------------------- |
| `service.ts`     | The per-agent store, validation against the timeline, and the next-turn note. |
| `turn-note.ts`   | Wraps Bot turn admission to append the note to the provider prompt.           |
| `tool.ts`        | `react_to_message`, the agent's reaction on the person's latest message.      |
| `session.ts`     | `agent.reactions.*` and the change notice for chats a session asked about.    |
| `composition.ts` | Builds the host service. It loads an unloaded agent to read its timeline.     |

The turn note depends on `agentManager.setSongTurnAdmission`, which every foreground turn passes
through. The Bots composition installs the wrapped admission; if that call moves, the note moves with
it, or reactions stop reaching agents without any error.
