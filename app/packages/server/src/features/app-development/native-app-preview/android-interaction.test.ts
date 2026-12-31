import { expect, test, vi } from "vitest";
import { createNativeInteractionSession } from "./interaction.js";
import { createAndroidInteractionAdapter } from "./android-interaction.js";

function png(width = 2, height = 3, size = 33): Uint8Array {
  const bytes = new Uint8Array(Math.max(size, 33));
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}
function rig(
  overrides: {
    verify?: () => Promise<boolean>;
    runBinary?: () => Promise<{ exitCode: number; bytes: Uint8Array }>;
  } = {},
) {
  const lease = new AbortController();
  const session = createNativeInteractionSession({
    projectId: "p",
    workspaceId: "w",
    targetId: "t",
    deviceId: "d",
    sessionId: "s",
    grantId: "g",
    grant: "control",
    leaseSignal: lease.signal,
    authorization: { authorize: () => true },
  });
  const commands: string[][] = [];
  const operations = {
    run: vi.fn(async (_exe: string, args: readonly string[]) => {
      commands.push([...args]);
      return { exitCode: 0, stdout: "", stderr: "" };
    }),
    runBinary: vi.fn(overrides.runBinary ?? (async () => ({ exitCode: 0, bytes: png() }))),
  };
  const adapter = createAndroidInteractionAdapter({
    target: { serial: "emulator-5554", verifyOwnedTarget: overrides.verify ?? (async () => true) },
    operations,
    session,
  });
  return { lease, session, commands, operations, adapter };
}
function envelope(session: ReturnType<typeof rig>["session"], input: unknown, sequence = 0) {
  return {
    sessionId: session.binding.sessionId,
    grantId: session.binding.grantId,
    generation: session.generation,
    sequence,
    input,
  };
}

test("uses the exact leased serial and fixed input commands", async () => {
  const { session, commands, adapter } = rig();
  await adapter.sendInput(
    envelope(session, { kind: "touch", action: "down", pointerId: 0, x: 2, y: 3 }),
  );
  await adapter.sendInput(
    envelope(session, { kind: "swipe", x1: 1, y1: 2, x2: 3, y2: 4, durationMs: 20 }, 1),
  );
  await adapter.sendInput(envelope(session, { kind: "orientation", value: "portrait" }, 2));
  await adapter.sendInput(envelope(session, { kind: "orientation", value: "landscape" }, 3));
  await adapter.sendInput(
    envelope(session, { kind: "text", text: "Hello from Amble keyboard!" }, 4),
  );
  expect(commands).toEqual([
    ["-s", "emulator-5554", "shell", "input", "motionevent", "DOWN", "2", "3"],
    ["-s", "emulator-5554", "shell", "input", "swipe", "1", "2", "3", "4", "20"],
    ["-s", "emulator-5554", "shell", "cmd", "window", "user-rotation", "lock", "0"],
    ["-s", "emulator-5554", "shell", "cmd", "window", "user-rotation", "lock", "1"],
    ["-s", "emulator-5554", "shell", "input", "text", "'Hello%sfrom%sAmble%skeyboard!'"],
  ]);
});

test("types shell punctuation as literal text", async () => {
  const { session, commands, adapter } = rig();
  await adapter.sendInput(
    envelope(session, { kind: "text", text: "it's (a) & b; $(reboot) `x` | 100%s\nok" }),
  );
  expect(commands.map((args) => args.slice(4))).toEqual([
    ["text", "'it'\\''s%s(a)%s&%sb;%s$(reboot)%s`x`%s|%s100%'"],
    ["text", "'s'"],
    ["keyevent", "66"],
    ["text", "'ok'"],
  ]);
});

test("refuses text the virtual keyboard cannot type, before sending anything", async () => {
  const { session, commands, adapter } = rig();
  await expect(
    adapter.sendInput(envelope(session, { kind: "text", text: "hello\nJosé" })),
  ).rejects.toThrow("NATIVE_INPUT_REFUSED:text-unsupported");
  await expect(
    adapter.sendInput(envelope(session, { kind: "text", text: "a\n".repeat(40) }, 1)),
  ).rejects.toThrow("NATIVE_INPUT_REFUSED:text-too-long");
  expect(commands).toEqual([]);
  expect(session.signal.aborted).toBe(false);
});

test("splits long text into bounded commands", async () => {
  const { session, commands, adapter } = rig();
  await adapter.sendInput(envelope(session, { kind: "text", text: "'".repeat(1200) }));
  expect(commands).toHaveLength(3);
  expect(Math.max(...commands.map((args) => args.at(-1)!.length))).toBeLessThanOrEqual(4096);
});

test("rejects target substitution", async () => {
  const { session, adapter } = rig({ verify: async () => false });
  await expect(
    adapter.sendInput(
      envelope(session, { kind: "touch", action: "down", pointerId: 0, x: 1, y: 1 }),
    ),
  ).rejects.toThrow("ANDROID_INTERACTION_TARGET_DENIED");
});

test("rechecks authorization after target verification and snapshots the serial", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let allowed = true;
  const lease = new AbortController();
  const session = createNativeInteractionSession({
    projectId: "p",
    workspaceId: "w",
    targetId: "t",
    deviceId: "d",
    sessionId: "s",
    grantId: "g",
    grant: "control",
    leaseSignal: lease.signal,
    authorization: { authorize: () => allowed },
  });
  const commands: string[][] = [];
  const target = {
    serial: "emulator-5554",
    verifyOwnedTarget: vi.fn(async () => {
      await gate;
      return true;
    }),
  };
  const adapter = createAndroidInteractionAdapter({
    target,
    session,
    operations: {
      run: vi.fn(async (_e, args) => {
        commands.push([...args]);
        return { exitCode: 0, stdout: "", stderr: "" };
      }),
      runBinary: vi.fn(async () => ({ exitCode: 0, bytes: png() })),
    },
  });
  const pending = adapter.sendInput(
    envelope(session, { kind: "swipe", x1: 1, y1: 1, x2: 2, y2: 2, durationMs: 2 }),
  );
  await Promise.resolve();
  allowed = false;
  target.serial = "emulator-5556";
  release();
  await expect(pending).rejects.toThrow("NATIVE_INPUT_DENIED");
  expect(commands).toHaveLength(0);
});

test("captures only bounded PNGs and rejects revocation during capture", async () => {
  const { session, adapter, lease } = rig({
    runBinary: async () => {
      lease.abort();
      return { exitCode: 0, bytes: png() };
    },
  });
  await expect(
    adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: session.generation,
      sequence: 0,
      width: 2,
      height: 3,
    }),
  ).rejects.toThrow("ANDROID_INTERACTION_CANCELLED");
  const bounded = rig({
    runBinary: async () => ({ exitCode: 0, bytes: png(2, 3, 16 * 1024 * 1024 + 1) }),
  });
  await expect(
    bounded.adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: bounded.session.generation,
      sequence: 0,
      width: 2,
      height: 3,
    }),
  ).rejects.toThrow("ANDROID_INTERACTION_FRAME_TOO_LARGE");
});

test("returns a PNG frame with validated IHDR dimensions", async () => {
  const { session, adapter } = rig();
  const result = await adapter.captureFrame({
    sessionId: "s",
    grantId: "g",
    generation: session.generation,
    sequence: 0,
    width: 2,
    height: 3,
  });
  expect(result.codec).toBe("png");
  expect(result.width).toBe(2);
  expect(result.height).toBe(3);
});

test("retries a frame while Android applies an orientation change", async () => {
  let captures = 0;
  const { session, adapter } = rig({
    runBinary: async () => ({
      exitCode: 0,
      bytes: png(captures++ === 0 ? 3 : 2, captures === 1 ? 2 : 3),
    }),
  });
  const result = await adapter.captureFrame({
    sessionId: "s",
    grantId: "g",
    generation: session.generation,
    sequence: 0,
    width: 2,
    height: 3,
  });
  expect(result.width).toBe(2);
  expect(result.height).toBe(3);
  expect(captures).toBe(2);
});

test("snapshots runner methods and rejects non-finite capture dimensions", async () => {
  const fixture = rig();
  const original = fixture.operations.run;
  const replacement = vi.fn(async () => ({ exitCode: 1, stdout: "secret", stderr: "secret" }));
  fixture.operations.run = replacement;
  await fixture.adapter.sendInput(
    envelope(fixture.session, { kind: "swipe", x1: 1, y1: 1, x2: 2, y2: 2, durationMs: 2 }),
  );
  expect(original).toHaveBeenCalled();
  expect(replacement).not.toHaveBeenCalled();
  await expect(
    fixture.adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: fixture.session.generation,
      sequence: 0,
      width: Number.NaN,
      height: 3,
    }),
  ).rejects.toThrow("ANDROID_INTERACTION_INVALID");
  expect(fixture.operations.runBinary).not.toHaveBeenCalled();
});

test("rejects unsupported pointer ids and concurrent operations", async () => {
  const { session, adapter } = rig();
  await expect(
    adapter.sendInput(
      envelope(session, { kind: "touch", action: "down", pointerId: 1, x: 1, y: 1 }),
    ),
  ).rejects.toThrow("ANDROID_INTERACTION_INVALID");
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const busy = rig({
    verify: async () => {
      await gate;
      return true;
    },
  });
  const first = busy.adapter.sendInput(
    envelope(busy.session, { kind: "swipe", x1: 1, y1: 1, x2: 2, y2: 2, durationMs: 2 }),
  );
  await Promise.resolve();
  await expect(
    busy.adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: busy.session.generation,
      sequence: 0,
      width: 2,
      height: 3,
    }),
  ).rejects.toThrow("ANDROID_INTERACTION_BUSY");
  release();
  await first;
});

test("reads the screen's elements with the leased serial and checks ownership", async () => {
  const { operations, adapter } = rig();
  operations.run.mockResolvedValueOnce({
    exitCode: 0,
    stdout:
      '<?xml version="1.0"?><hierarchy><node text="Go" class="android.widget.Button" clickable="true" enabled="true" bounds="[0,0][100,50]" />UI hierchary dumped to: /dev/tty',
    stderr: "",
  });
  const snapshot = await adapter.describeScreen();
  expect(operations.run.mock.calls[0]![1]).toEqual([
    "-s",
    "emulator-5554",
    "exec-out",
    "uiautomator",
    "dump",
    "/dev/tty",
  ]);
  expect(snapshot.elements).toMatchObject([{ label: "Go", x: 50, y: 25 }]);
});

test("refuses to read the screen of a substituted target", async () => {
  const { adapter } = rig({ verify: async () => false });
  await expect(adapter.describeScreen()).rejects.toMatchObject({
    code: "ANDROID_INTERACTION_TARGET_DENIED",
  });
});

function liveRig(ready: boolean) {
  const base = rig();
  const live = {
    ready: vi.fn(() => ready),
    touch: vi.fn(async (_action: string, _x: number, _y: number) => {}),
    paste: vi.fn(async (_text: string) => {}),
    release: vi.fn(),
  };
  const adapter = createAndroidInteractionAdapter({
    target: { serial: "emulator-5554", verifyOwnedTarget: async () => true },
    operations: base.operations,
    session: base.session,
    live,
  });
  let sequence = 0;
  const send = (input: unknown) => adapter.sendInput(envelope(base.session, input, sequence++));
  const touch = (action: "down" | "move" | "up") =>
    send({ kind: "touch", action, pointerId: 0, x: 2, y: 3 });
  return { ...base, live, send, touch };
}

test("touch and other text go over the live connection, plain text stays on adb", async () => {
  const f = liveRig(true);
  await f.touch("down");
  await f.touch("move");
  await f.touch("up");
  await f.send({ kind: "text", text: "héllo\r\n日本" });
  expect(f.live.touch.mock.calls.map((call) => call[0])).toEqual(["down", "move", "up"]);
  expect(f.live.paste.mock.calls[0]![0]).toBe("héllo\n日本");
  expect(f.commands).toEqual([]);
  await f.send({ kind: "text", text: "ok" });
  expect(f.commands).toHaveLength(1);
  f.lease.abort();
  expect(f.live.release).toHaveBeenCalled();
});

test("adb carries a gesture that began before the connection, or whose live send failed", async () => {
  const late = liveRig(false);
  await late.touch("down");
  late.live.ready.mockReturnValue(true);
  await late.touch("up");
  expect(late.live.touch).not.toHaveBeenCalled();
  expect(late.commands.map((args) => args[5])).toEqual(["DOWN", "UP"]);

  const broken = liveRig(true);
  broken.live.touch.mockRejectedValue(new Error("gone"));
  await broken.touch("down");
  await broken.touch("up");
  expect(broken.live.touch).toHaveBeenCalledTimes(1);
  expect(broken.commands.map((args) => args[5])).toEqual(["DOWN", "UP"]);
  broken.live.paste.mockRejectedValue(new Error("gone"));
  await expect(broken.send({ kind: "text", text: "é" })).rejects.toThrow(
    "NATIVE_INPUT_REFUSED:text-unsupported",
  );
});

test("presses Home and turns a watch's crown, and refuses Apple's Action button", async () => {
  const { session, commands, adapter } = rig();
  await adapter.sendInput(envelope(session, { kind: "button", value: "home" }));
  await adapter.sendInput(envelope(session, { kind: "crown", delta: 0.25 }, 1));
  await adapter.sendInput(envelope(session, { kind: "crown", delta: -0.25 }, 2));
  await expect(
    adapter.sendInput(envelope(session, { kind: "button", value: "action" }, 3)),
  ).rejects.toMatchObject({ code: "ANDROID_INTERACTION_INVALID" });
  const rotary = ["-s", "emulator-5554", "shell", "input", "rotaryencoder", "scroll", "--axis"];
  expect(commands).toEqual([
    ["-s", "emulator-5554", "shell", "input", "keyevent", "KEYCODE_HOME"],
    [...rotary, "SCROLL,-1"],
    [...rotary, "SCROLL,1"],
  ]);
});
