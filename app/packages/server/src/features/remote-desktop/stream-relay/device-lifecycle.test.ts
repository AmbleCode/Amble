import { expect, test } from "vitest";
import {
  DEVICE_LIFECYCLE_CODES,
  DeviceLifecycleError,
  DeviceSessionLifecycle,
} from "./device-lifecycle.js";
import type {
  DeviceLifecycleEngine,
  DeviceProjectState,
  DeviceStartContext,
  DeviceStartResult,
} from "./device-lifecycle.js";

const PROJECT = { id: "project.notes", name: "Field Notes" };
const OTHER_PROJECT = { id: "project.inventory", name: "Inventory" };

class Deferred<T> {
  readonly promise: Promise<T>;
  resolve!: (value: T) => void;
  reject!: (reason?: unknown) => void;

  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
  }
}

class ControlledEngine implements DeviceLifecycleEngine {
  readonly starts: Array<{ context: DeviceStartContext; result: Deferred<DeviceStartResult> }> = [];
  readonly stopCalls: string[] = [];
  readonly stopGates: Deferred<void>[] = [];
  closeCalls = 0;

  constructor(
    private readonly defaultResult: DeviceStartResult = {
      endpoint: "http://127.0.0.1:4173/preview",
      message: "Started.",
      readyAfterMs: 0,
    },
    private readonly immediateStarts: "none" | "all" | "after-first" = "none",
  ) {}

  async start(context: DeviceStartContext): Promise<DeviceStartResult> {
    const result = new Deferred<DeviceStartResult>();
    this.starts.push({ context, result });
    context.signal.addEventListener("abort", () => result.reject(new Error("start aborted")), {
      once: true,
    });
    if (
      this.immediateStarts === "all" ||
      (this.immediateStarts === "after-first" && this.starts.length > 1)
    )
      result.resolve(this.defaultResult);
    return result.promise;
  }

  async stop(sessionId: string): Promise<void> {
    this.stopCalls.push(sessionId);
    const gate = this.stopGates.shift();
    if (gate) await gate.promise;
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
  }

  resolveStart(index = 0): void {
    this.starts[index]?.result.resolve(this.defaultResult);
  }
}

function controllerFor(
  engine: ControlledEngine,
  active = new Set(["desktop", "phone-a", "phone-b"]),
  changes: Array<{ projectId: string; state: DeviceProjectState }> = [],
): DeviceSessionLifecycle {
  return new DeviceSessionLifecycle({
    engine,
    isDeviceActive: (deviceId) => active.has(deviceId),
    onChange: (projectId, state) => changes.push({ projectId, state }),
  });
}

function failRuntime(engine: ControlledEngine, index = 0): void {
  engine.starts[index]?.context.onFailure();
}

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 1));
  }
  throw new Error("condition did not become true");
}

async function closeController(controller: DeviceSessionLifecycle): Promise<void> {
  await controller.close().catch(() => undefined);
}

test("schedules readiness after a successful start", async () => {
  const changes: Array<{ projectId: string; state: DeviceProjectState }> = [];
  const engine = new ControlledEngine(
    { endpoint: null, message: "Started.", readyAfterMs: 5 },
    "all",
  );
  const controller = controllerFor(engine, undefined, changes);
  try {
    const session = await controller.launch(PROJECT, "phone-a");
    expect(session.state).toBe("launching");
    await waitFor(() => controller.read(session.id, "phone-a").state === "ready");
    expect(changes.at(-1)).toEqual({ projectId: PROJECT.id, state: "running" });
  } finally {
    await closeController(controller);
  }
});

test("runtime failure invalidates a ready session and fences relaunch until stop succeeds", async () => {
  const engine = new ControlledEngine(undefined, "all");
  const controller = controllerFor(engine);
  const gate = new Deferred<void>();
  try {
    const session = await controller.launch(PROJECT, "phone-a");
    await waitFor(() => controller.read(session.id, "phone-a").state === "ready");
    engine.stopGates.push(gate);
    failRuntime(engine);

    const failed = controller.read(session.id, "phone-a");
    expect(failed.state).toBe("error");
    expect(failed.endpoint).toBeNull();
    expect(failed.message).toContain(DEVICE_LIFECYCLE_CODES.runtimeCrashed);
    await waitFor(() => engine.stopCalls.length === 1);
    await expect(controller.launch(PROJECT, "phone-b")).rejects.toMatchObject({
      code: DEVICE_LIFECYCLE_CODES.runtimeCrashed,
    });

    gate.resolve();
    await new Promise<void>((resolve) => setImmediate(resolve));
    const replacement = await controller.launch(PROJECT, "phone-a");
    await waitFor(() => controller.read(replacement.id, "phone-a").state === "ready");
    expect(replacement.id).not.toBe(session.id);
    failRuntime(engine); // Obsolete callback cannot damage the replacement.
    expect(controller.read(replacement.id, "phone-a").state).toBe("ready");
    expect(engine.stopCalls.length).toBe(1);
  } finally {
    gate.resolve();
    await closeController(controller);
  }
});

test("retains a failed cleanup as error and allows a retry", async () => {
  const engine = new ControlledEngine();
  const controller = controllerFor(engine);
  try {
    const launched = controller.launch(PROJECT, "phone-a");
    await waitFor(() => engine.starts.length === 1);
    engine.resolveStart();
    const session = await launched;
    const gate = new Deferred<void>();
    engine.stopGates.push(gate);
    const failedStop = controller.stop(session.id, "phone-a");
    await waitFor(() => engine.stopCalls.length === 1);
    gate.reject(new Error("private runtime details"));
    await expect(failedStop).rejects.toMatchObject({
      code: DEVICE_LIFECYCLE_CODES.runtimeCrashed,
    });
    expect(controller.read(session.id, "phone-a").state).toBe("error");
    expect(controller.read(session.id, "phone-a").endpoint).toBeNull();

    const stopped = await controller.stop(session.id, "phone-a");
    expect(stopped.state).toBe("stopped");
    expect(engine.stopCalls.length).toBe(2);
  } finally {
    await closeController(controller);
  }
});

test("blocks a new launch while a prior session still needs cleanup", async () => {
  const engine = new ControlledEngine(undefined, "all");
  const controller = controllerFor(engine);
  try {
    const session = await controller.launch(PROJECT, "phone-a");
    const gate = new Deferred<void>();
    engine.stopGates.push(gate);
    const failedStop = controller.stop(session.id, "phone-a");
    await waitFor(() => engine.stopCalls.length === 1);
    gate.reject(new Error("runtime still owns a process"));
    await expect(failedStop).rejects.toMatchObject({
      code: DEVICE_LIFECYCLE_CODES.runtimeCrashed,
    });

    await expect(controller.launch(PROJECT, "phone-b")).rejects.toMatchObject({
      code: DEVICE_LIFECYCLE_CODES.runtimeCrashed,
    });
    expect(engine.starts.length).toBe(1);

    await controller.stop(session.id, "phone-a");
    await controller.launch(PROJECT, "phone-b");
    expect(engine.starts.length).toBe(2);
  } finally {
    await closeController(controller);
  }
});

test("deduplicates simultaneous launches for one device and project", async () => {
  const engine = new ControlledEngine();
  const controller = controllerFor(engine);
  try {
    const first = controller.launch(PROJECT, "phone-a");
    const second = controller.launch(PROJECT, "phone-a");
    await waitFor(() => engine.starts.length === 1);
    engine.resolveStart();
    const [left, right] = await Promise.all([first, second]);
    expect(left.id).toBe(right.id);
    expect(engine.starts.length).toBe(1);
    expect(controller.list()).toHaveLength(1);
  } finally {
    await closeController(controller);
  }
});

test("keeps sessions independent across devices and projects while aggregating state", async () => {
  const changes: Array<{ projectId: string; state: DeviceProjectState }> = [];
  const engine = new ControlledEngine();
  const controller = controllerFor(engine, undefined, changes);
  try {
    const first = controller.launch(PROJECT, "phone-a");
    const second = controller.launch(PROJECT, "phone-b");
    const third = controller.launch(OTHER_PROJECT, "phone-a");
    await waitFor(() => engine.starts.length === 2);
    engine.resolveStart(0);
    await waitFor(() => engine.starts.length === 3);
    engine.resolveStart(1);
    engine.resolveStart(2);
    const sessions = await Promise.all([first, second, third]);
    expect(new Set(sessions.map((session) => session.id)).size).toBe(3);

    await waitFor(() =>
      changes.some((change) => change.projectId === PROJECT.id && change.state === "running"),
    );
    const stopped = await controller.stop(sessions[0]!.id, "phone-a");
    expect(stopped.state).toBe("stopped");
    expect((await controller.read(sessions[1]!.id, "phone-b")).state).toBe("ready");
    expect((await controller.read(sessions[2]!.id, "phone-a")).projectId).toBe(OTHER_PROJECT.id);
  } finally {
    await closeController(controller);
  }
});

test("denies cross-device reads and stops and reports missing sessions", async () => {
  const engine = new ControlledEngine();
  const controller = controllerFor(engine);
  try {
    const launched = controller.launch(PROJECT, "phone-a");
    await waitFor(() => engine.starts.length === 1);
    engine.resolveStart();
    const session = await launched;

    await expect(async () => controller.read(session.id, "phone-b")).rejects.toMatchObject({
      code: DEVICE_LIFECYCLE_CODES.wrongDevice,
    });
    await expect(controller.stop(session.id, "phone-b")).rejects.toMatchObject({
      code: DEVICE_LIFECYCLE_CODES.wrongDevice,
    });
    await expect(async () => controller.read("missing-session", "phone-a")).rejects.toMatchObject({
      code: DEVICE_LIFECYCLE_CODES.missingSession,
    });
  } finally {
    await closeController(controller);
  }
});

test("cleans a launch whose device is revoked while engine start is pending", async () => {
  const active = new Set(["desktop", "phone-a"]);
  const engine = new ControlledEngine();
  const controller = controllerFor(engine, active);
  try {
    const launch = controller.launch(PROJECT, "phone-a");
    await waitFor(() => engine.starts.length === 1);
    active.delete("phone-a");
    const stopping = controller.stopDevice("phone-a");
    engine.resolveStart();

    await expect(launch).rejects.toMatchObject({ code: DEVICE_LIFECYCLE_CODES.revoked });
    await stopping;
    expect(engine.stopCalls.length).toBe(1);
    expect(controller.list()[0]?.state).toBe("stopped");
  } finally {
    await closeController(controller);
  }
});

test("bounds fully-cleaned terminal history while retaining the latest session", async () => {
  const engine = new ControlledEngine(undefined, "all");
  const controller = controllerFor(engine);
  let oldestId = "";
  let latestId = "";
  try {
    for (let index = 0; index < 130; index += 1) {
      const launched = await controller.launch(PROJECT, "phone-a");
      if (index === 0) oldestId = launched.id;
      latestId = launched.id;
      await controller.stop(launched.id, "phone-a");
    }
    await expect(async () => controller.read(oldestId, "phone-a")).rejects.toMatchObject({
      code: DEVICE_LIFECYCLE_CODES.missingSession,
    });
    expect(controller.read(latestId, "phone-a").state).toBe("stopped");
  } finally {
    await closeController(controller);
  }
});

test("close fences new work, drains a pending start, and is idempotent", async () => {
  const engine = new ControlledEngine();
  const controller = controllerFor(engine);
  const launch = controller.launch(PROJECT, "phone-a");
  await waitFor(() => engine.starts.length === 1);
  const closing = controller.close();
  await expect(controller.launch(OTHER_PROJECT, "phone-a")).rejects.toMatchObject({
    code: DEVICE_LIFECYCLE_CODES.runtimeCrashed,
  });
  engine.resolveStart();
  await expect(launch).rejects.toMatchObject({ code: DEVICE_LIFECYCLE_CODES.runtimeCrashed });
  await closing;
  expect(engine.closeCalls).toBe(1);
  await controller.close();
  expect(engine.closeCalls).toBe(1);
});

test("returns copies so callers cannot mutate stored session DTOs", async () => {
  const engine = new ControlledEngine();
  const controller = controllerFor(engine);
  try {
    const launched = controller.launch(PROJECT, "phone-a");
    await waitFor(() => engine.starts.length === 1);
    engine.resolveStart();
    const session = await launched;
    session.state = "stopped";
    session.endpoint = "http://attacker.invalid";
    const stored = await controller.read(session.id, "phone-a");
    expect(stored.state).toBe("launching");
    expect(stored.endpoint).toBe("http://127.0.0.1:4173/preview");
  } finally {
    await closeController(controller);
  }
});

test("rejects an inactive caller before any engine start", async () => {
  const active = new Set(["desktop"]);
  const engine = new ControlledEngine();
  const controller = controllerFor(engine, active);
  try {
    await expect(controller.launch(PROJECT, "phone-a")).rejects.toBeInstanceOf(
      DeviceLifecycleError,
    );
    expect(engine.starts.length).toBe(0);
  } finally {
    await closeController(controller);
  }
});
