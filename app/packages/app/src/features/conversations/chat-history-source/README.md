# Chat history source

A fork's first message carries a chat history attachment. This feature makes it openable: the
sent message shows a pill, and pressing it opens a read-only `chat_history` tab with the source
conversation up to the fork point. When the source is gone, the tab shows the snapshot saved with
the message. Protocol field and rules: ADR-0087. Tab target, identity and layout storage live in
`workspace-tabs/` and `stores/workspace-layout-storage.ts`; the data model is `chat-history/`.

- `open.ts` is the call site `agent-panel.tsx` and the draft composer use; the sent chip that opens a
  history is built in `components/message-attachments.tsx`. Keep shared files to those calls.
- `panel.tsx` renders the agent stream, which renders messages, which import `index.ts`. Only
  `panels/register-panels.ts` imports the panel, directly, so there is no import cycle. Do not
  export it from `index.ts`.
