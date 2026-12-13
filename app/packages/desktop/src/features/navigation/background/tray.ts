// Amble in the tray (the Mac's menu bar) while its window is closed. Adapted from Hermes Conduit
// Desktop, Copyright (c) 2026 Eric (MIT; see legal/third-party-notices.txt).
import type { MenuItemConstructorOptions } from "electron";

export interface TrayActions {
  open(): void;
  newChat(): void;
  quickAsk(): void;
  quit(): void;
}

export function trayMenuTemplate(
  actions: TrayActions,
  quickAskShortcut: string | null,
): MenuItemConstructorOptions[] {
  return [
    { label: "Open Amble", click: () => actions.open() },
    { label: "New chat", click: () => actions.newChat() },
    {
      label: "Quick Ask",
      ...(quickAskShortcut ? { accelerator: quickAskShortcut } : {}),
      click: () => actions.quickAsk(),
    },
    { type: "separator" },
    { label: "Quit Amble", click: () => actions.quit() },
  ];
}
