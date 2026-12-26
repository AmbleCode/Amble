import { describe, expect, test, vi } from "vitest";
import {
  PreviewInstanceManager,
  PreviewInstanceUnavailable,
  type PreviewInstanceAdapters,
  type PreviewInstanceTarget,
} from "./instances.js";
import {
  APP_IDLE_TIMEOUT_MS,
  APP_RELAY_IDLE_TIMEOUT_MS,
} from "../../preview-lifecycle/app-idle/index.js";

/** A computer whose owner chose two hours for Local previews. */
const TWO_HOURS_LOCAL = () => ({ localMinutes: 120, relayMinutes: 30 }) as const;

function target(workspaceId = "w", scriptName = "preview"): PreviewInstanceTarget {
  return { workspaceId, scriptName, repoRoot: "/repo", projectSlug: "app", branchName: "main" };
}

function adapters() {
  let nextPort = 40000;
  const exits = new Map<string, (instanceId: string) => void>();
  const start = vi.fn(async (input: Parameters<PreviewInstanceAdapters["start"]>[0]) => {
    exits.set(input.instanceId, input.onExit);
    nextPort += 1;
    return { port: nextPort, runtimeId: `runtime-${input.instanceId}` };
  });
  const stop = vi.fn(async () => {});
  const value: PreviewInstanceAdapters = { start, stop, inactivityRoute: () => "relay" };
  return { value, start, stop, exits };
}

describe("PreviewInstanceManager", () => {
  test("reuses one instance per principal and target", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    const first = await manager.open({ principalId: "p1", target: target() });
    const second = await manager.open({ principalId: "p1", target: target() });
    expect(second).toEqual(first);
    expect(fake.start).toHaveBeenCalledTimes(1);
  });

  test("gives different principals their own instance and port", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    const first = await manager.open({ principalId: "p1", target: target() });
    const second = await manager.open({ principalId: "p2", target: target() });
    expect(second.runtimeId).not.toBe(first.runtimeId);
    expect(second.port).not.toBe(first.port);
    expect(fake.start).toHaveBeenCalledTimes(2);
  });

  test("shares one start between concurrent opens", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    const [a, b] = await Promise.all([
      manager.open({ principalId: "p1", target: target() }),
      manager.open({ principalId: "p1", target: target() }),
    ]);
    expect(a).toEqual(b);
    expect(fake.start).toHaveBeenCalledTimes(1);
  });

  test("resolves only the requesting principal's runtime", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    const runtime = await manager.open({ principalId: "p1", target: target() });
    expect(manager.get("p1", target())).toEqual(runtime);
    expect(manager.get("p2", target())).toBeNull();
    expect(manager.get("p1", target("w", "other"))).toBeNull();
  });

  test("reports a stopped or exited instance once it no longer resolves", async () => {
    const fake = adapters();
    const retired: Array<[string, boolean]> = [];
    const manager: PreviewInstanceManager = new PreviewInstanceManager({
      ...fake.value,
      retired: ({ workspaceId }) =>
        retired.push([workspaceId, manager.get("p1", target(workspaceId)) === null]),
    });
    await manager.open({ principalId: "p1", target: target("stopped") });
    await manager.close("p1", target("stopped"));
    await manager.open({ principalId: "p1", target: target("exited") });
    const [exitedId, exit] = [...fake.exits].at(-1)!;
    exit(exitedId);
    expect(retired).toEqual([
      ["stopped", true],
      ["exited", true],
    ]);
  });

  test("close stops the instance and tolerates an unknown one", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    await manager.open({ principalId: "p1", target: target() });
    await manager.close("p1", target());
    expect(fake.stop).toHaveBeenCalledTimes(1);
    expect(manager.get("p1", target())).toBeNull();
    await manager.close("p1", target());
    expect(fake.stop).toHaveBeenCalledTimes(1);
  });

  test("a failed stop keeps the exact instance quarantined until cleanup succeeds", async () => {
    const fake = adapters();
    fake.stop.mockRejectedValueOnce(new Error("stop failed"));
    const manager = new PreviewInstanceManager(fake.value);
    await manager.open({ principalId: "p1", target: target() });
    await expect(manager.close("p1", target())).rejects.toThrow("stop failed");
    expect(manager.get("p1", target())).toBeNull();
    expect(manager.listInstanceIds()).toHaveLength(1);
    const newRuntime = await manager.open({ principalId: "p1", target: target() });
    expect(newRuntime).toBeDefined();
    expect(fake.stop).toHaveBeenCalledTimes(2);
    expect(fake.start).toHaveBeenCalledTimes(2);
    await manager.closeAll();
  });

  test("a synchronous stop failure also quarantines the instance for cleanup retry", async () => {
    const fake = adapters();
    fake.stop.mockImplementationOnce(() => {
      throw new Error("stop failed before returning");
    });
    const manager = new PreviewInstanceManager(fake.value);
    await manager.open({ principalId: "p1", target: target() });
    await expect(manager.close("p1", target())).rejects.toThrow("stop failed before returning");
    expect(manager.get("p1", target())).toBeNull();
    expect(manager.listInstanceIds()).toHaveLength(1);
    await manager.open({ principalId: "p1", target: target() });
    expect(fake.stop).toHaveBeenCalledTimes(2);
    await manager.closeAll();
  });

  test("closePrincipal stops only that principal's instances", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    await manager.open({ principalId: "p1", target: target("w1") });
    await manager.open({ principalId: "p1", target: target("w2") });
    await manager.open({ principalId: "p2", target: target("w1") });
    await manager.closePrincipal("p1");
    expect(fake.stop).toHaveBeenCalledTimes(2);
    expect(manager.get("p1", target("w1"))).toBeNull();
    expect(manager.get("p2", target("w1"))).not.toBeNull();
  });

  test("closeWorkspace stops only that workspace's instances", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    await manager.open({ principalId: "p1", target: target("w1") });
    await manager.open({ principalId: "p2", target: target("w1") });
    await manager.open({ principalId: "p1", target: target("w2") });
    await manager.closeWorkspace("w1");
    expect(fake.stop).toHaveBeenCalledTimes(2);
    expect(manager.get("p1", target("w2"))).not.toBeNull();
  });

  test("forgets an instance whose process exits on its own", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    await manager.open({ principalId: "p1", target: target() });
    const instanceId = fake.start.mock.calls[0]?.[0].instanceId;
    expect(instanceId).toBeDefined();
    const onExit = instanceId ? fake.exits.get(instanceId) : undefined;
    expect(onExit).toBeDefined();
    onExit?.(instanceId ?? "");
    expect(manager.get("p1", target())).toBeNull();
    expect(manager.idleState("p1", target()).appRunning).toBe(false);
  });

  test("rejects a process that exits before start resolves and releases its exact instance", async () => {
    const fake = adapters();
    fake.start.mockImplementationOnce(async (input) => {
      input.onExit(input.instanceId);
      return { port: 40001, runtimeId: `runtime-${input.instanceId}` };
    });
    const manager = new PreviewInstanceManager(fake.value);
    await expect(manager.open({ principalId: "p1", target: target() })).rejects.toBeInstanceOf(
      PreviewInstanceUnavailable,
    );
    expect(fake.stop).toHaveBeenCalledExactlyOnceWith({
      instanceId: fake.start.mock.calls[0]![0].instanceId,
      target: target(),
    });
    expect(manager.get("p1", target())).toBeNull();
    expect(manager.listInstanceIds()).toEqual([]);
    expect(await manager.open({ principalId: "p1", target: target() })).toBeDefined();
    await manager.closeAll();
  });

  test("closeAll stops every instance and refuses later opens", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    await manager.open({ principalId: "p1", target: target("w1") });
    await manager.open({ principalId: "p2", target: target("w2") });
    await manager.closeAll();
    expect(fake.stop).toHaveBeenCalledTimes(2);
    await expect(manager.open({ principalId: "p1", target: target("w1") })).rejects.toBeInstanceOf(
      PreviewInstanceUnavailable,
    );
  });

  test("denies a new instance past the host-wide limit but still reuses an existing one", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value, { maxInstances: () => 1 });
    const first = await manager.open({ principalId: "p1", target: target("w1") });
    expect(await manager.open({ principalId: "p1", target: target("w1") })).toEqual(first);
    await expect(manager.open({ principalId: "p2", target: target("w2") })).rejects.toBeInstanceOf(
      PreviewInstanceUnavailable,
    );
    expect(fake.start).toHaveBeenCalledTimes(1);
  });

  test("denies a second instance for one principal past the per-principal limit", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value, {
      maxInstancesPerPrincipal: () => 1,
    });
    await manager.open({ principalId: "p1", target: target("w1") });
    await expect(manager.open({ principalId: "p1", target: target("w2") })).rejects.toBeInstanceOf(
      PreviewInstanceUnavailable,
    );
    // Another principal is unaffected.
    await expect(manager.open({ principalId: "p2", target: target("w2") })).resolves.toBeDefined();
  });

  test("a close that races a start stops the new instance instead of leaking it", async () => {
    const fake = adapters();
    const manager = new PreviewInstanceManager(fake.value);
    const opened = manager.open({ principalId: "p1", target: target() });
    const closing = manager.closeAll();
    await expect(opened).rejects.toBeInstanceOf(PreviewInstanceUnavailable);
    await closing;
    expect(fake.stop).toHaveBeenCalledTimes(1);
    expect(manager.listInstanceIds()).toEqual([]);
  });
});

test.each(["local", "relay", "unknown"] as const)(
  "%s per-client activity extends only that instance and route changes do not revive retiring instances",
  async (initialRoute) => {
    vi.useFakeTimers();
    try {
      const f = adapters();
      let route: "local" | "relay" | "unknown" = initialRoute;
      const manager = new PreviewInstanceManager({
        ...f.value,
        inactivityRoute: () => route,
        idleSettings: TWO_HOURS_LOCAL,
      });
      const owner = target();
      const runtime = await manager.open({ principalId: "p1", target: owner });
      await manager.open({ principalId: "p2", target: owner });
      const timeout = initialRoute === "relay" ? APP_RELAY_IDLE_TIMEOUT_MS : APP_IDLE_TIMEOUT_MS;
      const originalDeadline = manager.idleDeadline("p1", owner);
      expect(originalDeadline).toBe(Date.now() + timeout);
      await vi.advanceTimersByTimeAsync(timeout - 1000);
      expect(manager.activity("p1", owner)).toBe(Date.now() + timeout);
      await vi.advanceTimersByTimeAsync(1000);
      expect(f.stop).toHaveBeenCalledOnce();
      expect(manager.get("p2", owner)).toBeNull();
      expect(manager.get("p1", owner)).not.toBeNull();
      // Synchronous timers deliberately leave the actual stop microtask pending.
      vi.advanceTimersByTime(timeout - 1000);
      route = "unknown";
      expect(manager.reconcile(owner, runtime.runtimeId)).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(f.stop).toHaveBeenCalledTimes(2);
      expect(manager.reconcile(owner, runtime.runtimeId)).toBe(false);
      expect(manager.activity("p1", owner)).toBeNull();
      await manager.closeAll();
    } finally {
      vi.useRealTimers();
    }
  },
);
