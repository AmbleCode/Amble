// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { dialog, ipcMain, BrowserWindow } from "electron";
import type {
  ExternalProtocolPromptRequest,
  ExternalProtocolPromptResult,
} from "./external-protocol-policy.js";

interface AskOptions {
  title?: string;
  okLabel?: string;
  cancelLabel?: string;
  kind?: "info" | "warning" | "error";
  defaultCancel?: boolean;
  /** A message to read, with one button instead of a choice. */
  acknowledge?: boolean;
}

interface AskWithCheckboxOptions extends AskOptions {
  checkboxLabel: string;
  checkboxChecked?: boolean;
}

interface OpenOptions {
  title?: string;
  defaultPath?: string;
  directory?: boolean;
  createDirectory?: boolean;
  multiple?: boolean;
  filters?: Array<{ name: string; extensions: string[] }>;
}

interface FolderAccess {
  save(entries: Array<{ path: string; bookmark: string }>): Promise<void>;
}

async function persistSelectedBookmarks(
  result: Electron.OpenDialogReturnValue,
  folderAccess: FolderAccess,
): Promise<void> {
  if (!result.bookmarks || result.bookmarks.length !== result.filePaths.length)
    throw new Error("MAC_APP_STORE_FOLDER_ACCESS_UNAVAILABLE");
  await folderAccess.save(
    result.filePaths.map((filePath, index) => ({
      path: filePath,
      bookmark: result.bookmarks![index]!,
    })),
  );
}

function resolveDialogType(kind: AskOptions["kind"]): "warning" | "error" | "question" {
  if (kind === "warning") return "warning";
  if (kind === "error") return "error";
  return "question";
}

export async function showExternalProtocolPrompt({
  protocol,
  url,
  parentWindow,
}: ExternalProtocolPromptRequest): Promise<ExternalProtocolPromptResult> {
  const win =
    parentWindow && !parentWindow.isDestroyed()
      ? parentWindow
      : (BrowserWindow.getFocusedWindow() ??
        BrowserWindow.getAllWindows().find((candidate) => !candidate.isDestroyed()) ??
        null);
  const options: Electron.MessageBoxOptions = {
    type: "question",
    title: "Open External Link",
    message: `Open "${protocol}" link in an external application?`,
    detail: url,
    buttons: ["Cancel", "Open"],
    defaultId: 0,
    cancelId: 0,
    checkboxLabel: `Always allow ${protocol} links`,
    checkboxChecked: false,
  };
  const result = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options);
  return {
    allowed: result.response === 1,
    alwaysAllow: result.response === 1 && result.checkboxChecked,
  };
}

export function registerDialogHandlers(
  isTrustedRequest: (event: Electron.IpcMainInvokeEvent) => boolean,
  folderAccess?: FolderAccess,
): void {
  ipcMain.handle("paseo:dialog:ask", async (event, message: string, options?: AskOptions) => {
    if (!isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    const win = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showMessageBox(win ?? BrowserWindow.getFocusedWindow()!, {
      type: resolveDialogType(options?.kind),
      title: options?.title ?? "Confirm",
      message,
      ...(options?.acknowledge
        ? { buttons: [options.okLabel ?? "OK"], defaultId: 0, cancelId: 0 }
        : {
            buttons: [options?.cancelLabel ?? "Cancel", options?.okLabel ?? "OK"],
            defaultId: options?.defaultCancel ? 0 : 1,
            cancelId: 0,
          }),
    });
    return options?.acknowledge === true || result.response === 1;
  });

  ipcMain.handle(
    "paseo:dialog:askWithCheckbox",
    async (event, message: string, options: AskWithCheckboxOptions) => {
      if (!isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
      const win = BrowserWindow.fromWebContents(event.sender);
      const result = await dialog.showMessageBox(win ?? BrowserWindow.getFocusedWindow()!, {
        type: resolveDialogType(options.kind),
        title: options.title ?? "Confirm",
        message,
        buttons: [options.cancelLabel ?? "Cancel", options.okLabel ?? "OK"],
        defaultId: 1,
        cancelId: 0,
        checkboxLabel: options.checkboxLabel,
        checkboxChecked: options.checkboxChecked ?? false,
      });
      return {
        confirmed: result.response === 1,
        dontAskAgain: result.checkboxChecked,
      };
    },
  );

  ipcMain.handle("paseo:dialog:open", async (event, options?: OpenOptions) => {
    if (!isTrustedRequest(event)) throw new Error("PREVIEW_IPC_DENIED");
    const win = BrowserWindow.fromWebContents(event.sender);
    const properties: Electron.OpenDialogOptions["properties"] = [];
    if (options?.directory) properties.push("openDirectory");
    if (options?.createDirectory) properties.push("createDirectory");
    if (options?.multiple) properties.push("multiSelections");
    if (!options?.directory) properties.push("openFile");

    const result = await dialog.showOpenDialog(win ?? BrowserWindow.getFocusedWindow()!, {
      title: options?.title,
      defaultPath: options?.defaultPath,
      properties,
      filters: options?.filters,
      ...(folderAccess ? { securityScopedBookmarks: true } : {}),
    });

    if (result.canceled) return null;
    if (folderAccess) await persistSelectedBookmarks(result, folderAccess);
    return options?.multiple ? result.filePaths : (result.filePaths[0] ?? null);
  });
}
