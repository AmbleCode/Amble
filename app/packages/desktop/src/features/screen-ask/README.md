# Ask about your screen

Press a shortcut and the screen freezes under Amble's own overlay. Drag a region, click a
window or use the highlighted text, check what will be sent, and ask in the box under the
selection. Off until the person turns it on (Settings > Tools & prompts, this computer).
Windows and macOS. Not in the Mac App Store build. The select-then-act layout follows
[Flameshot](https://github.com/flameshot-org/flameshot) (GPL-3.0); none of its code is used.

## Rules

- **Only an explicit action captures.** The one trigger is the global shortcut, which takes
  the picture of the screen under the pointer; a window's own picture needs a further click.
  No agent tool, schedule, paired device or remote message can request a capture.
  The composer's Screenshot entry opens the same overlay; the picture goes into that chat's
  draft, unsent, only when the person presses Add to chat.
- **No keyboard or mouse hooks.** `selection.ts` uses selection-hook's native object and
  never calls `start()`, which is what installs hooks. The clipboard fallback is off, so
  Amble never sends a copy shortcut or reads the clipboard.
- **Fail closed.** `guard.ts` asks Windows UI Automation (`IsPassword`) or the macOS
  accessibility API (`guard-macos.swift`, secure text fields and secure input). No answer
  about focus means no text. A window that cannot be checked is blacked out, or refused.
- **Amble's model picker is a separate window.** The app renderer draws it over the
  overlay. It is told only which providers and models can answer (no tools, pictures) and
  sends back a choice; the capture never reaches it. The choice and effort are remembered.
- **Excluded apps** (password managers, plus the person's list) are blacked out before the
  overlay is given the picture and are not listed as windows. Amble's own windows are hidden
  during a capture.
- **Nothing is saved.** Captures and answers live in the main process until the window
  closes. The overlay cannot save or copy the picture.
- **Send moves to a chat window.** A small window stays on top with the answer, takes
  follow-ups and closes with its button or Escape. A follow-up sends the same approved
  capture, the same model and the earlier turns. The chat window cannot capture. One ask at
  a time: the shortcut starts a new one and drops the old conversation.
- **Captured content is untrusted.** The host sends it to a model with no tools; the answer
  is shown as plain text.

## Limits

A secret that is ordinary visible text cannot be recognized: the preview and black-out are
the protection. Password detection depends on the app reporting the field. Apps running as
administrator may not be readable on Windows.

## Parts

| File                            | Job                                                              |
| ------------------------------- | ---------------------------------------------------------------- |
| `index.ts`                      | Shortcut and IPC                                                 |
| `controller.ts`                 | What is read, what is shown and what is sent                     |
| `guard.ts`, `guard-macos.swift` | Focused app and password fields                                  |
| `selection.ts`                  | Highlighted text                                                 |
| `capture.ts`                    | Screen and window pictures (node-screenshots)                    |
| `overlay.ts`, `ui/ask.*`        | The full-screen overlay: selection and question box              |
| `chat-window.ts`, `ui/chat.*`   | The small on-top window: answers and follow-ups                  |
| `model-picker-window.ts`        | The window the app draws the model picker in                     |
| `unpacked.ts`                   | Real-file paths for the pages loaded over `file://`              |
| `daemon.ts`                     | Local connection to the host (`server/src/features/screen-ask/`) |
