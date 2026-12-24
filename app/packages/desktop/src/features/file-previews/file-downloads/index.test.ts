import { afterEach, expect, test, vi } from "vitest";
import type { IpcMainInvokeEvent } from "electron";
const electron = vi.hoisted(() => ({
  handle: vi.fn(),
  removeHandler: vi.fn(),
  choose: vi.fn(),
  fetch: vi.fn(),
  open: vi.fn(async () => ""),
  reveal: vi.fn(),
}));
vi.mock("electron", () => ({
  ipcMain: { handle: electron.handle, removeHandler: electron.removeHandler },
  dialog: { showSaveDialog: electron.choose },
  BrowserWindow: { getAllWindows: () => [{ webContents: { id: 1 } }] },
  net: { fetch: electron.fetch },
  shell: { openPath: electron.open, showItemInFolder: electron.reveal },
}));
vi.mock("electron-log/main", () => ({ default: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
import { registerFileDownloadIpc } from "./index.js";
let dispose: (() => Promise<void>) | undefined;
afterEach(async () => {
  await dispose?.();
  vi.clearAllMocks();
});
test("IPC denies untrusted senders before validation or any dialog/file/network work", async () => {
  dispose = registerFileDownloadIpc(() => false);
  const handler = electron.handle.mock.calls[0][1] as (
    event: IpcMainInvokeEvent,
    input: unknown,
  ) => Promise<unknown>;
  await expect(handler({} as IpcMainInvokeEvent, null)).rejects.toThrow("DOWNLOAD_DENIED");
  expect(electron.choose).not.toHaveBeenCalled();
  expect(electron.fetch).not.toHaveBeenCalled();
});
test("invalid input and arbitrary file URLs never start network reads", async () => {
  dispose = registerFileDownloadIpc(() => true);
  const handler = electron.handle.mock.calls[0][1] as (
    event: IpcMainInvokeEvent,
    input: unknown,
  ) => Promise<unknown>;
  const event = { sender: { id: 1, once: vi.fn(), on: vi.fn() } } as unknown as IpcMainInvokeEvent;
  await expect(
    handler(event, { action: "write", id: "invalid", offset: -1, bytes: new Uint8Array() }),
  ).rejects.toThrow("DOWNLOAD_INVALID_REQUEST");
  await expect(
    handler(event, {
      action: "legacy",
      id: "11111111-1111-4111-8111-111111111111",
      url: "file:///private-file",
      authorization: null,
    }),
  ).rejects.toThrow("DOWNLOAD_SAVE_FAILED");
  expect(electron.choose).not.toHaveBeenCalled();
  expect(electron.fetch).not.toHaveBeenCalled();
});

test("file actions deny untrusted senders before parsing and cannot accept raw paths", async () => {
  let allowed = false;
  dispose = registerFileDownloadIpc(() => allowed);
  const handler = electron.handle.mock.calls.find(
    ([channel]) => channel === "amble:file-download-action",
  )![1];
  await expect(handler({} as IpcMainInvokeEvent, null)).rejects.toThrow("DOWNLOAD_DENIED");
  allowed = true;
  const event = { sender: { id: 1 } } as IpcMainInvokeEvent;
  for (const input of [
    { action: "open", path: "C:/private/file.txt" },
    { action: "reveal", id: "11111111-1111-4111-8111-111111111111", path: "extra" },
    { action: "execute", id: "11111111-1111-4111-8111-111111111111" },
  ])
    await expect(handler(event, input)).rejects.toThrow("DOWNLOAD_INVALID_REQUEST");
  await expect(
    handler(event, { action: "open", id: "11111111-1111-4111-8111-111111111111" }),
  ).rejects.toThrow("DOWNLOAD_OPEN_FAILED");
  expect(electron.open).not.toHaveBeenCalled();
  expect(electron.reveal).not.toHaveBeenCalled();
});
