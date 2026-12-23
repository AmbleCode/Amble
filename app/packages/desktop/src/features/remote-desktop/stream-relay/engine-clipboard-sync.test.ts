import { expect, test, vi } from "vitest";
import { encodeNativeClipboardBase64 } from "@getpaseo/protocol/native-clipboard-image";
import { DesktopStreamEngine } from "./engine.js";
import type { NativeClipboardSyncRead } from "./native-clipboard.js";

const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);
const PNG64 = encodeNativeClipboardBase64(PNG);

async function rig(options: { control?: boolean; sync?: boolean } = {}) {
  const read = vi.fn<(images: boolean) => Promise<NativeClipboardSyncRead>>(async () => ({
    kind: "text",
    text: "hello",
  }));
  const clipboard = {
    readText: vi.fn(() => "plain"),
    writeText: vi.fn(),
    ...(options.sync === false ? {} : { readSync: read, writePng: vi.fn() }),
  };
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [{ sourceId: "display", title: "Display", kind: "command" }],
      has: () => true,
    },
    capabilities: {
      encoders: ["software"],
      nativeClipboard: true,
      ...(options.sync === false ? {} : { nativeClipboardSync: true }),
    },
    clipboard,
    clipboardAllowed: () => true,
    pipeline: {
      start: async () => ({
        applyInput: () => ({ status: "accepted" }),
        signal: () => true,
        stop: async () => {},
      }),
    },
  });
  const opened = engine.openSession({
    paired: true,
    deviceId: "owner",
    sourceId: "display",
    grant: options.control === false ? "view" : "control",
  });
  if (opened.status !== "opened") throw new Error("expected open");
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { engine, clipboard, read, id: opened.session.sessionId };
}

test("a sync read returns text, an image only when asked, and a concealed item without content", async () => {
  const f = await rig();
  expect(await f.engine.clipboard(f.id, "read", true, undefined, { sync: true })).toEqual({
    status: "read",
    text: "hello",
  });
  f.read.mockResolvedValueOnce({ kind: "png", base64: PNG64 });
  expect(
    await f.engine.clipboard(f.id, "read", true, undefined, { sync: true, images: true }),
  ).toEqual({
    status: "image",
    format: "png",
    base64: PNG64,
  });
  // An adapter that returns a PNG to a request that did not ask for images gets no image out.
  f.read.mockResolvedValueOnce({ kind: "png", base64: PNG64 });
  expect(await f.engine.clipboard(f.id, "read", true, undefined, { sync: true })).toEqual({
    status: "empty",
  });
  f.read.mockResolvedValueOnce({ kind: "concealed" });
  expect(await f.engine.clipboard(f.id, "read", true, undefined, { sync: true })).toEqual({
    status: "concealed",
  });
  f.read.mockResolvedValueOnce({ kind: "png", base64: "AAAA" });
  expect(
    await f.engine.clipboard(f.id, "read", true, undefined, { sync: true, images: true }),
  ).toEqual({
    status: "empty",
  });
});

test("a PNG write is validated, then written; text and png together are refused", async () => {
  const f = await rig();
  expect(
    await f.engine.clipboard(f.id, "write", true, undefined, { png: PNG64, auto: true }),
  ).toEqual({
    status: "written",
  });
  expect(f.clipboard.writePng).toHaveBeenCalledWith(PNG);
  expect(await f.engine.clipboard(f.id, "write", true, undefined, { png: "AAAAAAAA" })).toEqual({
    status: "denied",
    code: "STREAM_INPUT_DENIED",
  });
  expect(await f.engine.clipboard(f.id, "write", true, "x", { png: PNG64 })).toEqual({
    status: "denied",
    code: "STREAM_INPUT_DENIED",
  });
  expect(f.clipboard.writePng).toHaveBeenCalledTimes(1);
});

test("view-only sessions cannot sync or write images", async () => {
  const f = await rig({ control: false });
  expect(await f.engine.clipboard(f.id, "read", true, undefined, { sync: true })).toEqual({
    status: "denied",
    code: "STREAM_INPUT_DENIED",
  });
  expect(await f.engine.clipboard(f.id, "write", true, undefined, { png: PNG64 })).toEqual({
    status: "denied",
    code: "STREAM_INPUT_DENIED",
  });
  expect(f.read).not.toHaveBeenCalled();
});

test("an engine without sync support refuses the new requests and keeps manual text working", async () => {
  const f = await rig({ sync: false });
  expect(await f.engine.clipboard(f.id, "read", true, undefined, { sync: true })).toEqual({
    status: "denied",
    code: "STREAM_UNAVAILABLE",
  });
  expect(await f.engine.clipboard(f.id, "write", true, undefined, { png: PNG64 })).toEqual({
    status: "denied",
    code: "STREAM_UNAVAILABLE",
  });
  expect(await f.engine.clipboard(f.id, "read", true)).toEqual({ status: "read", text: "plain" });
});

test("an unauthorized request never reaches the adapter", async () => {
  const f = await rig();
  expect(await f.engine.clipboard(f.id, "read", false, undefined, { sync: true })).toEqual({
    status: "denied",
    code: "STREAM_ACCESS_DENIED",
  });
  expect(f.read).not.toHaveBeenCalled();
});
