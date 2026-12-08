import { describe, expect, it } from "vitest";
import { canDispatchNotificationTap, createNavigationGate, isStartupIndexPath } from "./ready";

const READY = {
  hasRootNavigation: true,
  hostRegistryReady: true,
  lastSelectionHydrated: true,
  startupBlocked: false,
  pathname: "/h/server-1/workspace/workspace-1",
};

describe("notification tap readiness", () => {
  it("dispatches only after every startup owner has settled", () => {
    expect(canDispatchNotificationTap(READY)).toBe(true);
    for (const patch of [
      { hasRootNavigation: false },
      { hostRegistryReady: false },
      { lastSelectionHydrated: false },
      { startupBlocked: true },
    ]) {
      expect(canDispatchNotificationTap({ ...READY, ...patch })).toBe(false);
    }
  });

  it.each(["/", "/h/server-1", "/h/server-1/"])(
    "waits through the redirecting index %s",
    (path) => {
      expect(isStartupIndexPath(path)).toBe(true);
      expect(canDispatchNotificationTap({ ...READY, pathname: path })).toBe(false);
    },
  );

  it("does not treat a workspace or agent route as a startup index", () => {
    expect(isStartupIndexPath("/h/server-1/agent/agent-1")).toBe(false);
  });

  it("releases every pending tap once, and passes through while ready", async () => {
    const gate = createNavigationGate();
    const order: string[] = [];
    const first = gate.whenReady().then(() => order.push("first"));
    const second = gate.whenReady().then(() => order.push("second"));
    await Promise.resolve();
    expect(order).toEqual([]);
    gate.set(true);
    await Promise.all([first, second]);
    expect(order).toEqual(["first", "second"]);
    await gate.whenReady();
    gate.set(false);
    let released = false;
    void gate.whenReady().then(() => {
      released = true;
      return undefined;
    });
    await Promise.resolve();
    expect(released).toBe(false);
  });
});
