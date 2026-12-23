import { afterEach, describe, expect, it, vi } from "vitest";
import { writeFile, mkdir, rm, rename } from "node:fs/promises";
import path from "node:path";
import {
  createFileObserver,
  type FileObserverCallback,
} from "../../../server/file-observer/index.js";
import { createConnectedSourceWatch } from "./source-watch.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

afterEach(() => vi.useRealTimers());
function fixture() {
  const root = path.resolve("source-fixture");
  let callback: FileObserverCallback = () => {};
  const unsubscribe = vi.fn(async () => {});
  const updateIgnore = vi.fn(async () => {});
  const emit = vi.fn(async () => {});
  const controller = new AbortController();
  const observer = {
    subscribe: vi.fn(async (_root: string, listener: FileObserverCallback) => {
      callback = listener;
      return { unsubscribe, updateIgnore };
    }),
  };
  return {
    root,
    observer,
    emit,
    controller,
    unsubscribe,
    updateIgnore,
    change: (name: string) => callback(null, [{ path: path.join(root, name), type: "update" }]),
    error: () => callback(new Error("private path must not escape"), []),
  };
}
describe("connected source watch", () => {
  it("coalesces bursts behind one acknowledged watermark and excludes build noise", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = await createConnectedSourceWatch({
      ...f,
      ignoredRoots: [],
      signal: f.controller.signal,
      authorize: async () => {},
    });
    try {
      f.change("nested/node_modules/cache.js");
      f.change("App.tsx");
      f.change("App.tsx");
      await vi.advanceTimersByTimeAsync(300);
      expect(f.emit).toHaveBeenCalledTimes(1);
      expect(f.updateIgnore).toHaveBeenCalledWith([path.join(f.root, "nested/node_modules")]);
      f.change("new.ts");
      await vi.advanceTimersByTimeAsync(500);
      expect(f.emit).toHaveBeenCalledTimes(1);
      watch.acknowledge(9);
      await vi.advanceTimersByTimeAsync(300);
      expect(f.emit).toHaveBeenCalledTimes(1);
      watch.acknowledge(1);
      await vi.advanceTimersByTimeAsync(300);
      expect(f.emit).toHaveBeenLastCalledWith({ sequence: 2, state: "changed" });
    } finally {
      await watch.close();
    }
    expect(f.unsubscribe).toHaveBeenCalledOnce();
  });
  it.each([".env", "SecretStore.swift"])(
    "pauses on %s without revealing names/content",
    async (name) => {
      vi.useFakeTimers();
      const f = fixture();
      const watch = await createConnectedSourceWatch({
        ...f,
        ignoredRoots: [],
        signal: f.controller.signal,
        authorize: async () => {},
      });
      f.change(name);
      await vi.advanceTimersByTimeAsync(300);
      expect(f.emit).toHaveBeenCalledWith({
        sequence: 1,
        state: "paused",
        code: "CONNECTED_BUILD_PRIVATE_FILE",
      });
      expect(JSON.stringify(f.emit.mock.calls)).not.toContain(name);
      await watch.close();
      expect(f.unsubscribe).toHaveBeenCalledOnce();
    },
  );
  it("cleans up on revoke and suppresses delayed notifications", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = await createConnectedSourceWatch({
      ...f,
      ignoredRoots: [],
      signal: f.controller.signal,
      authorize: async () => {},
    });
    f.change("App.ts");
    f.controller.abort();
    await watch.close();
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.emit).not.toHaveBeenCalled();
    expect(f.unsubscribe).toHaveBeenCalledOnce();
  });
  it("pauses observer failures with a fixed diagnostic and no raw error", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = await createConnectedSourceWatch({
      ...f,
      ignoredRoots: [],
      signal: f.controller.signal,
      authorize: async () => {},
    });
    f.error();
    await vi.advanceTimersByTimeAsync(300);
    expect(f.emit).toHaveBeenCalledWith({
      sequence: 1,
      state: "paused",
      code: "CONNECTED_BUILD_UNAVAILABLE",
    });
    expect(JSON.stringify(f.emit.mock.calls)).not.toContain("private path");
    await watch.close();
  });
  it("pauses overload instead of retaining unlimited event batches", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = await createConnectedSourceWatch({
      ...f,
      ignoredRoots: [],
      signal: f.controller.signal,
      authorize: async () => {},
    });
    for (let index = 0; index < 20; index++) f.change(`file-${index}.ts`);
    await vi.advanceTimersByTimeAsync(300);
    expect(f.emit).toHaveBeenCalledWith({
      sequence: 1,
      state: "paused",
      code: "CONNECTED_BUILD_LIMIT",
    });
    await watch.close();
  });
  it("observes real saved create/rename/delete without polling snapshots and closes native handles", async () => {
    const root = await createTempDir("amble-source-live-", { cleanup: "manual" });
    const observer = createFileObserver();
    const controller = new AbortController();
    const changes: number[] = [];
    const watch = await createConnectedSourceWatch({
      root,
      observer,
      ignoredRoots: [],
      signal: controller.signal,
      authorize: async () => {},
      emit: async (event) => {
        if (event.state === "changed") changes.push(event.sequence);
      },
    });
    try {
      await mkdir(path.join(root, "src"));
      await writeFile(path.join(root, "src", "first.ts"), "saved source");
      await vi.waitFor(() => expect(changes.length).toBeGreaterThan(0), { timeout: 5000 });
      watch.acknowledge(changes.at(-1)!);
      const before = changes.length;
      await rename(path.join(root, "src", "first.ts"), path.join(root, "src", "second.ts"));
      await rm(path.join(root, "src", "second.ts"));
      await vi.waitFor(() => expect(changes.length).toBeGreaterThan(before), { timeout: 5000 });
    } finally {
      await watch.close();
      await observer.close();
      await removeTempDir(root);
    }
    expect(observer.getDiagnostics().activeObservationCount).toBe(0);
  }, 12000);
});
