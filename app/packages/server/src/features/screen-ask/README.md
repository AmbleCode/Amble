# Ask about your screen (host side)

Answers one question about text or a picture the person selected in the desktop app.

- Offered providers: those whose adapter enforces a tool-free turn and accepts pictures
  (Claude, and OpenAI API-key profiles). The model gets no tools, MCP servers, workspace
  or chat history.
- Only a connection made on this computer may ask. Paired devices and the relay are refused.
- The capture is not written or logged here. Claude Code writes its own session transcript
  while the turn runs; its one-time transcript folder is removed when the session closes,
  also after an error or cancel. A killed or crashed host can leave it behind.
- The capture side lives in `packages/desktop/src/features/screen-ask/`.
