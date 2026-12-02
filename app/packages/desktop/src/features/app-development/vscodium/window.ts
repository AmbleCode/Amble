import { dialog, type BrowserWindow } from "electron";

export function isIdeNavigation(url: string, origin: string): boolean {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

export function configureIdeWindow(view: BrowserWindow, origin: string) {
  view.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  view.webContents.on("will-navigate", (event, url) => {
    if (!isIdeNavigation(url, origin)) event.preventDefault();
  });
  view.webContents.on("will-redirect", (event, url) => {
    if (!isIdeNavigation(url, origin)) event.preventDefault();
  });
  view.webContents.on("will-attach-webview", (event) => event.preventDefault());
  view.webContents.on("will-prevent-unload", (event) => {
    const choice = dialog.showMessageBoxSync(view, {
      type: "question",
      message: "Leave VSCodium IDE?",
      detail:
        "The editor has unsaved work. Leaving may discard edits and stops its terminals. Amble agents and app previews keep running.",
      buttons: ["Stay", "Leave IDE"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    // Electron interprets preventing this event as explicitly allowing unload.
    if (choice === 1) event.preventDefault();
  });
}
