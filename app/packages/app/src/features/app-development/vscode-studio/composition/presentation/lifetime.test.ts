import { expect, it, vi } from "vitest";
import { createStudioPresentationLifetime } from "./lifetime";
function setup() {
  const listeners = new Set<(message: unknown) => void>();
  const postMessage = vi.fn();
  const disposeResources = vi.fn();
  const flushComposerDrafts = vi.fn(async () => {});
  const flushFileDrafts = vi.fn(async () => {});
  const lifetime = createStudioPresentationLifetime({
    ports: {
      sessionId: "panel",
      postMessage,
      subscribeMessage: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      setVisible: vi.fn(),
    },
    disposeResources,
    flushComposerDrafts,
    flushFileDrafts,
  });
  const emit = (message: object) => {
    for (const listener of listeners)
      listener({ channel: "amble.studio", version: 1, sessionId: "panel", ...message });
  };
  emit({ kind: "initialize", visible: true, theme: "dark", route: "/open-project" });
  return { lifetime, emit, postMessage, disposeResources, flushComposerDrafts, flushFileDrafts };
}
it("retains theme visibility and route while renderer navigation remounts", () => {
  const { lifetime, emit, disposeResources } = setup();
  const first = vi.fn();
  const detach = lifetime.attachNavigator(first);
  lifetime.runtime.recordRoute("/settings");
  detach();
  emit({ kind: "theme", theme: "light" });
  emit({ kind: "visibility", visible: false });
  const next = vi.fn();
  lifetime.attachNavigator(next);
  expect(next).toHaveBeenLastCalledWith("/settings");
  expect(lifetime.runtime.getSnapshot()).toMatchObject({
    theme: "light",
    visible: false,
    disposed: false,
  });
  expect(disposeResources).not.toHaveBeenCalled();
  emit({ kind: "dispose" });
  expect(disposeResources).toHaveBeenCalledTimes(1);
});
it("does not replace an already seeded route when navigation repeatedly remounts", () => {
  const { lifetime, emit } = setup();
  const replace = vi.fn();
  let pathname = "/open-project";
  for (let mount = 0; mount < 5; mount++) {
    lifetime.attachNavigator(replace, () => pathname)();
  }
  expect(replace).not.toHaveBeenCalled();
  const detach = lifetime.attachNavigator(replace, () => pathname);
  emit({ kind: "navigate", route: "/settings" });
  expect(replace).toHaveBeenCalledExactlyOnceWith("/settings");
  pathname = "/settings";
  emit({ kind: "navigate", route: "/settings" });
  expect(replace).toHaveBeenCalledTimes(1);
  detach();
  // Renderer recovery starts at the safe route, then restores the selected work.
  pathname = "/open-project";
  lifetime.attachNavigator(replace, () => pathname);
  expect(replace).toHaveBeenCalledTimes(2);
  expect(replace).toHaveBeenLastCalledWith("/settings");
});
it("drains both real injected owners and propagates failure", async () => {
  const { lifetime, flushComposerDrafts, flushFileDrafts } = setup();
  await lifetime.checkpoint();
  expect(flushComposerDrafts).toHaveBeenCalledTimes(1);
  expect(flushFileDrafts).toHaveBeenCalledTimes(1);
  flushFileDrafts.mockRejectedValue(new Error("storage failed"));
  await expect(lifetime.checkpoint()).rejects.toThrow("storage failed");
});
it("does not acknowledge a checkpoint completed after final disposal", async () => {
  const { lifetime, emit, postMessage, flushFileDrafts } = setup();
  let finish!: () => void;
  flushFileDrafts.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  emit({ channel: "amble.studio.persistence", kind: "checkpoint", requestId: "persist_1" });
  await Promise.resolve();
  emit({ kind: "dispose" });
  finish();
  await Promise.resolve();
  await Promise.resolve();
  expect(postMessage.mock.calls.flat()).not.toContainEqual(
    expect.objectContaining({ kind: "saved" }),
  );
  expect(lifetime.runtime.getSnapshot().disposed).toBe(true);
});
