import { describe, expect, it, vi } from "vitest";
import { createManagerBackgroundLifecycle } from "./index.js";

const instance = { hostId: "host", pid: 1234, startedAt: "2026-10-13T12:00:00.000Z" };
const request = {
  version: 1,
  requestId: "quit",
  purpose: "desktop_quit",
  expectedInstance: instance,
};
describe("Native Manager conditional shutdown admission", () => {
  it("retains approved unfinished work without invoking shutdown", () => {
    const shutdown = vi.fn();
    const owner = createManagerBackgroundLifecycle({
      instance: () => instance,
      hasApprovedWork: () => true,
      assertCurrent() {},
      shutdown,
    });
    expect(owner.stopIfIdle(request)).toMatchObject({
      kind: "retained",
      reason: "approved_manager_work",
    });
    expect(shutdown).not.toHaveBeenCalled();
  });
  it("treats corrupt or unavailable inventory as unresolved work rather than proof of idle", () => {
    const shutdown = vi.fn();
    const owner = createManagerBackgroundLifecycle({
      instance: () => instance,
      hasApprovedWork() {
        throw new Error("MANAGER_STORAGE_FAILED");
      },
      assertCurrent() {},
      shutdown,
    });
    expect(owner.stopIfIdle(request)).toMatchObject({
      kind: "retained",
      reason: "unresolved_manager_work",
    });
    expect(shutdown).not.toHaveBeenCalled();
  });
  it("fences admission synchronously with the idle decision for quit and automatic replacement", () => {
    let closed = false;
    const shutdown = vi.fn(() => {
      closed = true;
    });
    const owner = createManagerBackgroundLifecycle({
      instance: () => instance,
      hasApprovedWork: () => false,
      assertCurrent() {
        if (closed) throw new Error("Closed");
      },
      shutdown,
    });
    expect(owner.stopIfIdle({ ...request, purpose: "automatic_replacement" })).toMatchObject({
      kind: "shutdown_requested",
      instance,
    });
    expect(closed).toBe(true);
    expect(shutdown).toHaveBeenCalledExactlyOnceWith("quit", "automatic_replacement");
    expect(owner.stopIfIdle(request)).toMatchObject({ kind: "refused" });
    expect(shutdown).toHaveBeenCalledOnce();
  });
  it("rechecks captured identity after inventory and refuses a replaced instance", () => {
    let reads = 0;
    const shutdown = vi.fn();
    const owner = createManagerBackgroundLifecycle({
      instance: () =>
        ++reads === 1 ? instance : { ...instance, startedAt: "2026-10-13T12:00:01.000Z" },
      hasApprovedWork: () => false,
      assertCurrent() {},
      shutdown,
    });
    expect(owner.stopIfIdle(request)).toMatchObject({
      kind: "refused",
      code: "MANAGER_REVISION_CONFLICT",
    });
    expect(shutdown).not.toHaveBeenCalled();
  });
  it("does not inspect work for a foreign host or request a shutdown with added wire authority", () => {
    const hasApprovedWork = vi.fn(() => false);
    const shutdown = vi.fn();
    const owner = createManagerBackgroundLifecycle({
      instance: () => instance,
      hasApprovedWork,
      assertCurrent() {},
      shutdown,
    });
    expect(
      owner.stopIfIdle({ ...request, expectedInstance: { ...instance, hostId: "other" } }),
    ).toMatchObject({ kind: "refused" });
    expect(hasApprovedWork).not.toHaveBeenCalled();
    expect(() => owner.stopIfIdle({ ...request, approved: true })).toThrow();
    expect(shutdown).not.toHaveBeenCalled();
  });
});
