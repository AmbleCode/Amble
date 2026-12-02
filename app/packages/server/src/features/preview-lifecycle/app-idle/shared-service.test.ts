import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { WorkspaceScriptRuntimeStore } from "../../../server/workspace-script-runtime-store.js";
import { createPreviewIdleCallbacks, createSharedAppIdle } from "./shared-service.js";

const target = { workspaceId: "workspace", scriptName: "app" };

function runningService() {
  const runtimes = new WorkspaceScriptRuntimeStore();
  runtimes.set({
    ...target,
    type: "service",
    lifecycle: "running",
    terminalId: "terminal-1",
    exitCode: null,
  });
  return runtimes;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

test("stops an unused shared app after the host's configured time", async () => {
  const runtimes = runningService();
  const killTerminalAndWait = vi.fn(async () => {});
  const changed = vi.fn();
  const idle = createSharedAppIdle({
    settings: () => ({ localMinutes: 20, relayMinutes: 30 }),
    runtimes,
    terminals: { getTerminal: () => ({}) as never, killTerminalAndWait },
    changed,
  });
  idle.useViewerRoute(() => "local");
  idle.registry.begin(target, "terminal-1");
  await vi.advanceTimersByTimeAsync(19 * 60_000);
  expect(killTerminalAndWait).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(killTerminalAndWait).toHaveBeenCalledWith("terminal-1");
  expect(changed).toHaveBeenCalled();
  idle.dispose();
});

test("counts an unknown viewer route as local, and forgets a stopped app", async () => {
  const runtimes = runningService();
  const killTerminalAndWait = vi.fn(async () => {});
  const idle = createSharedAppIdle({
    settings: () => ({ localMinutes: 20, relayMinutes: 30 }),
    runtimes,
    terminals: { getTerminal: () => ({}) as never, killTerminalAndWait },
    changed: vi.fn(),
  });
  idle.registry.begin(target, "terminal-1");
  await vi.advanceTimersByTimeAsync(19 * 60_000);
  expect(idle.registry.snapshot(target)?.runtimeId).toBe("terminal-1");
  expect(killTerminalAndWait).not.toHaveBeenCalled();
  runtimes.set({
    ...target,
    type: "service",
    lifecycle: "stopped",
    terminalId: "terminal-1",
    exitCode: 0,
  });
  expect(idle.registry.snapshot(target)).toBeUndefined();
  idle.dispose();
});

test("preview viewers drive the shared clock, per-viewer instances keep their own", async () => {
  const runtimes = runningService();
  const idle = createSharedAppIdle({
    settings: () => ({ localMinutes: 20, relayMinutes: 30 }),
    runtimes,
    terminals: { getTerminal: () => ({}) as never, killTerminalAndWait: vi.fn(async () => {}) },
    changed: vi.fn(),
  });
  idle.useViewerRoute(() => "relay");
  const instances = {
    reconcile: vi.fn(() => true),
    activity: vi.fn(() => 5),
    idleDeadline: vi.fn(() => 6),
    idleState: vi.fn(() => ({ appRunning: true })),
  };
  let perClient = false;
  const callbacks = createPreviewIdleCallbacks({
    registry: idle.registry,
    runtimes,
    instances,
    isPerClient: async () => perClient,
  });
  callbacks.onInactivityChanged(target, "terminal-1");
  const deadline = Date.now() + 30 * 60_000;
  expect(await callbacks.idleDeadline("viewer", target)).toBe(deadline);
  expect(await callbacks.idleState("viewer", target)).toEqual({
    appRunning: true,
    idleDeadlineAt: deadline,
  });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await callbacks.onInteraction("viewer", target)).toBe(Date.now() + 30 * 60_000);
  expect(instances.activity).not.toHaveBeenCalled();
  perClient = true;
  expect(await callbacks.onInteraction("viewer", target)).toBe(5);
  expect(await callbacks.idleDeadline("viewer", target)).toBe(6);
  callbacks.onInactivityChanged(target, "instance-runtime");
  expect(instances.reconcile).toHaveBeenCalledWith(target, "instance-runtime");
  idle.dispose();
});
