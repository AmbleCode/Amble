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

test("pastes text the keyboard cannot type, and refuses it if the paste fails", async () => {
  const pasted: string[] = [];
  const session = rig().session;
  let fail = false;
  const run = vi.fn(async () => ({ exitCode: 0, stdout: "", stderr: "" }));
  const adapter = createAndroidInteractionAdapter({
    target: { serial: "emulator-5554", verifyOwnedTarget: async () => true },
    operations: { run, runBinary: async () => ({ exitCode: 0, bytes: png() }) },
    session,
    paste: async (text) => {
      if (fail) throw new Error("no server");
      pasted.push(text);
    },
  });
  await adapter.sendInput(envelope(session, { kind: "text", text: "Jos\u00e9\r\nok" }));
  expect(pasted).toEqual(["Jos\u00e9\nok"]);
  expect(run).not.toHaveBeenCalled();
  fail = true;
  await expect(
    adapter.sendInput(envelope(session, { kind: "text", text: "\u00e9" }, 1)),
  ).rejects.toThrow("NATIVE_INPUT_REFUSED:text-unsupported");
  expect(session.signal.aborted).toBe(false);
});
