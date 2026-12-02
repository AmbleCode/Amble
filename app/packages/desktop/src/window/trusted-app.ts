import type { IpcMainEvent, IpcMainInvokeEvent, WebContents } from "electron";

type AppIpcEvent = Pick<IpcMainEvent | IpcMainInvokeEvent, "sender" | "senderFrame">;

export function hasAppOrigin(url: string, expectedUrl: string): boolean {
  try {
    const actual = new URL(url);
    const expected = new URL(expectedUrl);
    return actual.protocol === expected.protocol && actual.host === expected.host;
  } catch {
    return false;
  }
}

export function isTrustedAppWindow(sender: WebContents, expectedUrl: string): boolean {
  return sender.getType() === "window" && hasAppOrigin(sender.getURL(), expectedUrl);
}

export function isTrustedAppIpc(event: AppIpcEvent, expectedUrl: string): boolean {
  return (
    isTrustedAppWindow(event.sender, expectedUrl) &&
    event.senderFrame != null &&
    event.senderFrame === event.sender.mainFrame &&
    hasAppOrigin(event.senderFrame.url, expectedUrl)
  );
}

export function requireTrustedAppIpc(event: AppIpcEvent, expectedUrl: string): void {
  if (!isTrustedAppIpc(event, expectedUrl)) throw new Error("PREVIEW_IPC_DENIED");
}
