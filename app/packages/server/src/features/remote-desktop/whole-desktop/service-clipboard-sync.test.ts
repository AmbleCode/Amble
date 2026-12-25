import { expect, test, vi } from "vitest";
import { encodeNativeClipboardBase64 } from "@getpaseo/protocol/native-clipboard-image";
import type {
  NativeClipboardExtras,
  NativeClipboardResult,
} from "@getpaseo/protocol/whole-desktop";
import { WholeDesktopService, type DesktopCaller } from "./service.js";
import { defaultDesktopConfig } from "./store.js";

const PNG64 = encodeNativeClipboardBase64(
  Uint8Array.from(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      "base64",
    ),
  ),
);

async function rig(options: { sync?: boolean; control?: boolean; permission?: boolean } = {}) {
  let permission = options.permission !== false;
  const reply = vi.fn<
    (
      id: string,
      op: "read" | "write",
      text?: string,
      extras?: NativeClipboardExtras,
    ) => Promise<NativeClipboardResult>
  >(async (_id, op) => (op === "read" ? { status: "read", text: "hi" } : { status: "written" }));
  const descriptor = {
    sessionId: "native-session",
    sourceId: "display",
    grant: "control" as const,
    encoder: "software" as const,
  };
  const service = new WholeDesktopService({
    store: {
      read: () => ({ config: defaultDesktopConfig("win32"), password: "" }),
      write: vi.fn(),
    },
    native: {
      getCapabilities: () => ({
        encoders: ["software"],
        nativeClipboard: true,
        ...(options.sync === false ? {} : { nativeClipboardSync: true }),
      }),
      listDesktopScreens: () => [{ id: "display", label: "Display", width: 1280, height: 720 }],
      openDesktopSession: () => ({ status: "opened", session: descriptor }),
      bindViewer: () => () => {},
      signalSession: () => true,
      sendInput: () => ({ status: "accepted" }),
      getSession: () => descriptor,
      closeSession: vi.fn(),
      clipboard: reply,
    },
  });
  const controller = new AbortController();
  const caller: DesktopCaller = {
    source: {},
    kind: "owner",
    allowed: () => true,
    nativeAllowed: () => true,
    nativeInputAllowed: () => true,
    nativeClipboardAllowed: () => permission,
    signal: controller.signal,
    data: vi.fn(),
    ended: vi.fn(),
  };
  const opened = await service.open(caller, {
    grant: options.control === false ? "desktop-view" : "desktop-control",
  });
  if (opened.status !== "opened") throw new Error("expected native session");
  service.attach(caller.source, "native-session", opened.session.transport!);
  const call = (
    op: "read" | "write",
    text?: string,
    extras?: NativeClipboardExtras,
    authorized = true,
  ) => service.nativeClipboard(caller.source, "native-session", op, authorized, text, extras);
  return { service, opened, reply, call, revoke: () => (permission = false) };
}

test("a new host advertises sync and forwards a sync read with its flags", async () => {
  const f = await rig();
  try {
    expect(f.opened.session).toMatchObject({ nativeClipboard: true, nativeClipboardSync: true });
    expect(await f.call("read", undefined, { sync: true, images: true })).toEqual({
      status: "read",
      text: "hi",
    });
    expect(f.reply).toHaveBeenCalledWith("native-session", "read", undefined, {
      sync: true,
      images: true,
    });
  } finally {
    f.service.close();
  }
});

test("an old host does not advertise sync, refuses the new messages, and keeps manual text", async () => {
  const f = await rig({ sync: false });
  try {
    expect(f.opened.session.nativeClipboard).toBe(true);
    expect(f.opened.session.nativeClipboardSync).toBeUndefined();
    expect(await f.call("read", undefined, { sync: true })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(await f.call("write", undefined, { png: PNG64 })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(f.reply).not.toHaveBeenCalled();
    expect((await f.call("write", "manual")).status).toBe("written");
    expect((await f.call("read")).status).toBe("read");
  } finally {
    f.service.close();
  }
});

test("a view-only session cannot sync or write images", async () => {
  const f = await rig({ control: false });
  try {
    expect(await f.call("read", undefined, { sync: true })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(await f.call("write", undefined, { png: PNG64 })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(f.reply).not.toHaveBeenCalled();
  } finally {
    f.service.close();
  }
});

test("withdrawn clipboard permission stops sync reads and writes on the next message", async () => {
  const f = await rig();
  try {
    expect((await f.call("read", undefined, { sync: true })).status).toBe("read");
    f.revoke();
    expect((await f.call("read", undefined, { sync: true })).status).toBe("denied");
    expect((await f.call("write", undefined, { png: PNG64, auto: true })).status).toBe("denied");
    expect(f.reply).toHaveBeenCalledTimes(1);
  } finally {
    f.service.close();
  }
});

test("malformed images and mixed payloads are refused before the host", async () => {
  const f = await rig();
  try {
    for (const [text, extras] of [
      [undefined, { png: "AAAAAAAA" }],
      ["x", { png: PNG64 }],
      [undefined, undefined],
    ] as const)
      expect(await f.call("write", text, extras)).toEqual({
        status: "denied",
        code: "STREAM_INPUT_DENIED",
      });
    expect(await f.call("read", undefined, { images: true })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    expect(await f.call("read", undefined, { sync: true }, false)).toEqual({
      status: "denied",
      code: "STREAM_ACCESS_DENIED",
    });
    expect(f.reply).not.toHaveBeenCalled();
  } finally {
    f.service.close();
  }
});

test("a host answer the request did not ask for is never passed on", async () => {
  const f = await rig();
  try {
    f.reply.mockResolvedValueOnce({ status: "concealed" });
    expect(await f.call("read")).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
    f.reply.mockResolvedValueOnce({ status: "image", format: "png", base64: PNG64 });
    expect(await f.call("read", undefined, { sync: true })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    f.reply.mockResolvedValueOnce({ status: "image", format: "png", base64: PNG64 });
    expect((await f.call("read", undefined, { sync: true, images: true })).status).toBe("image");
  } finally {
    f.service.close();
  }
});

test("automatic operations are rate limited per session, manual ones are not", async () => {
  const f = await rig();
  try {
    for (let i = 0; i < 40; i++)
      expect((await f.call("read", undefined, { sync: true })).status).toBe("read");
    expect(await f.call("read", undefined, { sync: true })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect((await f.call("read")).status).toBe("read");
  } finally {
    f.service.close();
  }
});
