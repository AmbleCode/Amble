import { expect, test, vi } from "vitest";
import { createNativePreviewChannelAdapter, NativePreviewChannelDenied } from "./channel.js";
import { createAndroidInteractionAdapter } from "./android-interaction.js";
import { createNativePreviewFramePump } from "./frame-pump.js";

const target = { workspaceId: "workspace-1", scriptName: "app" };

test("native video pump revocation aborts pending delivery without capturing another frame", async () => {
  vi.useFakeTimers();
  try {
    const f = fixture();
    const lease = await f.adapter.open({
      principalId: "device-1",
      target,
      targetId: "sim-1",
      grant: "view",
      transport: "local",
      version: 4,
      signal: new AbortController().signal,
    });
    const deliver = vi.fn(
      (_frame: unknown, signal: AbortSignal) =>
        new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => resolve(), { once: true });
        }),
    );
    const pump = createNativePreviewFramePump({ adapter: f.adapter, lease, deliver });
    await vi.advanceTimersByTimeAsync(1);
    expect(deliver).toHaveBeenCalledTimes(1);
    f.authorize.mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(100);
    await pump.done;
    expect(lease.signal.aborted).toBe(true);
    expect(f.capture).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

test("local video frame capture rejects foreign leases and authorization lost during capture", async () => {
  const f = fixture();
  const lease = await f.adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    version: 4,
    signal: new AbortController().signal,
  });
  await expect(
    f.adapter.captureFrame({ lease: { ...lease }, sequence: 0, width: 10, height: 10 }),
  ).rejects.toThrow("NATIVE_SESSION_STALE");
  f.capture.mockImplementationOnce(async ({ session, request }) => {
    const frame = session.authorizeFrame({ ...request, codec: "png", bytes: new Uint8Array([1]) });
    f.authorize.mockReturnValue(false);
    return frame;
  });
  await expect(
    f.adapter.captureFrame({ lease, sequence: 0, width: 10, height: 10 }),
  ).rejects.toThrow();
});

test("native video pump awaits delivery, suppresses identical frames and closes its lease", async () => {
  vi.useFakeTimers();
  try {
    const f = fixture();
    const lease = await f.adapter.open({
      principalId: "device-1",
      target,
      targetId: "sim-1",
      grant: "view",
      transport: "local",
      version: 4,
      signal: new AbortController().signal,
    });
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const deliver = vi.fn(() => blocked);
    const pump = createNativePreviewFramePump({ adapter: f.adapter, lease, deliver });
    await vi.advanceTimersByTimeAsync(500);
    expect(f.capture).toHaveBeenCalledTimes(1);
    expect(deliver).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(300);
    expect(f.capture.mock.calls.length).toBeGreaterThan(1);
    expect(deliver).toHaveBeenCalledTimes(1);
    pump.stop();
    await pump.done;
    expect(lease.signal.aborted).toBe(true);
    expect(f.recordActivity).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

function fixture(
  grant: "view" | "control" = "view",
  frame: () => Uint8Array = () => new Uint8Array([1, 2, 3]),
) {
  const lease = new AbortController();
  const authorize = vi.fn(() => true);
  const recordActivity = vi.fn(() => true);
  const capture = vi.fn(
    async ({
      session,
      request,
    }: Parameters<import("./channel.js").NativePreviewResolvedTarget["capture"]>[0]) =>
      session.authorizeFrame({
        sessionId: request.sessionId,
        grantId: request.grantId,
        generation: request.generation,
        sequence: request.sequence,
        width: request.width,
        height: request.height,
        codec: "png",
        bytes: frame(),
      }),
  );
  const input = vi.fn(
    async ({
      session,
      envelope,
    }: Parameters<NonNullable<import("./channel.js").NativePreviewResolvedTarget["input"]>>[0]) => {
      session.sendInput({
        sessionId: envelope.sessionId,
        grantId: envelope.grantId,
        generation: envelope.generation,
        sequence: envelope.sequence,
        input: envelope.input,
      });
    },
  );
  const resolved: import("./channel.js").NativePreviewResolvedTarget = {
    projectId: "project-1",
    workspaceId: "workspace-1",
    targetId: "sim-1",
    deviceId: "device-1",
    grantId: "grant-1",
    grant,
    viewport: { width: 768, height: 432 },
    leaseSignal: lease.signal,
    authorize,
    recordActivity,
    idleDeadline: () => Date.now() + 300_000,
    capture,
    input,
  };
  const resolveAuthorizedTarget = vi.fn(async () => resolved);
  const adapter = createNativePreviewChannelAdapter({ resolveAuthorizedTarget });
  return {
    adapter,
    lease,
    authorize,
    recordActivity,
    capture,
    input,
    resolved,
    resolveAuthorizedTarget,
  };
}

test("opens a target-scoped lease and returns one bounded frame metadata plus PNG bytes", async () => {
  const { adapter, capture } = fixture();
  const lease = await adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    signal: new AbortController().signal,
  });
  const result = await adapter.message({
    lease,
    raw: JSON.stringify({
      type: "amble.native.frame",
      sessionId: lease.sessionId,
      grantId: lease.grantId,
      generation: 1,
      sequence: 0,
      width: 100,
      height: 100,
    }),
  });
  expect(result).toHaveLength(2);
  expect(JSON.parse(String(result?.[0]))).toMatchObject({
    type: "amble.native.frame",
    codec: "png",
  });
  const record = result?.[1] as Uint8Array;
  expect(record.slice(0, 4)).toEqual(new Uint8Array([0x4c, 0x59, 0x52, 0x46]));
  expect(record.slice(-3)).toEqual(new Uint8Array([1, 2, 3]));
  expect(capture).toHaveBeenCalledOnce();
  lease.close();
});

test("a view-only native viewer can explicitly keep its own running app alive once per sequence", async () => {
  const f = fixture("view");
  f.recordActivity.mockReturnValue(true);
  const lease = await f.adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    version: 4,
    signal: new AbortController().signal,
  });
  const request = JSON.stringify({
    type: "amble.native.keep-running",
    sessionId: lease.sessionId,
    grantId: lease.grantId,
    generation: 1,
    sequence: 0,
  });
  const ack = await f.adapter.message({ lease, raw: request });
  expect(JSON.parse(String(ack?.[0]))).toMatchObject({
    type: "amble.native.keep-running.ack",
    sequence: 0,
  });
  await expect(f.adapter.message({ lease, raw: request })).rejects.toThrow("NATIVE_SESSION_STALE");
  expect(f.recordActivity).toHaveBeenCalledOnce();
  f.authorize.mockReturnValue(false);
  await expect(
    f.adapter.message({
      lease,
      raw: JSON.stringify({
        type: "amble.native.keep-running",
        sessionId: lease.sessionId,
        grantId: lease.grantId,
        generation: 1,
        sequence: 1,
      }),
    }),
  ).rejects.toThrow();
  expect(f.recordActivity).toHaveBeenCalledOnce();
  lease.close();
});

test("legacy native leases reject Keep running without changing their input flow", async () => {
  const f = fixture("view");
  const lease = await f.adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    version: 3,
    signal: new AbortController().signal,
  });
  await expect(
    f.adapter.message({
      lease,
      raw: JSON.stringify({
        type: "amble.native.keep-running",
        sessionId: lease.sessionId,
        grantId: lease.grantId,
        generation: 1,
        sequence: 0,
      }),
    }),
  ).rejects.toThrow("NATIVE_INPUT_DENIED");
  expect(f.recordActivity).not.toHaveBeenCalled();
  lease.close();
});

function frameRequest(lease: { sessionId: string; grantId: string }, sequence: number): string {
  return JSON.stringify({
    type: "amble.native.frame",
    sessionId: lease.sessionId,
    grantId: lease.grantId,
    generation: 1,
    sequence,
    width: 100,
    height: 100,
  });
}

test("a v3 lease uses larger records and answers an unchanged frame without chunks", async () => {
  const frames = [
    new Uint8Array(100_000).fill(7),
    new Uint8Array(100_000).fill(7),
    new Uint8Array(100_000).fill(8),
  ];
  let captureIndex = 0;
  const { adapter } = fixture("view", () => frames[Math.min(captureIndex++, frames.length - 1)]);
  const lease = await adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    version: 3,
    signal: new AbortController().signal,
  });
  expect(lease.frameChunkRecordBytes).toBe(512 * 1024);

  const first = await adapter.message({ lease, raw: frameRequest(lease, 0) });
  expect(first).toHaveLength(2);
  expect(JSON.parse(String(first?.[0]))).toMatchObject({ chunkCount: 1, byteLength: 100_000 });

  const second = await adapter.message({ lease, raw: frameRequest(lease, 1) });
  expect(second).toHaveLength(1);
  expect(JSON.parse(String(second?.[0]))).toMatchObject({
    type: "amble.native.frame.same",
    sequence: 1,
  });

  const third = await adapter.message({ lease, raw: frameRequest(lease, 2) });
  expect(third).toHaveLength(2);
  expect(JSON.parse(String(third?.[0]))).toMatchObject({ chunkCount: 1 });
  lease.close();
});

test("a v2 lease keeps 60 KiB records and resends an unchanged frame", async () => {
  const { adapter } = fixture("view", () => new Uint8Array(100_000).fill(7));
  const lease = await adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    version: 2,
    signal: new AbortController().signal,
  });
  expect(lease.frameChunkRecordBytes).toBe(60 * 1024);

  const first = await adapter.message({ lease, raw: frameRequest(lease, 0) });
  expect(first).toHaveLength(3);
  expect(JSON.parse(String(first?.[0]))).toMatchObject({ chunkCount: 2 });
  const second = await adapter.message({ lease, raw: frameRequest(lease, 1) });
  expect(second).toHaveLength(3);
  expect(JSON.parse(String(second?.[0]))).toMatchObject({
    type: "amble.native.frame",
    chunkCount: 2,
  });
  lease.close();
});

test("denies missing or invalid host viewport metadata before creating a lease", async () => {
  for (const viewport of [undefined, { width: 0, height: 432 }]) {
    const leaseSignal = new AbortController();
    const adapter = createNativePreviewChannelAdapter({
      resolveAuthorizedTarget: async () => ({
        projectId: "project-1",
        workspaceId: "workspace-1",
        targetId: "sim-1",
        deviceId: "device-1",
        grantId: "grant-1",
        grant: "view" as const,
        ...(viewport ? { viewport } : {}),
        leaseSignal: leaseSignal.signal,
        authorize: () => true,
        capture: async () => {
          throw new Error("unused");
        },
      }),
    });
    await expect(
      adapter.open({
        principalId: "device-1",
        target,
        targetId: "sim-1",
        grant: "view",
        transport: "local",
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow("NATIVE_FRAME_INVALID");
  }
});

test("control input is delegated once and view input is denied by the interaction guard", async () => {
  const control = fixture("control");
  const lease = await control.adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "control",
    transport: "local",
    signal: new AbortController().signal,
  });
  await control.adapter.message({
    lease,
    raw: JSON.stringify({
      type: "amble.native.input",
      sessionId: lease.sessionId,
      grantId: lease.grantId,
      generation: 1,
      sequence: 0,
      input: { kind: "text", text: "hello" },
    }),
  });
  expect(control.input).toHaveBeenCalledOnce();
  expect(control.recordActivity).toHaveBeenCalledOnce();
  lease.close();

  const view = fixture("view");
  const viewLease = await view.adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    signal: new AbortController().signal,
  });
  await expect(
    view.adapter.message({
      lease: viewLease,
      raw: JSON.stringify({
        type: "amble.native.input",
        sessionId: viewLease.sessionId,
        grantId: viewLease.grantId,
        generation: 1,
        sequence: 0,
        input: { kind: "text", text: "hello" },
      }),
    }),
  ).rejects.toBeInstanceOf(NativePreviewChannelDenied);
  expect(view.input).not.toHaveBeenCalled();
  expect(view.recordActivity).not.toHaveBeenCalled();
  viewLease.close();
});

test("failed scoped input never advances native app idle time", async () => {
  const control = fixture("control");
  control.input.mockRejectedValueOnce(new Error("injection failed"));
  const lease = await control.adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "control",
    transport: "local",
    signal: new AbortController().signal,
  });
  await expect(
    control.adapter.message({
      lease,
      raw: JSON.stringify({
        type: "amble.native.input",
        sessionId: lease.sessionId,
        grantId: lease.grantId,
        generation: 1,
        sequence: 0,
        input: { kind: "text", text: "hello" },
      }),
    }),
  ).rejects.toBeInstanceOf(NativePreviewChannelDenied);
  expect(control.recordActivity).not.toHaveBeenCalled();
  lease.close();
});

test("authorization happens before malformed request parsing and revocation aborts capture", async () => {
  const { adapter, lease, authorize, capture } = fixture();
  const nativeLease = await adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    signal: new AbortController().signal,
  });
  authorize.mockReturnValue(false);
  await expect(adapter.message({ lease: nativeLease, raw: "not-json" })).rejects.toBeInstanceOf(
    NativePreviewChannelDenied,
  );
  expect(capture).not.toHaveBeenCalled();
  lease.abort();
  await expect(adapter.message({ lease: nativeLease, raw: "{}" })).rejects.toBeInstanceOf(
    NativePreviewChannelDenied,
  );
});

test("the channel composes with the Android strict envelope and rejects replay and foreign sessions", async () => {
  const execute = vi.fn(async (_file: string, _args: readonly string[]) => ({
    exitCode: 0,
    stdout: "",
    stderr: "",
  }));
  const leaseSignal = new AbortController();
  const runtime = {
    projectId: "p",
    workspaceId: target.workspaceId,
    targetId: "sim-1",
    deviceId: "device-1",
    grantId: "g",
    grant: "control" as const,
    viewport: { width: 768, height: 432 },
    leaseSignal: leaseSignal.signal,
    authorize: () => true,
    capture: async () => {
      throw new Error("capture not used");
    },
    input: async ({
      session,
      envelope,
    }: Parameters<NonNullable<import("./channel.js").NativePreviewResolvedTarget["input"]>>[0]) => {
      const android = createAndroidInteractionAdapter({
        session,
        target: { serial: "emulator-5580", verifyOwnedTarget: async () => true },
        operations: {
          run: execute,
          runBinary: async () => ({ exitCode: 0, bytes: new Uint8Array() }),
        },
      });
      await android.sendInput(envelope);
    },
    close: vi.fn(),
  };
  const adapter = createNativePreviewChannelAdapter({
    resolveAuthorizedTarget: async () => runtime,
  });
  const lease = await adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "control",
    transport: "local",
    signal: new AbortController().signal,
  });
  const raw = JSON.stringify({
    type: "amble.native.input",
    sessionId: lease.sessionId,
    grantId: lease.grantId,
    generation: 1,
    sequence: 0,
    input: { kind: "text", text: "hello" },
  });
  await adapter.message({ lease, raw });
  expect(execute).toHaveBeenCalledOnce();
  await expect(adapter.message({ lease, raw })).rejects.toThrow();
  await expect(
    adapter.message({ lease, raw: raw.replace(lease.sessionId, "other-session") }),
  ).rejects.toThrow("NATIVE_SESSION_STALE");
  expect(execute).toHaveBeenCalledOnce();
  lease.close();
  lease.close();
  expect(runtime.close).toHaveBeenCalledOnce();
});

test("canceling an unresolved open closes the returned target once and creates no lease", async () => {
  const gate = Promise.withResolvers<void>();
  const stopped = vi.fn();
  const host = new AbortController();
  const runtime = {
    projectId: "p",
    workspaceId: target.workspaceId,
    targetId: "sim-1",
    deviceId: "d",
    grantId: "g",
    grant: "view" as const,
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    capture: async () => {
      throw new Error();
    },
    close: stopped,
  };
  const adapter = createNativePreviewChannelAdapter({
    resolveAuthorizedTarget: async () => {
      await gate.promise;
      return runtime;
    },
  });
  const pending = adapter.open({
    principalId: "d",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    signal: host.signal,
  });
  host.abort();
  gate.resolve();
  await expect(pending).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(stopped).toHaveBeenCalledOnce();
});

test("current native Local leases dominate Relay; RTC stays unknown and closure removes ownership", async () => {
  const f = fixture();
  const routeTarget = { workspaceId: target.workspaceId, targetId: "sim-1" };
  const open = (transport: "local" | "relay" | "rtc") =>
    f.adapter.open({
      principalId: "device-1",
      target,
      targetId: "sim-1",
      grant: "view",
      transport,
      signal: new AbortController().signal,
    });
  const rtc = await open("rtc");
  expect(f.adapter.inactivityRoute?.(routeTarget)).toBe("unknown");
  const relay = await open("relay");
  expect(f.adapter.inactivityRoute?.(routeTarget)).toBe("relay");
  const local = await open("local");
  expect(f.adapter.inactivityRoute?.(routeTarget)).toBe("local");
  expect(f.adapter.inactivityRoute?.({ ...routeTarget, workspaceId: "other" })).toBe("unknown");
  local.close();
  expect(f.adapter.inactivityRoute?.(routeTarget)).toBe("relay");
  f.authorize.mockReturnValue(false);
  expect(f.adapter.inactivityRoute?.(routeTarget)).toBe("unknown");
  relay.close();
  rtc.close();
});

test("Local Keep running preserves the v4 wire contract without inventing an inactivity deadline", async () => {
  const adapter = createNativePreviewChannelAdapter({
    resolveAuthorizedTarget: async () => ({
      projectId: "project-1",
      workspaceId: "workspace-1",
      targetId: "sim-1",
      deviceId: "device-1",
      grantId: "grant-1",
      grant: "view",
      viewport: { width: 10, height: 10 },
      leaseSignal: new AbortController().signal,
      authorize: () => true,
      recordActivity: () => true,
      idleDeadline: () => undefined,
      capture: async () => {
        throw new Error("no frame requested");
      },
    }),
  });
  const lease = await adapter.open({
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view",
    transport: "local",
    version: 4,
    signal: new AbortController().signal,
  });
  const response = await adapter.message({
    lease,
    raw: JSON.stringify({
      type: "amble.native.keep-running",
      sessionId: lease.sessionId,
      grantId: lease.grantId,
      generation: lease.generation,
      sequence: 0,
    }),
  });
  expect(JSON.parse(response[0] as string)).toMatchObject({
    type: "amble.native.keep-running.ack",
    idleDeadlineAt: 0,
  });
  lease.close();
  expect(adapter.inactivityRoute?.({ workspaceId: "workspace-1", targetId: "sim-1" })).toBe(
    "unknown",
  );
});

test("native concurrent resolved opens cannot exceed the 256-lease cap", async () => {
  const f = fixture();
  const input = {
    principalId: "device-1",
    target,
    targetId: "sim-1",
    grant: "view" as const,
    transport: "local" as const,
    signal: new AbortController().signal,
  };
  const leases: Array<Awaited<ReturnType<typeof f.adapter.open>>> = [];
  const closeDenied = vi.fn();
  try {
    for (let index = 0; index < 255; index++) leases.push(await f.adapter.open(input));
    let first!: (value: typeof f.resolved) => void;
    let second!: (value: typeof f.resolved) => void;
    f.resolveAuthorizedTarget.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          first = resolve;
        }),
    );
    f.resolveAuthorizedTarget.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          second = resolve;
        }),
    );
    const accepted = f.adapter.open(input);
    const denied = f.adapter.open(input);
    const rejection = expect(denied).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    first(f.resolved);
    leases.push(await accepted);
    second({ ...f.resolved, close: closeDenied });
    await rejection;
    expect(closeDenied).toHaveBeenCalledTimes(1);
    await expect(f.adapter.open(input)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    leases[0]!.close();
    leases[0]!.close();
    leases.push(await f.adapter.open(input));
    await expect(f.adapter.open(input)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  } finally {
    for (const lease of leases) lease.close();
  }
});

test.each(["failed", "aborted", "invalid"] as const)(
  "native %s resolution disposes acquired targets and leaves capacity reusable",
  async (outcome) => {
    const f = fixture();
    const input = {
      principalId: "device-1",
      target,
      targetId: "sim-1",
      grant: "view" as const,
      transport: "local" as const,
      signal: new AbortController().signal,
    };
    const leases: Array<Awaited<ReturnType<typeof f.adapter.open>>> = [];
    const closeResolved = vi.fn();
    try {
      for (let index = 0; index < 255; index++) leases.push(await f.adapter.open(input));
      let resolve!: (value: typeof f.resolved) => void;
      let reject!: (error: Error) => void;
      f.resolveAuthorizedTarget.mockImplementationOnce(
        () =>
          new Promise((yes, no) => {
            resolve = yes;
            reject = no;
          }),
      );
      const pendingController = new AbortController();
      const pending = f.adapter.open({ ...input, signal: pendingController.signal });
      const rejection = expect(pending).rejects.toThrow();
      if (outcome === "failed") reject(new Error("resolution denied"));
      else {
        if (outcome === "aborted") pendingController.abort();
        resolve({
          ...f.resolved,
          close: closeResolved,
          ...(outcome === "invalid" ? { viewport: { width: 0, height: 432 } } : {}),
        });
      }
      await rejection;
      expect(closeResolved).toHaveBeenCalledTimes(outcome === "failed" ? 0 : 1);
      leases.push(await f.adapter.open(input));
      await expect(f.adapter.open(input)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    } finally {
      for (const lease of leases) lease.close();
    }
  },
);
