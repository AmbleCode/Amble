import { describe, expect, it, vi } from "vitest";
import { createNativeSourceWatch, NativeSourceWatchError } from "./source-watch.js";

function fixture() {
  let listener: ((path: string) => void) | undefined;
  let authorized = true;
  const lease = new AbortController();
  const rebuild = vi.fn(async () => undefined);
  const deps = {
    subscribe: (next: (path: string) => void) => {
      listener = next;
      return () => {
        listener = undefined;
      };
    },
    authorize: () => authorized,
    leaseSignal: lease.signal,
    rebuild,
    debounceMs: 100,
  };
  return {
    deps,
    emit: (path: string) => listener?.(path),
    setAuthorized: (value: boolean) => {
      authorized = value;
    },
    lease,
    rebuild,
  };
}
function abortAware(signal: AbortSignal, onAbort: () => void): Promise<void> {
  return new Promise((resolve) =>
    signal.addEventListener(
      "abort",
      () => {
        onAbort();
        resolve();
      },
      { once: true },
    ),
  );
}

describe("native source watch", () => {
  it("delegates Flutter changes to one existing coalesced hot-update batch after mutation release", async () => {
    vi.useFakeTimers();
    const f = fixture();
    let release!: () => void;
    const mutation = new Promise<void>((resolve) => {
      release = resolve;
    });
    const watch = createNativeSourceWatch({
      ...f.deps,
      beforeRebuild: () => mutation,
      classifyChange: (change) => (change.path.endsWith(".dart") ? "hot-reload" : undefined),
    });
    try {
      f.emit("lib/a.dart");
      await vi.advanceTimersByTimeAsync(100);
      f.emit("lib/b.dart");
      expect(f.rebuild).not.toHaveBeenCalled();
      release();
      await vi.advanceTimersByTimeAsync(100);
      expect(f.rebuild).toHaveBeenCalledOnce();
      expect(f.rebuild.mock.calls[0]?.[1]).toMatchObject({
        action: "hot-reload",
        changes: [
          { path: "lib/a.dart", type: "update" },
          { path: "lib/b.dart", type: "update" },
        ],
      });
    } finally {
      await watch.dispose();
      vi.useRealTimers();
    }
  });
  it("does not rebuild live JavaScript additions, deletions or edits", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = createNativeSourceWatch({ ...f.deps, expo: true, updateMode: "live" });
    f.emit("src/App.tsx");
    f.emit("src/style.css");
    await vi.advanceTimersByTimeAsync(101);
    expect(f.rebuild).not.toHaveBeenCalled();
    await watch.dispose();
    vi.useRealTimers();
  });
  it("retains a bounded batch and prioritizes dependency preparation over native and packager edits", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = createNativeSourceWatch({ ...f.deps, expo: true, updateMode: "live" });
    f.emit("metro.config.js");
    for (let index = 0; index < 300; index++) f.emit(`src/File${index}.swift`);
    f.emit("package.json");
    await vi.advanceTimersByTimeAsync(101);
    expect(f.rebuild).toHaveBeenCalledOnce();
    expect(f.rebuild.mock.calls[0]?.[1]).toMatchObject({ action: "prepare", truncated: true });
    expect(f.rebuild.mock.calls[0]?.[1]?.changes).toHaveLength(256);
    await watch.dispose();
    vi.useRealTimers();
  });
  it("coalesces changes received while source materialization is held", async () => {
    vi.useFakeTimers();
    const f = fixture();
    let release!: () => void;
    const beforeRebuild = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const watch = createNativeSourceWatch({ ...f.deps, beforeRebuild });
    f.emit("src/Old.swift");
    await vi.advanceTimersByTimeAsync(101);
    f.emit("src/New.swift");
    await vi.advanceTimersByTimeAsync(101);
    expect(f.rebuild).not.toHaveBeenCalled();
    release();
    await vi.advanceTimersByTimeAsync(101);
    expect(f.rebuild).toHaveBeenCalledOnce();
    expect(f.rebuild.mock.calls[0]?.[1]?.changes).toEqual([
      { path: "src/Old.swift", type: "update" },
      { path: "src/New.swift", type: "update" },
    ]);
    await watch.dispose();
    vi.useRealTimers();
  });
  it("rebuilds native resource changes but excludes generated resource output", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = createNativeSourceWatch(f.deps);
    for (const name of [
      "app/src/main/res/drawable/icon.png",
      "ios/Assets.xcassets/icon.imageset/Contents.json",
      "gradle/libs.versions.toml",
    ]) {
      f.emit(name);
      await vi.advanceTimersByTimeAsync(101);
    }
    expect(f.rebuild).toHaveBeenCalledTimes(3);
    f.emit("build/src/main/res/icon.png");
    await vi.advanceTimersByTimeAsync(101);
    expect(f.rebuild).toHaveBeenCalledTimes(3);
    await watch.dispose();
    vi.useRealTimers();
  });
  it("filters unsafe and generated paths", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = createNativeSourceWatch(f.deps);
    f.emit("src/Main.swift");
    f.emit("build/Main.swift");
    f.emit("../../secret.swift");
    f.emit("src/Main.txt");
    await vi.advanceTimersByTimeAsync(101);
    expect(f.rebuild).toHaveBeenCalledTimes(1);
    await watch.dispose();
    vi.useRealTimers();
  });

  it("debounces edits and coalesces a dirty edit during rebuild", async () => {
    vi.useFakeTimers();
    const f = fixture();
    let finish!: () => void;
    f.rebuild.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const watch = createNativeSourceWatch(f.deps);
    f.emit("src/Main.swift");
    await vi.advanceTimersByTimeAsync(101);
    f.emit("src/Other.swift");
    expect(f.rebuild).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(101);
    expect(f.rebuild).toHaveBeenCalledTimes(2);
    await watch.dispose();
    vi.useRealTimers();
  });

  it("stops on lease revocation and aborts a running rebuild", async () => {
    vi.useFakeTimers();
    const f = fixture();
    let aborted = false;
    const markAborted = () => {
      aborted = true;
    };
    f.rebuild.mockImplementationOnce((signal) => abortAware(signal, markAborted));
    const watch = createNativeSourceWatch(f.deps);
    f.emit("src/Main.swift");
    await vi.advanceTimersByTimeAsync(101);
    f.lease.abort();
    expect(aborted).toBe(true);
    f.emit("src/Other.swift");
    await vi.advanceTimersByTimeAsync(101);
    expect(f.rebuild).toHaveBeenCalledTimes(1);
    await watch.dispose();
    vi.useRealTimers();
  });

  it("does not retry a failed build without a new edit", async () => {
    vi.useFakeTimers();
    const f = fixture();
    f.rebuild.mockRejectedValueOnce(new Error("failed"));
    const watch = createNativeSourceWatch(f.deps);
    f.emit("src/Main.swift");
    await vi.advanceTimersByTimeAsync(101);
    await Promise.resolve();
    expect(f.rebuild).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(f.rebuild).toHaveBeenCalledTimes(1);
    await watch.dispose();
    vi.useRealTimers();
  });

  it("checks authorization for edits", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = createNativeSourceWatch(f.deps);
    f.setAuthorized(false);
    f.emit("src/Main.swift");
    await vi.advanceTimersByTimeAsync(500);
    expect(f.rebuild).not.toHaveBeenCalled();
    await watch.dispose();
    vi.useRealTimers();
  });

  it("unsubscribes on dispose", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const watch = createNativeSourceWatch(f.deps);
    await watch.dispose();
    f.emit("src/Main.swift");
    await vi.advanceTimersByTimeAsync(500);
    expect(f.rebuild).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("does not subscribe when the lease is already aborted", async () => {
    const f = fixture();
    f.lease.abort();
    const watch = createNativeSourceWatch(f.deps);
    f.emit("src/Main.swift");
    expect(f.rebuild).not.toHaveBeenCalled();
    await watch.dispose();
  });

  it("stops and aborts when authorization is lost during a build", async () => {
    vi.useFakeTimers();
    const f = fixture();
    let aborted = false;
    const mark = () => {
      aborted = true;
    };
    f.rebuild.mockImplementationOnce((signal) => abortAware(signal, mark));
    const watch = createNativeSourceWatch(f.deps);
    f.emit("src/Main.swift");
    await vi.advanceTimersByTimeAsync(101);
    f.setAuthorized(false);
    f.emit("src/Other.swift");
    await vi.advanceTimersByTimeAsync(101);
    expect(aborted).toBe(true);
    f.emit("src/Third.swift");
    await vi.advanceTimersByTimeAsync(101);
    expect(f.rebuild).toHaveBeenCalledTimes(1);
    await watch.dispose();
    vi.useRealTimers();
  });

  it("rejects invalid debounce bounds", () => {
    const f = fixture();
    expect(() => createNativeSourceWatch({ ...f.deps, debounceMs: 1 })).toThrowError(
      NativeSourceWatchError,
    );
  });
});
