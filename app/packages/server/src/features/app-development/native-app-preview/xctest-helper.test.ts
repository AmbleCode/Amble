import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { createNativeInteractionSession } from "./interaction.js";
import { createXCTestInputBridgeFactory } from "./xctest-helper.js";

const simulatorId = "123e4567-e89b-12d3-a456-426614174000";
function target(signal = new AbortController().signal) {
  return {
    simulatorId,
    projectRoot: "/project",
    bundleId: "com.example.app",
    viewport: { width: 320, height: 640 },
    verifyTarget: async () => true,
    signal,
    authorize: () => true,
  };
}
function session() {
  return createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session",
    grantId: "grant",
    grant: "control",
    leaseSignal: new AbortController().signal,
    authorization: { authorize: () => true },
  });
}
async function fixture(
  options: {
    readyAfter?: number;
    failPlutil?: boolean;
    failCleanup?: boolean;
    failCleanupOnce?: boolean;
    failReady?: boolean;
    distinctBridges?: boolean;
  } = {},
) {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-xctest-helper-"));
  const ipcRoot = path.join(root, "ipc");
  const buildRoot = path.join(root, "build");
  await import("node:fs/promises").then(({ mkdir }) => mkdir(ipcRoot));
  await import("node:fs/promises").then(({ mkdir }) => mkdir(buildRoot));
  const testRunPath = path.join(buildRoot, "runner.xctestrun");
  await writeFile(testRunPath, "{}", { mode: 0o600 });
  let reads = 0;
  const run = vi.fn(async () => ({
    exitCode: options.failPlutil ? 1 : 0,
    stdout: JSON.stringify({ AmblePreviewTests: { EnvironmentVariables: {} } }),
    stderr: "",
  }));
  const spawned: Array<
    EventEmitter & { stdout: PassThrough; stderr: PassThrough; stop: ReturnType<typeof vi.fn> }
  > = [];
  const spawn = vi.fn(() => {
    let stopFailed = false;
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      stdin: new PassThrough(),
      stop: vi.fn(async () => {
        if (options.failCleanup || (options.failCleanupOnce && !stopFailed)) {
          stopFailed = true;
          throw new Error("cleanup failed");
        }
      }),
      exitCode: null,
      signalCode: null,
    });
    spawned.push(child);
    return child;
  });
  const bridge = { sendInput: vi.fn(async () => undefined), stop: vi.fn(async () => undefined) };
  const bridges: Array<typeof bridge> = options.distinctBridges ? [] : [bridge];
  const factory = createXCTestInputBridgeFactory({
    environment: {},
    ipcRoot,
    platform: "darwin",
    prepare: async () => ({ root: buildRoot, testRunPath }),
    run,
    spawn,
    createFilesystem: async ({ token }) => ({
      read: async () => {
        reads += 1;
        if (options.failReady) throw new Error("ready failed");
        if (reads <= (options.readyAfter ?? 0))
          throw Object.assign(new Error("missing"), { code: "ENOENT" });
        return JSON.stringify({
          token,
          ready: reads > (options.readyAfter ?? 0),
          width: 320,
          height: 640,
        });
      },
      writeAtomic: async () => {},
      remove: async () => {},
      readFrame: async () => new Uint8Array(),
    }),
    createBridge: async () => {
      if (!options.distinctBridges) return bridge;
      const next = {
        sendInput: vi.fn(async () => undefined),
        stop: vi.fn(async () => undefined),
      };
      bridges.push(next);
      return next;
    },
  });
  return { root, factory, run, spawn, spawned, bridge, bridges, getReads: () => reads };
}

test("denies unsupported host and invalid target before prepare", async () => {
  const f = await fixture();
  const unsupported = createXCTestInputBridgeFactory({
    environment: {},
    ipcRoot: f.root,
    platform: "linux",
    prepare: async () => {
      throw new Error("should not run");
    },
  });
  await expect(unsupported.start({ ...target(), session: session() })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  await expect(
    f.factory.start({ ...target({ aborted: true } as unknown as AbortSignal), session: session() }),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
  await rm(f.root, { recursive: true, force: true });
});

test("prepares one persistent helper, binds start to exact target, and releases bridge separately", async () => {
  const f = await fixture();
  const prepared = await f.factory.prepare!(target());
  expect(f.spawn).toHaveBeenCalledTimes(1);
  const started = await f.factory.start({ ...target(), session: session() });
  await started.stop();
  await prepared.stop();
  expect(f.spawned[0]!.stop).toHaveBeenCalledTimes(1);
  await rm(f.root, { recursive: true, force: true });
});

test("takes no helper frame while an input action occupies the helper", async () => {
  const f = await fixture();
  const gate = Promise.withResolvers<undefined>();
  f.bridge.sendInput.mockImplementation(() => gate.promise);
  const prepared = await f.factory.prepare!(target());
  const started = await f.factory.start({ ...target(), session: session() });
  const typing = started.sendInput({});
  const reads = f.getReads();
  await expect(prepared.frames!(new AbortController().signal)).resolves.toBeUndefined();
  expect(f.getReads()).toBe(reads);
  gate.resolve(undefined);
  await typing;
  await started.stop();
  await prepared.stop();
  await rm(f.root, { recursive: true, force: true });
});

test("replaces a previous viewer's bridge without stopping the helper", async () => {
  const f = await fixture({ distinctBridges: true });
  const prepared = await f.factory.prepare!(target());
  expect(f.factory.isPrepared?.(target())).toBe(true);
  const first = await f.factory.start({ ...target(), session: session() });
  const second = await f.factory.start({ ...target(), session: session() });
  expect(f.bridges[0]!.stop).toHaveBeenCalledOnce();
  expect(f.spawned[0]!.stop).not.toHaveBeenCalled();
  // The previous viewer's late disposal must not clear the replacement.
  await first.stop();
  expect(f.bridges[0]!.stop).toHaveBeenCalledTimes(2);
  await second.sendInput({});
  expect(f.bridges[1]!.sendInput).toHaveBeenCalledOnce();
  await second.stop();
  await prepared.stop();
  expect(f.factory.isPrepared?.(target())).toBe(false);
  await rm(f.root, { recursive: true, force: true });
});

test("helper exit revokes its runtime lease immediately", async () => {
  const f = await fixture();
  const prepared = await f.factory.prepare!(target());
  expect(prepared.signal?.aborted).toBe(false);
  f.spawned[0]!.emit("exit", 1);
  expect(prepared.signal?.aborted).toBe(true);
  await prepared.stop();
  await expect(f.factory.start({ ...target(), session: session() })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  await rm(f.root, { recursive: true, force: true });
});

test("waits for the public XCTest readiness record before publishing", async () => {
  const f = await fixture({ readyAfter: 2 });
  const pending = f.factory.prepare!(target());
  await vi.waitFor(() => expect(f.getReads()).toBeGreaterThan(0));
  const prepared = await pending;
  expect(f.getReads()).toBeGreaterThan(2);
  await prepared.stop();
  await rm(f.root, { recursive: true, force: true });
});

test("cleans the private preparation directory when plutil rejects the build", async () => {
  const f = await fixture({ failPlutil: true });
  await expect(f.factory.prepare!(target())).rejects.toThrow("IOS_XCTEST_HELPER_BUILD_INVALID");
  expect(f.spawn).not.toHaveBeenCalled();
  const entries = await import("node:fs/promises").then(({ readdir }) =>
    readdir(path.join(f.root, "ipc")),
  );
  expect(entries).toEqual([]);
  await rm(f.root, { recursive: true, force: true });
});

test("surfaces failed preparation cleanup instead of discarding the retryable owner", async () => {
  const f = await fixture({ failCleanup: true, failReady: true });
  await expect(f.factory.prepare!(target())).rejects.toThrow("cleanup failed");
  expect(f.spawned[0]!.stop).toHaveBeenCalledOnce();
  await rm(f.root, { recursive: true, force: true });
});

test("exposes a disposer to retry cleanup after failed preparation", async () => {
  const f = await fixture({ failCleanupOnce: true, failReady: true });
  await expect(f.factory.prepare!(target())).rejects.toThrow("cleanup failed");
  await f.factory.dispose?.({
    simulatorId,
    projectRoot: "/project",
    bundleId: "com.example.app",
  });
  expect(f.spawned[0]!.stop).toHaveBeenCalledTimes(2);
  await rm(f.root, { recursive: true, force: true });
});

test("disposer only releases the exact target identity", async () => {
  const f = await fixture();
  const first = await f.factory.prepare!(target());
  const secondId = "223e4567-e89b-12d3-a456-426614174000";
  const second = await f.factory.prepare!({ ...target(), simulatorId: secondId });
  await f.factory.dispose?.({ simulatorId, projectRoot: "/project", bundleId: "com.example.app" });
  expect(f.spawned[0]!.stop).toHaveBeenCalledOnce();
  expect(f.spawned[1]!.stop).not.toHaveBeenCalled();
  await second.stop();
  await first.stop();
  await rm(f.root, { recursive: true, force: true });
});

test("counts a preparation reservation while another target is still preparing", async () => {
  const f = await fixture();
  const controller = new AbortController();
  const first = f.factory.prepare!(target(controller.signal));
  await expect(f.factory.prepare!(target())).rejects.toThrow("NATIVE_PREVIEW_BUSY");
  controller.abort();
  await expect(first).rejects.toThrow();
  await rm(f.root, { recursive: true, force: true });
});

test("revocation stops the owned XCTest process", async () => {
  const f = await fixture();
  const controller = new AbortController();
  const prepared = await f.factory.prepare!(target(controller.signal));
  controller.abort();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(f.spawned[0]!.stop).toHaveBeenCalledTimes(1);
  await prepared.stop();
  await rm(f.root, { recursive: true, force: true });
});
