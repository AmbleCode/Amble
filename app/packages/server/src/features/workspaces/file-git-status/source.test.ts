import { afterEach, describe, expect, test, vi } from "vitest";
import type { FileGitStatusSnapshot } from "@getpaseo/protocol/file-git-status";
import { createFileGitStatusSource } from "./index.js";

function snapshot(cwd = "/repo", revision = "one"): FileGitStatusSnapshot {
  return {
    cwd,
    revision,
    pathStyle: "posix",
    state: "ready",
    files: [],
    omitted: 0,
    generatedAt: new Date().toISOString(),
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
}
afterEach(() => vi.useRealTimers());

describe("demanded file status source", () => {
  test("shares watcher and read flights and releases only the final consumer", async () => {
    const gate = deferred<FileGitStatusSnapshot>();
    const read = vi.fn(() => gate.promise);
    const unsubscribe = vi.fn();
    const watch = vi.fn(async () => ({ unsubscribe }));
    const source = createFileGitStatusSource({ read, watch });
    const first = source.subscribe("/repo", vi.fn());
    const second = source.subscribe("/repo", vi.fn());
    gate.resolve(snapshot());
    const [a, b] = await Promise.all([first, second]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(watch).toHaveBeenCalledTimes(1);
    a.unsubscribe();
    expect(unsubscribe).not.toHaveBeenCalled();
    b.unsubscribe();
    b.unsubscribe();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    source.dispose();
  });

  test("coalesces bursts and observes a second dirty file without summary changes", async () => {
    vi.useFakeTimers();
    let changed = () => {};
    const read = vi
      .fn(async () => snapshot())
      .mockResolvedValueOnce(snapshot("/repo", "a"))
      .mockResolvedValue(snapshot("/repo", "a+b"));
    const listener = vi.fn();
    const stop = vi.fn();
    const source = createFileGitStatusSource({
      read,
      watch: async (_cwd, onChange) => {
        changed = onChange;
        return { unsubscribe: stop };
      },
    });
    const owner = await source.subscribe("/repo", listener);
    changed();
    changed();
    changed();
    await vi.advanceTimersByTimeAsync(150);
    expect(read).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ revision: "a+b" }));
    owner.unsubscribe();
    changed();
    await vi.advanceTimersByTimeAsync(1000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  test("returns bootstrap promptly and coalesces its overlapping change into the next refresh", async () => {
    vi.useFakeTimers();
    let changed = () => {};
    const gate = deferred<FileGitStatusSnapshot>();
    const started = deferred<void>();
    const read = vi
      .fn(async () => {
        started.resolve();
        return gate.promise;
      })
      .mockImplementationOnce(async () => {
        started.resolve();
        return gate.promise;
      })
      .mockResolvedValueOnce(snapshot("/repo", "fresh"));
    const source = createFileGitStatusSource({
      read,
      watch: async (_cwd, onChange) => {
        changed = onChange;
        return { unsubscribe: vi.fn() };
      },
    });
    const listener = vi.fn();
    const pending = source.subscribe("/repo", listener);
    await started.promise;
    changed();
    gate.resolve(snapshot("/repo", "old"));
    const owner = await pending;
    expect(owner.snapshot.revision).toBe("old");
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(150);
    expect(read).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ revision: "fresh" }));
    owner.unsubscribe();
  });

  test("sustained changes cannot starve first content or create parallel read flights", async () => {
    vi.useFakeTimers();
    let changed = () => {};
    const gates = [deferred<FileGitStatusSnapshot>(), deferred<FileGitStatusSnapshot>()];
    const began = deferred<void>();
    let inFlight = 0;
    let maximumInFlight = 0;
    let nextRead = 0;
    const read = vi.fn(async () => {
      const index = nextRead++;
      inFlight += 1;
      maximumInFlight = Math.max(maximumInFlight, inFlight);
      began.resolve();
      const value = await gates[index]!.promise;
      inFlight -= 1;
      return value;
    });
    const listener = vi.fn();
    const source = createFileGitStatusSource({
      read,
      watch: async (_cwd, onChange) => {
        changed = onChange;
        return { unsubscribe: vi.fn() };
      },
    });
    const pending = source.subscribe("/repo", listener);
    await began.promise;
    for (let count = 0; count < 100; count += 1) changed();
    gates[0]!.resolve(snapshot("/repo", "first"));
    const owner = await pending;
    expect(owner.snapshot.revision).toBe("first");
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(150);
    for (let count = 0; count < 100; count += 1) changed();
    gates[1]!.resolve(snapshot("/repo", "second"));
    await source.refresh("/repo");
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ revision: "second" }));
    expect(read).toHaveBeenCalledTimes(2);
    expect(maximumInFlight).toBe(1);
    owner.unsubscribe();
    await vi.advanceTimersByTimeAsync(1000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  test("disposal fences pending watch setup and bootstrap", async () => {
    const watchGate = deferred<{ unsubscribe(): void }>();
    const read = vi.fn(async () => snapshot());
    const stop = vi.fn();
    const source = createFileGitStatusSource({ read, watch: () => watchGate.promise });
    const pending = source.subscribe("/repo", vi.fn());
    const denied = expect(pending).rejects.toThrow("FILE_GIT_STATUS_UNAVAILABLE");
    source.dispose();
    watchGate.resolve({ unsubscribe: stop });
    await denied;
    expect(stop).toHaveBeenCalledTimes(1);
    expect(read).not.toHaveBeenCalled();
  });

  test("last unsubscribe rejects late refresh delivery and cancels queued work", async () => {
    const listener = vi.fn();
    const gate = deferred<FileGitStatusSnapshot>();
    const read = vi
      .fn(async () => snapshot())
      .mockResolvedValueOnce(snapshot())
      .mockImplementationOnce(() => gate.promise);
    const source = createFileGitStatusSource({
      read,
      watch: async () => ({ unsubscribe: vi.fn() }),
    });
    const owner = await source.subscribe("/repo", listener);
    const pending = source.refresh("/repo");
    const rejection = expect(pending).rejects.toThrow("FILE_GIT_STATUS_UNAVAILABLE");
    owner.unsubscribe();
    gate.resolve(snapshot("/repo", "late"));
    await rejection;
    expect(listener).not.toHaveBeenCalled();
  });

  test("isolates roots and does not accept a wrong-cwd reader result", async () => {
    const source = createFileGitStatusSource({
      read: async (cwd) => snapshot(cwd === "/a" ? "/other" : cwd),
      watch: async () => ({ unsubscribe: vi.fn() }),
    });
    const [a, b] = await Promise.all([
      source.subscribe("/a", vi.fn()),
      source.subscribe("/b", vi.fn()),
    ]);
    expect(a.snapshot).toMatchObject({ cwd: "/a", state: "unavailable", files: [] });
    expect(b.snapshot).toMatchObject({ cwd: "/b", state: "ready" });
    source.dispose();
  });
});
