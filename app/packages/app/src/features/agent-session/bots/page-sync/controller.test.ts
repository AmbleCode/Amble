import { expect, it, vi } from "vitest";
import { createBotsPageSync } from "./controller";
import { flushBotsPageBeforeLeaving } from "./save-guard";
import type { BotsPageRefreshResult } from "../actions";
const target = { spaceId: "space", serverId: "computer", hostSpaceId: "host-space" };
const result: BotsPageRefreshResult = {
  ...target,
  changedPageIds: [],
  conflictPageIds: ["draft"],
  missingPageIds: ["deleted"],
  pendingPageIds: ["unknown-write"],
};

it("refreshes only while visible/connected and keeps independent conflict/missing/pending knowledge", async () => {
  vi.useFakeTimers();
  const reconcileSpace = vi.fn(async () => result);
  const model = createBotsPageSync({ reconcileSpace, intervalMs: 1000, now: () => 10 });
  try {
    model.update(target, false, true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(reconcileSpace).not.toHaveBeenCalled();
    model.update(target, true, true);
    await model.refresh();
    expect(model.getSnapshot()).toMatchObject({ status: "ready", result, refreshedAt: 10 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(reconcileSpace).toHaveBeenCalledTimes(2);
    model.update(target, false, true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(reconcileSpace).toHaveBeenCalledTimes(2);
    expect(model.getSnapshot()).toMatchObject({ status: "paused", result });
    model.update(target, true, false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(reconcileSpace).toHaveBeenCalledTimes(2);
    expect(model.getSnapshot()).toMatchObject({ status: "offline", result });
  } finally {
    model.dispose();
    vi.useRealTimers();
  }
});
it("invalidates a delayed refresh when selection or visibility changes", async () => {
  let resolve: (value: BotsPageRefreshResult) => void = () => undefined;
  const guards: Array<() => boolean> = [];
  const model = createBotsPageSync({
    reconcileSpace: async (_space, current) => {
      guards.push(current);
      return new Promise((done) => {
        resolve = done;
      });
    },
  });
  model.update(target, true, true);
  const pending = model.refresh();
  model.update(target, false, true);
  expect(guards[0]!()).toBe(false);
  resolve(result);
  await pending;
  expect(model.getSnapshot()).toMatchObject({ status: "paused", result: null });
  model.update({ ...target, spaceId: "different" }, true, false);
  expect(model.getSnapshot()).toMatchObject({
    target: { spaceId: "different" },
    status: "offline",
    result: null,
  });
  model.dispose();
});
it("does not overlap refreshes, does not leak raw failures, and clears owned polling on dispose", async () => {
  vi.useFakeTimers();
  const reconcileSpace = vi.fn(async () => {
    throw Error("provider response containing private path or credentials");
  });
  const model = createBotsPageSync({ reconcileSpace, intervalMs: 1000 });
  try {
    model.update(target, true, true);
    const a = model.refresh();
    const b = model.refresh();
    expect(a).toBe(b);
    await a;
    expect(model.getSnapshot()).toMatchObject({
      status: "error",
      code: "DOTS_HOST_REFRESH_FAILED",
      result: null,
    });
    expect(JSON.stringify(model.getSnapshot())).not.toContain("credentials");
    model.dispose();
    await vi.advanceTimersByTimeAsync(10000);
    expect(reconcileSpace).toHaveBeenCalledOnce();
  } finally {
    model.dispose();
    vi.useRealTimers();
  }
});
it("a resolved flush with conflict/error cannot authorize leaving; newer selection cancels an old wait", async () => {
  let status: "saved" | "saving" | "error" | "conflict" = "error";
  const ports = {
    flush: vi.fn(async () => undefined),
    getSnapshot: () => ({ ready: true, status, code: null }),
    isCurrent: () => true,
  };
  expect(await flushBotsPageBeforeLeaving(ports)).toBe(false);
  status = "conflict";
  expect(await flushBotsPageBeforeLeaving(ports)).toBe(false);
  status = "saved";
  expect(await flushBotsPageBeforeLeaving(ports)).toBe(true);
  let current = true;
  const stale = {
    ...ports,
    flush: async () => {
      current = false;
    },
    isCurrent: () => current,
  };
  expect(await flushBotsPageBeforeLeaving(stale)).toBe(false);
});
