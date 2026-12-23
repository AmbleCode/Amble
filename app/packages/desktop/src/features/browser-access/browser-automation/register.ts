import { ipcMain } from "electron";
import type { BrowserRegistry } from "./service.js";

export interface IpcHandlerRegistry {
  handle(channel: string, listener: (...args: unknown[]) => unknown): void;
}

export function registerBrowserAutomationIpc(options?: {
  ipc?: IpcHandlerRegistry;
  /** Tabs outside the window's webviews, such as the real-profile browser. */
  extraRegistry?: BrowserRegistry;
}): void {
  const ipc = options?.ipc ?? ipcMain;
  ipc.handle(
    "paseo:browser:execute-automation-command",
    async (event, rawRequest: unknown, rawContext: unknown) => {
      const { handleBrowserAutomationCommand } = await import("./ipc.js");
      return handleBrowserAutomationCommand({
        event,
        rawRequest,
        rawContext,
        extraRegistry: options?.extraRegistry,
      });
    },
  );
}
