# Ask about your screen (host side)

Answers one question about text or a picture the person selected in the desktop app.

- Offered providers: those whose adapter enforces a tool-free turn and accepts pictures
  (Claude, and OpenAI API-key profiles). The model gets no tools, MCP servers, workspace
  or chat history.
- Only a connection made on this computer may ask. Paired devices and the relay are refused.
- The capture is not written or logged here. Claude Code writes its own session transcript
  while the turn runs; it is deleted when the session closes (see `providers/claude`).
- The capture side lives in `packages/desktop/src/features/screen-ask/`.
