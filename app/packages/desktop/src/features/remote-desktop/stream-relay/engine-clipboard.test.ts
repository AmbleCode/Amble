import { expect, test, vi } from "vitest";
import { DesktopStreamEngine } from "./engine.js";
import { createNativeClipboardAdapter } from "./native-clipboard.js";
import { EngineCommandSinkAdapter } from "./engine-command-sink.js";
function rig(control = true, capable = true) {
  let allowed = true;
  const clipboard = {
    readText: vi.fn<() => string | Promise<string>>(() => "\u4e2d\r\n\t\ud83d\ude00"),
    writeText: vi.fn(),
  };
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [{ sourceId: "display", title: "Display", kind: "command" }],
      has: () => true,
    },
    capabilities: { encoders: ["software"], nativeClipboard: capable },
    clipboard,
    clipboardAllowed: () => allowed,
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
    grant: control ? "control" : "view",
  });
  if (opened.status !== "opened") throw new Error("expected open");
  return {
    engine,
    clipboard,
    id: opened.session.sessionId,
    deny: () => {
      allowed = false;
    },
  };
}

test("private clipboard command maps only the admitted daemon session and stops with its capture", async () => {
  const f = rig();
  const sink = new EngineCommandSinkAdapter(f.engine);
  const request = {
    type: "stream.engine.clipboard.request" as const,
    requestId: "read",
    sessionId: "daemon-session",
    operation: "read" as const,
    authorized: true as const,
  };
  try {
    expect(await sink.clipboard(request)).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    expect(f.clipboard.readText).not.toHaveBeenCalled();
    await sink.open({
      type: "stream.engine.open.request",
      requestId: "open",
      sessionId: "daemon-session",
      sourceId: "display",
      grant: "control",
    });
    await Promise.resolve();
    expect((await sink.clipboard(request)).status).toBe("read");
    sink.stop("daemon-session");
    expect(await sink.clipboard(request)).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    expect(f.clipboard.readText).toHaveBeenCalledTimes(1);
  } finally {
    await f.engine.close();
  }
});
test("explicit clipboard preserves text; view reads but cannot write", async () => {
  const f = rig(false);
  await Promise.resolve();
  expect(await f.engine.clipboard(f.id, "read", true)).toEqual({
    status: "read",
    text: "\u4e2d\r\n\t\ud83d\ude00",
  });
  expect(await f.engine.clipboard(f.id, "write", true, "x")).toEqual({
    status: "denied",
    code: "STREAM_INPUT_DENIED",
  });
  expect(f.clipboard.writeText).not.toHaveBeenCalled();
  await f.engine.close();
});
test("no explicit permission, lock/source denial and invalid text never dispatch", async () => {
  const f = rig();
  await Promise.resolve();
  expect((await f.engine.clipboard(f.id, "read", false)).status).toBe("denied");
  for (const text of ["\0", "\ud800", "\ud83d\ude00".repeat(16385)])
    expect((await f.engine.clipboard(f.id, "write", true, text)).status).toBe("denied");
  f.deny();
  expect((await f.engine.clipboard(f.id, "read", true)).status).toBe("denied");
  expect(f.clipboard.readText).not.toHaveBeenCalled();
  expect(f.clipboard.writeText).not.toHaveBeenCalled();
  await f.engine.close();
});
test("capability absence and stopped sessions fail closed", async () => {
  const f = rig(true, false);
  await Promise.resolve();
  expect((await f.engine.clipboard(f.id, "read", true)).status).toBe("denied");
  f.engine.closeSession(f.id);
  expect((await f.engine.clipboard(f.id, "read", true)).status).toBe("denied");
  expect(f.clipboard.readText).not.toHaveBeenCalled();
  await f.engine.close();
});
test("late read after stop or fresh policy denial returns no clipboard content", async () => {
  for (const stop of [true, false]) {
    const f = rig();
    await Promise.resolve();
    let finish!: (text: string) => void;
    f.clipboard.readText.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const result = f.engine.clipboard(f.id, "read", true);
    if (stop) f.engine.closeSession(f.id);
    else f.deny();
    finish("secret");
    expect(await result).toEqual({ status: "denied", code: "STREAM_REVOKED" });
    await f.engine.close();
  }
});
test("adapter validates again immediately before OS dispatch and never retries", async () => {
  const os = { readText: vi.fn(() => "\ud800"), writeText: vi.fn() };
  const adapter = createNativeClipboardAdapter(os);
  await expect(adapter.writeText("\0")).rejects.toThrow("STREAM_INPUT_DENIED");
  expect(os.writeText).not.toHaveBeenCalled();
  await expect(adapter.readText()).rejects.toThrow("STREAM_UNAVAILABLE");
  expect(os.readText).toHaveBeenCalledTimes(1);
  await adapter.writeText("A\r\n\t\ud83d\ude00");
  expect(os.writeText).toHaveBeenCalledExactlyOnceWith("A\r\n\t\ud83d\ude00");
});

test("Electron async clipboard adapter waits for read and write completion", async () => {
  let read!: (text: string) => void;
  let written!: () => void;
  const os = {
    readText: vi.fn(
      () =>
        new Promise<string>((resolve) => {
          read = resolve;
        }),
    ),
    writeText: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          written = resolve;
        }),
    ),
  };
  const adapter = createNativeClipboardAdapter(os);
  const reading = adapter.readText();
  let readDone = false;
  void Promise.resolve(reading).then(() => {
    readDone = true;
    return undefined;
  });
  await Promise.resolve();
  expect(readDone).toBe(false);
  read("remote\r\n\t😀");
  expect(await reading).toBe("remote\r\n\t😀");
  const writing = adapter.writeText("sent");
  let writeDone = false;
  void Promise.resolve(writing).then(() => {
    writeDone = true;
    return undefined;
  });
  await Promise.resolve();
  expect(writeDone).toBe(false);
  written();
  await writing;
  await Promise.resolve();
  expect(writeDone).toBe(true);
});

test("async adapter rejection and permission loss after OS completion never claim success", async () => {
  const f = rig();
  await Promise.resolve();
  f.clipboard.readText.mockRejectedValueOnce(new Error("private OS error"));
  expect(await f.engine.clipboard(f.id, "read", true)).toEqual({
    status: "denied",
    code: "STREAM_UNAVAILABLE",
  });
  let written!: () => void;
  f.clipboard.writeText.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      written = resolve;
    }),
  );
  const writing = f.engine.clipboard(f.id, "write", true, "sent");
  f.deny();
  written();
  expect(await writing).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  await f.engine.close();
});
