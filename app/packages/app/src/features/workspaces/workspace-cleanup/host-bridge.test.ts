import { expect, test, vi } from "vitest";
import type { WorkspaceCleanupHostClient } from "./contracts.js";
import { createDaemonWorkspaceCleanupBridge } from "./host-bridge.js";

function client(overrides: Partial<WorkspaceCleanupHostClient> = {}) {
  const scan = vi.fn(async () => ({
    requestId: "scan-1",
    status: "ready" as const,
    scannedAt: "2026-10-20T12:00:00.000Z",
    candidates: [],
    errors: [],
    truncated: false,
    error: null,
  }));
  const remove = vi.fn(async () => ({
    requestId: "remove-1",
    scannedAt: "2026-10-20T12:00:00.000Z",
    results: [],
    summary: { removed: 0, failed: 0, unknown: 0 },
    cancelled: false,
  }));
  const cancel = vi.fn(async () => true);
  const unsubscribe = vi.fn();
  const subscribe = vi.fn(() => unsubscribe);
  const host = {
    scanWorkspaceCleanup: scan,
    removeWorkspaceCleanup: remove,
    cancelWorkspaceCleanup: cancel,
    onWorkspaceCleanupProgress: subscribe,
    ...overrides,
  } as WorkspaceCleanupHostClient;
  return { host, scan, remove, cancel, subscribe, unsubscribe };
}

test("a pre-aborted signal dispatches no scan, removal or cancel", async () => {
  const fixture = client();
  const bridge = createDaemonWorkspaceCleanupBridge(fixture.host);
  expect(bridge).not.toBeNull();
  const controller = new AbortController();
  controller.abort();

  await expect(
    bridge!.scan({ requestId: "scan-never" }, { signal: controller.signal }),
  ).rejects.toMatchObject({ name: "AbortError" });
  await expect(
    bridge!.remove(
      { requestId: "remove-never", confirm: true, selections: [] },
      { signal: controller.signal },
    ),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(fixture.scan).not.toHaveBeenCalled();
  expect(fixture.remove).not.toHaveBeenCalled();
  expect(fixture.cancel).not.toHaveBeenCalled();
});

test("an in-flight abort cancels only the exact request id", async () => {
  let resolveScan!: (
    value: Awaited<ReturnType<WorkspaceCleanupHostClient["scanWorkspaceCleanup"]>>,
  ) => void;
  const scan = vi.fn(
    async () =>
      await new Promise<Awaited<ReturnType<WorkspaceCleanupHostClient["scanWorkspaceCleanup"]>>>(
        (resolve) => {
          resolveScan = resolve;
        },
      ),
  );
  const fixture = client({ scanWorkspaceCleanup: scan });
  const bridge = createDaemonWorkspaceCleanupBridge(fixture.host)!;
  const controller = new AbortController();
  const pending = bridge.scan({ requestId: "scan-active" }, { signal: controller.signal });
  controller.abort();
  expect(fixture.cancel).toHaveBeenCalledWith("scan-active");
  resolveScan({
    requestId: "scan-active",
    status: "ready",
    scannedAt: "2026-10-20T12:00:00.000Z",
    candidates: [],
    errors: [],
    truncated: false,
    error: null,
  });
  await pending;
  expect(scan).toHaveBeenCalledTimes(1);
});

test("disposing the bridge releases the progress subscription once", () => {
  const fixture = client();
  const bridge = createDaemonWorkspaceCleanupBridge(fixture.host)!;
  void bridge.scan({ requestId: "scan-1" }, { onProgress: () => undefined });
  expect(fixture.subscribe).toHaveBeenCalledTimes(1);
  bridge.dispose?.();
  expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
  bridge.dispose?.();
  expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
});
