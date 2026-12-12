import { expect, test, vi } from "vitest";
import { createNativeInteractionSession } from "./interaction.js";
import {
  createIosCaptureAdapter,
  type IosCaptureOperations,
  type IosCaptureTarget,
} from "./ios-capture.js";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";

const uuid = "12345678-1234-4123-8123-123456789abc";
function png(width = 2, height = 3): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  new DataView(bytes.buffer).setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}
function fixture(
  overrides: {
    operations?: Partial<IosCaptureOperations>;
    platform?: NodeJS.Platform;
    verify?: () => Promise<boolean>;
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
    grant: "view",
    leaseSignal: lease.signal,
    authorization: { authorize: () => true },
  });
  const calls: string[][] = [];
  const operations: IosCaptureOperations = {
    screenshot: async (simulatorId) => {
      calls.push(["xcrun", "simctl", "io", simulatorId, "screenshot", "--type=png", "-"]);
      return { exitCode: 0, bytes: png() };
    },
    ...overrides.operations,
  };
  const target: IosCaptureTarget = {
    simulatorId: uuid,
    verifyOwnedTarget: overrides.verify ?? (async () => true),
  };
  return {
    session,
    calls,
    operations,
    adapter: createIosCaptureAdapter({
      target,
      operations,
      session,
      platform: overrides.platform ?? "darwin",
    }),
  };
}

test("captures a bounded PNG through the exact simulator UUID", async () => {
  const f = fixture();
  const frame = await f.adapter.captureFrame({
    sessionId: "s",
    grantId: "g",
    generation: f.session.generation,
    sequence: 0,
    width: 2,
    height: 3,
  });
  expect(frame.codec).toBe("png");
  expect(f.calls[0]).toEqual(["xcrun", "simctl", "io", uuid, "screenshot", "--type=png", "-"]);
});

test("fails closed off Mac and denies an unowned target", async () => {
  expect(() => fixture({ platform: "win32" })).toThrow("IOS_CAPTURE_INVALID");
  const denied = fixture({ verify: async () => false });
  await expect(
    denied.adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: 1,
      sequence: 0,
      width: 2,
      height: 3,
    }),
  ).rejects.toThrow("IOS_CAPTURE_TARGET_DENIED");
});

test("rejects bad dimensions and preserves one in-flight capture", async () => {
  const gate = Promise.withResolvers<void>();
  const f = fixture({
    operations: {
      screenshot: vi.fn(async () => {
        await gate.promise;
        return { exitCode: 0, bytes: png() };
      }),
    },
  });
  const first = f.adapter.captureFrame({
    sessionId: "s",
    grantId: "g",
    generation: 1,
    sequence: 0,
    width: 2,
    height: 3,
  });
  await expect(
    f.adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: 1,
      sequence: 1,
      width: 2,
      height: 3,
    }),
  ).rejects.toThrow("IOS_CAPTURE_BUSY");
  gate.resolve();
  await first;
  await expect(
    f.adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: 1,
      sequence: 2,
      width: 0,
      height: 3,
    }),
  ).rejects.toThrow("IOS_CAPTURE_INVALID");
});

test("denies revocation while a capture is in flight and rejects malformed dimensions", async () => {
  const gate = Promise.withResolvers<void>();
  const f = fixture({
    operations: {
      screenshot: async () => {
        await gate.promise;
        return { exitCode: 0, bytes: png() };
      },
    },
  });
  const pending = f.adapter.captureFrame({
    sessionId: "s",
    grantId: "g",
    generation: 1,
    sequence: 0,
    width: 2,
    height: 3,
  });
  f.session.stop("revoked");
  gate.resolve();
  await expect(pending).rejects.toThrow();
  const turned = fixture({
    operations: { screenshot: async () => ({ exitCode: 0, bytes: png(4, 4) }) },
  });
  await expect(
    turned.adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: 1,
      sequence: 0,
      width: 2,
      height: 3,
    }),
  ).resolves.toMatchObject({ width: 4, height: 4 });
  const malformed = fixture({
    operations: { screenshot: async () => ({ exitCode: 0, bytes: new Uint8Array(40) }) },
  });
  await expect(
    malformed.adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: 1,
      sequence: 0,
      width: 2,
      height: 3,
    }),
  ).rejects.toThrow("IOS_CAPTURE_FRAME_INVALID");
});

test("reauthorizes after target verification", async () => {
  let calls = 0;
  const lease = new AbortController();
  const session = createNativeInteractionSession({
    projectId: "p",
    workspaceId: "w",
    targetId: "t",
    deviceId: "d",
    sessionId: "s",
    grantId: "g",
    grant: "view",
    leaseSignal: lease.signal,
    authorization: { authorize: () => ++calls < 2 },
  });
  const adapter = createIosCaptureAdapter({
    target: { simulatorId: uuid, verifyOwnedTarget: async () => true },
    operations: { screenshot: async () => ({ exitCode: 0, bytes: png() }) },
    session,
    platform: "darwin",
  });
  await expect(
    adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: 1,
      sequence: 0,
      width: 2,
      height: 3,
    }),
  ).rejects.toThrow();
  expect(calls).toBeGreaterThanOrEqual(2);
});

test("sanitizes dependency errors, bounds oversized PNGs, snapshots operations, and rejects replay", async () => {
  const oversized = fixture({
    operations: {
      screenshot: async () => ({
        exitCode: 0,
        bytes: new Uint8Array(NATIVE_PREVIEW_MAX_FRAME_BYTES + 1),
      }),
    },
  });
  await expect(
    oversized.adapter.captureFrame({
      sessionId: "s",
      grantId: "g",
      generation: 1,
      sequence: 0,
      width: 2,
      height: 3,
    }),
  ).rejects.toThrow("IOS_CAPTURE_FRAME_TOO_LARGE");
  const failing = fixture({
    operations: {
      screenshot: async () => {
        throw new Error("SECRET");
      },
    },
  });
  const error = await failing.adapter
    .captureFrame({ sessionId: "s", grantId: "g", generation: 1, sequence: 0, width: 2, height: 3 })
    .catch((value: unknown) => value);
  expect(error).toMatchObject({ code: "IOS_CAPTURE_FAILED" });
  expect(String(error)).not.toContain("SECRET");
  const mutated = fixture();
  mutated.operations.screenshot = async () => {
    throw new Error("MUTATED");
  };
  const frame = await mutated.adapter.captureFrame({
    sessionId: "s",
    grantId: "g",
    generation: 1,
    sequence: 0,
    width: 2,
    height: 3,
  });
  expect(frame.codec).toBe("png");
  const replay = fixture();
  const request = { sessionId: "s", grantId: "g", generation: 1, sequence: 0, width: 2, height: 3 };
  await replay.adapter.captureFrame(request);
  await expect(replay.adapter.captureFrame(request)).rejects.toThrow();
});

// ADR-0358: the first ownership check runs alongside the screenshot; the second starts after it.
const request = { sessionId: "s", grantId: "g", generation: 1, sequence: 0, width: 2, height: 3 };

test("runs the first ownership check alongside the screenshot", async () => {
  const check = Promise.withResolvers<boolean>();
  const events: string[] = [];
  let checks = 0;
  const f = fixture({
    verify: () => (++checks === 1 ? check.promise : Promise.resolve(true)),
    operations: {
      screenshot: async () => {
        events.push("screenshot started");
        return { exitCode: 0, bytes: png() };
      },
    },
  });
  const pending = f.adapter.captureFrame(request);
  await vi.waitFor(() => expect(events).toEqual(["screenshot started"]));
  check.resolve(true);
  await expect(pending).resolves.toMatchObject({ codec: "png" });
});

test("delivers no frame when the first check fails while the screenshot is in flight", async () => {
  const check = Promise.withResolvers<boolean>();
  const shot = Promise.withResolvers<void>();
  let screenshotSignal: AbortSignal | undefined;
  const f = fixture({
    verify: () => check.promise,
    operations: {
      screenshot: async (_id, options) => {
        screenshotSignal = options.signal;
        await shot.promise;
        // A screenshot that ignores cancellation still returns a valid frame.
        return { exitCode: 0, bytes: png() };
      },
    },
  });
  const pending = f.adapter.captureFrame(request);
  await vi.waitFor(() => expect(screenshotSignal).toBeDefined());
  check.resolve(false);
  await vi.waitFor(() => expect(screenshotSignal?.aborted).toBe(true));
  shot.resolve();
  await expect(pending).rejects.toMatchObject({ code: "IOS_CAPTURE_TARGET_DENIED" });
  // A failed first check refuses the frame even when the later check passes.
  let answers = 0;
  const recovered = fixture({ verify: async () => ++answers > 1 });
  await expect(recovered.adapter.captureFrame(request)).rejects.toMatchObject({
    code: "IOS_CAPTURE_TARGET_DENIED",
  });
  // A failed check outranks the screenshot's own failure.
  const both = fixture({
    verify: async () => {
      throw new Error("gone");
    },
    operations: {
      screenshot: async () => {
        throw new Error("also failed");
      },
    },
  });
  await expect(both.adapter.captureFrame(request)).rejects.toMatchObject({
    code: "IOS_CAPTURE_TARGET_DENIED",
  });
});

test("covers each frame with a check that starts after its screenshot finished", async () => {
  const events: string[] = [];
  let checks = 0;
  const f = fixture({
    verify: async () => {
      checks += 1;
      events.push(`check ${checks}`);
      // The simulator stops being Amble's after the screenshot was taken.
      return checks === 1;
    },
    operations: {
      screenshot: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        events.push("screenshot finished");
        return { exitCode: 0, bytes: png() };
      },
    },
  });
  await expect(f.adapter.captureFrame(request)).rejects.toMatchObject({
    code: "IOS_CAPTURE_TARGET_DENIED",
  });
  expect(events).toEqual(["check 1", "screenshot finished", "check 2"]);
});

test("delivers no frame when the session is revoked while check and screenshot are in flight", async () => {
  const check = Promise.withResolvers<boolean>();
  const shot = Promise.withResolvers<void>();
  let started = false;
  const f = fixture({
    verify: () => check.promise,
    operations: {
      screenshot: async () => {
        started = true;
        await shot.promise;
        return { exitCode: 0, bytes: png() };
      },
    },
  });
  const pending = f.adapter.captureFrame(request);
  await vi.waitFor(() => expect(started).toBe(true));
  f.session.stop("revoked");
  check.resolve(true);
  shot.resolve();
  await expect(pending).rejects.toThrow();
});
