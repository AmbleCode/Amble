# Background, Quick Ask and popped-out windows

Desktop behaviour for running with the window closed.

- `index.ts` wires Electron: the tray, the global shortcut, the Quick Ask window and its IPC.
- `close-to-background.ts` decides whether closing a window hides it.
- `hotkey.ts` and `accelerator.ts` hold the shortcut; refused keys leave the previous ones in place.
- `popped-out-windows.ts` keeps the windows tabs were moved into, so the next start reopens them
  (`../detached-panels` does the reopening).

Settings live in `desktop-settings.json` under `background`. The renderer half is
`app/src/features/navigation/desktop-background`.
