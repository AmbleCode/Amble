import { beforeEach, expect, test, vi } from "vitest";
import { registerDialogHandlers } from "./dialogs.js";
const f = vi.hoisted(() => ({
  message: vi.fn(async (_window: unknown, _options: unknown) => ({ response: 0 })),
  handlers: new Map<string, (...args: unknown[]) => Promise<unknown>>(),
  open: vi.fn(async (_window: unknown, _options: unknown) => ({
    canceled: false,
    filePaths: ["/chosen"],
    bookmarks: ["YWJj"] as string[] | undefined,
  })),
}));
vi.mock("electron", () => ({
  ipcMain: {
    handle: (name: string, listener: (...args: unknown[]) => Promise<unknown>) =>
      f.handlers.set(name, listener),
  },
  BrowserWindow: { fromWebContents: () => null, getFocusedWindow: () => null },
  dialog: { showOpenDialog: f.open, showMessageBox: f.message },
}));
beforeEach(() => {
  f.handlers.clear();
  f.open.mockClear();
  f.open.mockResolvedValue({ canceled: false, filePaths: ["/chosen"], bookmarks: ["YWJj"] });
});
test("Store folder selection authenticates first and persists OS bookmarks before returning the path", async () => {
  const save = vi.fn(async () => {});
  const event = { sender: {} } as Electron.IpcMainInvokeEvent;
  registerDialogHandlers((input) => input === event, { save });
  const open = f.handlers.get("paseo:dialog:open")!;
  await expect(
    open(
      "guest",
      new Proxy(
        {},
        {
          get() {
            throw new Error("inspected");
          },
        },
      ),
    ),
  ).rejects.toThrow("PREVIEW_IPC_DENIED");
  expect(f.open).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  await expect(open(event, { directory: true })).resolves.toBe("/chosen");
  expect(f.open.mock.calls[0]?.[1]).toMatchObject({ securityScopedBookmarks: true });
  expect(save).toHaveBeenCalledWith([{ path: "/chosen", bookmark: "YWJj" }]);
  save.mockRejectedValueOnce(new Error("persist failed"));
  await expect(open(event, { directory: true })).rejects.toThrow("persist failed");
  f.open.mockResolvedValueOnce({ canceled: false, filePaths: ["/chosen"], bookmarks: undefined });
  await expect(open(event, { directory: true })).rejects.toThrow(
    "MAC_APP_STORE_FOLDER_ACCESS_UNAVAILABLE",
  );
});
test("direct edition keeps its ordinary dialog without accepting renderer bookmark authority", async () => {
  registerDialogHandlers(() => true);
  await f.handlers.get("paseo:dialog:open")!(
    { sender: {} },
    { directory: true, securityScopedBookmarks: true },
  );
  expect(f.open.mock.calls[0]?.[1]).not.toHaveProperty("securityScopedBookmarks");
});
test("a message to read has one button, and a question still has two", async () => {
  registerDialogHandlers(() => true);
  const ask = f.handlers.get("paseo:dialog:ask")!;
  await expect(ask({ sender: {} }, "done", { acknowledge: true })).resolves.toBe(true);
  expect(f.message.mock.calls.at(-1)?.[1]).toMatchObject({ buttons: ["OK"] });
  await expect(ask({ sender: {} }, "sure?", {})).resolves.toBe(false);
  expect(f.message.mock.calls.at(-1)?.[1]).toMatchObject({ buttons: ["Cancel", "OK"] });
});
