# Background, Quick Ask and popped-out windows

Desktop behaviour for running with the window closed.

- `index.ts` wires Electron: the tray, the global shortcut, the Quick Ask window and its IPC.
- `close-to-background.ts` decides whether closing a window hides it. On Windows, a close request
  for a window already in the tray quits: only the installer sends one. Opening Amble again shows
  the window from the tray. With the switch off, closing quits on a Mac too.
- `hotkey.ts` and `accelerator.ts` hold the shortcut; refused keys leave the previous ones in place.
- `popped-out-windows.ts` keeps the windows tabs were moved into, so the next start reopens them
  (`../detached-panels` does the reopening).

Settings live in `desktop-settings.json` under `background`. The renderer half is
`app/src/features/navigation/desktop-background`.
