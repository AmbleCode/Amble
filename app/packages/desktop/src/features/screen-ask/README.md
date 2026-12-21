# Ask about your screen

Press a shortcut, choose highlighted text, a drawn region or a window, check what will be
sent, and ask. Off until the person turns it on (Settings > Tools & prompts, this computer).
Windows and macOS. Not in the Mac App Store build.

## Rules

- **Only an explicit action captures.** The one trigger is the global shortcut; region and
  window pictures need a further click. No agent tool, schedule, paired device or remote
  message can request a capture.
- **No keyboard or mouse hooks.** `selection.ts` uses selection-hook's native object and
  never calls `start()`, which is what installs hooks. The clipboard fallback is off, so
  Amble never sends a copy shortcut or reads the clipboard.
- **Fail closed.** `guard.ts` asks Windows UI Automation (`IsPassword`) or the macOS
  accessibility API (`guard-macos.swift`, secure text fields and secure input). No answer
  about focus means no text. A window that cannot be checked is blacked out, or refused.
- **Excluded apps** (password managers, plus the person's list) are blacked out before the
  region overlay is shown and are not listed as windows. Amble's own windows are hidden
  during a capture.
- **Nothing is saved.** Captures and answers live in the main process until the window
  closes. The overlay's copy-to-clipboard and save-to-file actions are replaced.
- **Captured content is untrusted.** The host sends it to a model with no tools; the answer
  is shown as plain text.

## Limits

A secret that is ordinary visible text cannot be recognized: the preview and black-out are
the protection. Password detection depends on the app reporting the field. Apps running as
administrator may not be readable on Windows.

## Parts

| File                            | Job                                                              |
| ------------------------------- | ---------------------------------------------------------------- |
| `index.ts`                      | Shortcut, ask window, IPC                                        |
| `controller.ts`                 | What is read, what is shown and what is sent                     |
| `guard.ts`, `guard-macos.swift` | Focused app and password fields                                  |
| `selection.ts`                  | Highlighted text                                                 |
| `capture.ts`, `overlay.ts`      | node-screenshots and electron-screenshots                        |
| `unpacked.ts`                   | Real-file paths for the pages loaded over `file://`              |
| `daemon.ts`                     | Local connection to the host (`server/src/features/screen-ask/`) |
