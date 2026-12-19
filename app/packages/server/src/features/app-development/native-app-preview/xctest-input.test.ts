import { expect, test, vi } from "vitest";
import path from "node:path";
import { createNativeInteractionSession } from "./interaction.js";
import { createXCTestInputBridge } from "./xctest-input.js";
const token = "a".repeat(64);
function fixture(verify = async () => true, respond = true) {
  const files = new Map<string, string>();
  const lease = new AbortController();
  const session = createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session",
    grantId: "grant",
    grant: "control",
    leaseSignal: lease.signal,
    authorization: { authorize: () => true },
  });
  const filesystem = {
    read: vi.fn(async (file: string) => {
      const value = files.get(file);
      if (value === undefined) {
        const error = new Error("missing") as NodeJS.ErrnoException;
        error.code = "ENOENT";
        throw error;
      }
      return value;
    }),
    writeAtomic: vi.fn(async (file: string, value: string) => {
      files.set(file, value);
      if (respond && file.endsWith("request.json")) {
        const request = JSON.parse(value) as { token: string; sequence: number };
        files.set(
          path.join("/ipc", "response.json"),
          JSON.stringify({
            token: request.token,
            sequence: request.sequence,
            ok: true,
            width: 640,
            height: 320,
          }),
        );
      }
    }),
    remove: vi.fn(async (file: string) => {
      files.delete(file);
    }),
  };
  files.set(
    path.join("/ipc", "ready.json"),
    JSON.stringify({ token, ready: true, width: 320, height: 640 }),
  );
  return { files, filesystem, session, verify, lease };
}
function env(sequence: number, input: unknown) {
  return { sessionId: "session", grantId: "grant", generation: 1, sequence, input };
}

test("writes token-bound completed gesture and orientation", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
  });
  await bridge.sendInput(env(0, { kind: "touch", action: "down", pointerId: 0, x: 1, y: 2 }));
  await bridge.sendInput(env(1, { kind: "touch", action: "up", pointerId: 0, x: 3, y: 4 }));
  const request = JSON.parse(f.files.get(path.join("/ipc", "request.json"))!);
  expect(request.token).toBe(token);
  expect(request.input).toMatchObject({
    kind: "tap",
    x: 3,
    y: 4,
    width: 320,
    height: 640,
  });
  f.files.set(
    path.join("/ipc", "response.json"),
    JSON.stringify({ token, sequence: 1, ok: true, code: "OK", width: 640, height: 320 }),
  );
  await bridge.sendInput(env(2, { kind: "orientation", value: "landscape" }));
  expect(JSON.parse(f.files.get(path.join("/ipc", "request.json"))!).input).toMatchObject({
    kind: "orientation",
    value: "landscape",
  });
  await bridge.sendInput(env(3, { kind: "orientation", value: "landscape" }));
  await bridge.sendInput(env(4, { kind: "touch", action: "down", pointerId: 0, x: 500, y: 40 }));
  await bridge.sendInput(env(5, { kind: "touch", action: "up", pointerId: 0, x: 500, y: 40 }));
  expect(JSON.parse(f.files.get(path.join("/ipc", "request.json"))!).input).toMatchObject({
    width: 640,
    height: 320,
  });
  await bridge.stop();
});

test("passes hardware buttons and the watch crown through to the helper", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
  });
  for (const [index, input] of [
    { kind: "button", value: "home" },
    { kind: "crown", delta: -0.25 },
  ].entries()) {
    await bridge.sendInput(env(index + 1, input));
    expect(JSON.parse(f.files.get(path.join("/ipc", "request.json"))!).input).toEqual(input);
  }
  await bridge.stop();
});

test("denies forged token, target revocation and unsupported pointer before write", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
  });
  await expect(
    bridge.sendInput(env(0, { kind: "touch", action: "down", pointerId: 1, x: 1, y: 2 })),
  ).rejects.toThrow("IOS_XCTEST_INPUT_INVALID");
  await expect(
    bridge.sendInput({ ...env(1, { kind: "text", text: "x" }), grantId: "forged" }),
  ).rejects.toThrow();
  expect(f.filesystem.writeAtomic).not.toHaveBeenCalled();
});

test("stop waits pending response and removes only owned files", async () => {
  const f = fixture(async () => true, false);
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
    timeoutMs: 100,
  });
  const pending = bridge.sendInput(env(0, { kind: "text", text: "hello" }));
  await new Promise((resolve) => setTimeout(resolve, 5));
  f.lease.abort();
  await bridge.stop();
  await expect(pending).rejects.toThrow("IOS_XCTEST_INPUT_CANCELLED");
  expect(f.files.has(path.join("/ipc", "request.json"))).toBe(false);
});

test("uses target sequence across fresh viewer sessions while rejecting client replay", async () => {
  let sequence = 40;
  for (let index = 0; index < 2; index++) {
    const f = fixture();
    const bridge = await createXCTestInputBridge({
      ipcDirectory: "/ipc",
      token,
      session: f.session,
      filesystem: f.filesystem,
      viewport: { width: 320, height: 640 },
      verifyTarget: f.verify,
      nextSequence: () => ++sequence,
    });
    await bridge.sendInput(env(0, { kind: "text", text: "hello" }));
    expect(JSON.parse(f.files.get(path.join("/ipc", "request.json"))!).sequence).toBe(41 + index);
    await expect(bridge.sendInput(env(0, { kind: "text", text: "replayed" }))).rejects.toThrow();
    expect(f.filesystem.writeAtomic).toHaveBeenCalledTimes(1);
    await bridge.stop();
  }
});

test("skips a same-token receipt for an operation it already answered", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
    nextSequence: () => 41,
    timeoutMs: 2000,
  });
  f.filesystem.writeAtomic.mockImplementation(async (file: string, value: string) => {
    f.files.set(file, value);
    if (!file.endsWith("request.json")) return;
    // An interrupted earlier attempt already used sequence 40 and answered.
    f.files.set(
      path.join("/ipc", "response.json"),
      JSON.stringify({ token, sequence: 40, ok: true, width: 320, height: 640 }),
    );
  });
  const pending = bridge.sendInput(env(0, { kind: "text", text: "hello" }));
  await new Promise((resolve) => setTimeout(resolve, 60));
  // The helper now answers the operation that is actually in flight.
  f.files.set(
    path.join("/ipc", "response.json"),
    JSON.stringify({ token, sequence: 41, ok: true, width: 320, height: 640 }),
  );
  await expect(pending).resolves.toBeUndefined();
  await bridge.stop();
});

test("gives up on an endless stream of stale receipts instead of hanging", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
    nextSequence: () => 41,
    timeoutMs: 150,
  });
  f.filesystem.writeAtomic.mockImplementation(async (file: string, value: string) => {
    f.files.set(file, value);
    if (file.endsWith("request.json"))
      f.files.set(
        path.join("/ipc", "response.json"),
        JSON.stringify({ token, sequence: 40, ok: true, width: 320, height: 640 }),
      );
  });
  const started = Date.now();
  await expect(bridge.sendInput(env(0, { kind: "text", text: "hello" }))).rejects.toThrow(
    "IOS_XCTEST_INPUT_TIMEOUT",
  );
  // Bounded by its own deadline rather than waiting for an answer forever.
  expect(Date.now() - started).toBeLessThan(2000);
  await bridge.stop();
});

test("still fails a matching response whose own body is malformed", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
    timeoutMs: 300,
  });
  f.filesystem.writeAtomic.mockImplementation(async (file: string, value: string) => {
    f.files.set(file, value);
    if (file.endsWith("request.json")) {
      const request = JSON.parse(value) as { token: string; sequence: number };
      f.files.set(
        path.join("/ipc", "response.json"),
        JSON.stringify({ token: request.token, sequence: request.sequence }),
      );
    }
  });
  await expect(bridge.sendInput(env(0, { kind: "text", text: "hi" }))).rejects.toThrow(
    "IOS_XCTEST_INPUT_INVALID",
  );
  await bridge.stop();
});

test("surfaces the host's own fixed input failure code", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
    timeoutMs: 300,
  });
  f.filesystem.writeAtomic.mockImplementation(async (file: string, value: string) => {
    f.files.set(file, value);
    if (file.endsWith("request.json")) {
      const request = JSON.parse(value) as { token: string; sequence: number };
      f.files.set(
        path.join("/ipc", "response.json"),
        JSON.stringify({
          token: request.token,
          sequence: request.sequence,
          ok: false,
          code: "NATIVE_INPUT_FAILED",
        }),
      );
    }
  });
  await expect(bridge.sendInput(env(0, { kind: "text", text: "hi" }))).rejects.toThrow(
    "NATIVE_INPUT_FAILED",
  );
  await bridge.stop();
});

test("still denies a wrong token, a future sequence and a non-integer sequence", async () => {
  const receipts: Record<string, unknown>[] = [
    { token: "b".repeat(64), sequence: 0, ok: true },
    { token, sequence: 5, ok: true },
    { token, sequence: 1.5, ok: true },
    { token, sequence: -1, ok: true },
    { token, sequence: "1", ok: true },
  ];
  for (const receipt of receipts) {
    const f = fixture();
    const bridge = await createXCTestInputBridge({
      ipcDirectory: "/ipc",
      token,
      session: f.session,
      filesystem: f.filesystem,
      viewport: { width: 320, height: 640 },
      verifyTarget: f.verify,
      timeoutMs: 300,
    });
    f.filesystem.writeAtomic.mockImplementation(async (file: string, value: string) => {
      f.files.set(file, value);
      if (file.endsWith("request.json"))
        f.files.set(path.join("/ipc", "response.json"), JSON.stringify(receipt));
    });
    await expect(bridge.sendInput(env(0, { kind: "text", text: "hi" }))).rejects.toThrow(
      "IOS_XCTEST_INPUT_INVALID",
    );
    await bridge.stop();
  }
});

test("scopes a drag to the exact leased target and bounds its duration", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
    timeoutMs: 500,
  });
  await bridge.sendInput(env(0, { kind: "touch", action: "down", pointerId: 0, x: 160, y: 600 }));
  await bridge.sendInput(env(1, { kind: "touch", action: "move", pointerId: 0, x: 160, y: 300 }));
  await bridge.sendInput(env(2, { kind: "touch", action: "up", pointerId: 0, x: 160, y: 100 }));
  const request = JSON.parse(f.files.get(path.join("/ipc", "request.json"))!);
  expect(request.input).toMatchObject({
    kind: "swipe",
    x1: 160,
    y1: 600,
    x2: 160,
    y2: 100,
    width: 320,
    height: 640,
  });
  expect(request.input.durationMs).toBeGreaterThanOrEqual(1);
  expect(request.input.durationMs).toBeLessThanOrEqual(30_000);
  await bridge.stop();
});

test("streams press and moves without writing, then completes one bounded drag", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
  });
  await bridge.sendInput(env(0, { kind: "touch", action: "down", pointerId: 0, x: 10, y: 20 }));
  await bridge.sendInput(env(1, { kind: "touch", action: "move", pointerId: 0, x: 40, y: 50 }));
  await bridge.sendInput(env(2, { kind: "touch", action: "move", pointerId: 0, x: 70, y: 80 }));
  expect(f.filesystem.writeAtomic).not.toHaveBeenCalled();
  await bridge.sendInput(env(3, { kind: "touch", action: "up", pointerId: 0, x: 90, y: 100 }));
  expect(f.filesystem.writeAtomic).toHaveBeenCalledOnce();
  expect(JSON.parse(f.files.get(path.join("/ipc", "request.json"))!).input).toMatchObject({
    kind: "swipe",
    x1: 10,
    y1: 20,
    x2: 90,
    y2: 100,
    width: 320,
    height: 640,
  });
  await bridge.stop();
});

test("a still press becomes a tap, or a bounded press-and-hold after 500 ms", async () => {
  const f = fixture();
  let clock = 1_000;
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
    now: () => clock,
  });
  const press = async (start: number, duration: number, sequence: number) => {
    clock = start;
    await bridge.sendInput(
      env(sequence, { kind: "touch", action: "down", pointerId: 0, x: 120, y: 240 }),
    );
    clock = start + duration;
    await bridge.sendInput(
      env(sequence + 1, { kind: "touch", action: "up", pointerId: 0, x: 120, y: 240 }),
    );
    return JSON.parse(f.files.get(path.join("/ipc", "request.json"))!).input;
  };
  expect(await press(1_000, 120, 0)).toMatchObject({ kind: "tap", x: 120, y: 240 });
  expect(await press(2_000, 500, 2)).toEqual({
    kind: "swipe",
    x1: 120,
    y1: 240,
    x2: 120,
    y2: 240,
    width: 320,
    height: 640,
    durationMs: 500,
  });
  expect(await press(4_000, 90_000, 4)).toMatchObject({ kind: "swipe", durationMs: 30_000 });
  await bridge.stop();
});

test("sends Unicode text byte-for-byte within the bounded envelope", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
  });
  const text = "你好 👩🏽‍💻 café e\u0301";
  await bridge.sendInput(env(0, { kind: "text", text }));
  expect(JSON.parse(f.files.get(path.join("/ipc", "request.json"))!).input).toEqual({
    kind: "text",
    text,
  });
  await expect(bridge.sendInput(env(1, { kind: "text", text: "broken \ud800" }))).rejects.toThrow(
    "NATIVE_INPUT_INVALID",
  );
  await expect(bridge.sendInput(env(2, { kind: "text", text: "你".repeat(4097) }))).rejects.toThrow(
    "NATIVE_INPUT_INVALID",
  );
  const longest = "你".repeat(4096);
  await bridge.sendInput(env(3, { kind: "text", text: longest }));
  expect(JSON.parse(f.files.get(path.join("/ipc", "request.json"))!).input).toEqual({
    kind: "text",
    text: longest,
  });
  await bridge.stop();
});

test("refuses a move without a press and a point outside the leased viewport", async () => {
  const f = fixture();
  const bridge = await createXCTestInputBridge({
    ipcDirectory: "/ipc",
    token,
    session: f.session,
    filesystem: f.filesystem,
    viewport: { width: 320, height: 640 },
    verifyTarget: f.verify,
  });
  await expect(
    bridge.sendInput(env(0, { kind: "touch", action: "move", pointerId: 0, x: 1, y: 1 })),
  ).rejects.toThrow("IOS_XCTEST_INPUT_INVALID");
  await expect(
    bridge.sendInput(env(1, { kind: "touch", action: "down", pointerId: 0, x: 320, y: 1 })),
  ).rejects.toThrow("IOS_XCTEST_INPUT_INVALID");
  // The session bounds text before the bridge ever sees it.
  await expect(bridge.sendInput(env(2, { kind: "text", text: "x".repeat(4097) }))).rejects.toThrow(
    "NATIVE_INPUT_INVALID",
  );
  await bridge.stop();
});
