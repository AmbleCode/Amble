# Message reactions

The React menu and chips under a reply, and the agent's reaction under a message the person sent
([ADR-0361](../../../../../../../docs/adr/0361-chat-reactions-reach-the-agent.md)).

- `ChatMessageActions` wraps the conversation stream and asks the host for the chat's reactions
  while the chat is on screen. A host without `features.messageReactions` draws nothing.
- A choice paints at once and is put back, with a toast, when the host does not save it.
- A read-only conversation shows chips and offers no change.
