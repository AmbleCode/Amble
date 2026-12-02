# Bot chat membership

One question, answered from every record that can make a conversation a Bot's: runtime
enrollment, the runtime's Bot conversations, the saved Bots document, Bot connection
reservations, Spaces page bindings and project room Coordinators.

- A Bot chat made in the app has no descriptor label, so a label check alone misses it.
- The check throws when a record cannot be read. Whoever guards a chat treats that as a Bot's.
- A new kind of Bot record belongs in `BotChatRecords`, so that shared chats keep refusing it.

The descriptor label and labels or owners of service chats are checked by the caller; see
[shared chat](../../../conversations/workspace-share/README.md).
