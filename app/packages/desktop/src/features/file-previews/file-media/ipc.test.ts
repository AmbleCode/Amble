import { EventEmitter } from "node:events";
import { afterEach, expect, test, vi } from "vitest";
import { registerFileMediaIpc } from "./index.js";

const handlers = vi.hoisted(
  () => new Map<string, (event: unknown, input: unknown) => Promise<unknown>>(),
);
vi.mock("electron", () => ({
  ipcMain: {
    handle: (name: string, fn: (event: unknown, input: unknown) => Promise<unknown>) =>
      handlers.set(name, fn),
    removeHandler: (name: string) => handlers.delete(name),
  },
}));
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
});
function event(id: number) {
  const sender = Object.assign(new EventEmitter(), { id, isDestroyed: () => false, send: vi.fn() });
  return { sender };
}
test("authentication precedes payload parsing and opening a listener", async () => {
  cleanup.push(registerFileMediaIpc(() => false));
  const payload = new Proxy(
    {},
    {
      get() {
        throw new Error("parsed before authentication");
      },
    },
  );
  await expect(handlers.get("amble:file-media")!(event(1), payload)).rejects.toThrow(
    "DOWNLOAD_DENIED",
  );
});
test("stream control belongs to its window and navigation closes the URL", async () => {
  cleanup.push(registerFileMediaIpc(() => true));
  const owner = event(1);
  const call = handlers.get("amble:file-media")!;
  const opened = (await call(owner, { action: "open", size: 100, mimeType: "video/mp4" })) as {
    id: string;
    uri: string;
  };
  await expect(call(event(2), { action: "close", id: opened.id })).rejects.toThrow(
    "DOWNLOAD_DENIED",
  );
  owner.sender.emit("did-start-navigation", {}, "app://other", false, true);
  await expect(fetch(opened.uri)).rejects.toThrow();
});
test("a late open cannot survive navigation", async () => {
  cleanup.push(registerFileMediaIpc(() => true));
  const owner = event(1);
  const opening = handlers.get("amble:file-media")!(owner, {
    action: "open",
    size: 100,
    mimeType: "video/mp4",
  });
  owner.sender.emit("did-start-navigation", {}, "app://other", false, true);
  await expect(opening).rejects.toThrow("DOWNLOAD_DENIED");
});
