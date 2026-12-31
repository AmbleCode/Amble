import { expect, test, vi } from "vitest";
import { createNativePreviewLifecycle, type NativePreviewOwnedLaunch } from "./lifecycle.js";
import {
  APP_IDLE_TIMEOUT_MS,
  APP_RELAY_IDLE_TIMEOUT_MS,
} from "../../preview-lifecycle/app-idle/index.js";
import type { NativeBuildDiagnostics } from "@getpaseo/protocol/native-preview-control";

/** A computer whose owner chose two hours for Local previews. */
const TWO_HOURS_LOCAL = () => ({ localMinutes: 120, relayMinutes: 30 }) as const;

test("late reload failure cannot finish a replacement launch timeline and long valid target IDs still launch", async () => {
  let rejectReload!: (error: Error) => void;
  const reload = vi.fn(
    () =>
      new Promise<void>((_resolve, reject) => {
        rejectReload = reject;
      }),
  );
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch: async () => ({ stop: async () => {}, reload }),
  });
  await runtime.start("a".repeat(190));
  const pending = runtime.reload("hot-reload", new AbortController().signal);
  const rejected = expect(pending).rejects.toThrow();
  await runtime.start("replacement");
  rejectReload(new Error("old compile failure"));
  await rejected;
  expect(runtime.snapshot()).toMatchObject({
    targetId: "replacement",
    phase: "launched",
    buildTimeline: { current: { outcome: "succeeded", targetId: "replacement" } },
  });
  await runtime.dispose();
});

test("host timeline retains one prior launch and failed reload preserves the running app", async () => {
  const stop = vi.fn(async () => {}),
    reload = vi.fn(async () => {
      throw new Error("compile error with private text");
    });
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch: async ({ buildStep }) => {
      buildStep({ step: "build", phase: "started" });
      buildStep({ step: "build", phase: "succeeded" });
      return { stop, reload, applyChanges: async () => ({ outcome: "reloaded" }) };
    },
  });
  await runtime.start("flutter");
  const first = runtime.snapshot().buildTimeline;
  expect(first?.current?.outcome).toBe("succeeded");
  await expect(runtime.reload("hot-reload", new AbortController().signal)).rejects.toThrow();
  expect(runtime.snapshot()).toMatchObject({
    phase: "launched",
    buildTimeline: { current: { outcome: "failed" }, previous: { outcome: "succeeded" } },
  });
  expect(stop).not.toHaveBeenCalled();
  expect(JSON.stringify(runtime.snapshot())).not.toContain("private text");
  expect(
    await runtime.applyChanges(
      {
        action: "hot-reload",
        changes: [{ path: "lib/main.dart", type: "update" }],
        truncated: false,
      },
      new AbortController().signal,
    ),
  ).toEqual({ outcome: "reloaded" });
  expect(stop).not.toHaveBeenCalled();
  await runtime.dispose();
  expect(stop).toHaveBeenCalledOnce();
});

test("diagnostics survive phase changes and late or revoked launch snapshots are ignored", async () => {
  const lease = new AbortController();
  const callbacks: Array<(snapshot: NativeBuildDiagnostics) => void> = [];
  const snapshot: NativeBuildDiagnostics = {
    stage: "compiling",
    completedUnits: 1,
    sequence: 1,
    truncated: false,
    issues: [],
  };
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: lease.signal,
    authorize: () => true,
    launch: async ({ buildDiagnostics, phase }) => {
      callbacks.push(buildDiagnostics);
      buildDiagnostics(snapshot);
      phase("installing");
      return { stop: async () => {} };
    },
  });
  await runtime.start("first");
  expect(runtime.snapshot()).toMatchObject({ phase: "launched", buildDiagnostics: snapshot });
  await runtime.start("second");
  callbacks[0]!({ ...snapshot, sequence: 20 });
  expect(runtime.snapshot().buildDiagnostics?.sequence).toBe(1);
  lease.abort();
  callbacks[1]!({ ...snapshot, sequence: 30 });
  expect(runtime.snapshot().buildDiagnostics?.sequence).toBe(1);
  await runtime.dispose();
});

test("unexpected owned runtime loss ends launched status and releases the exact app", async () => {
  const app = new AbortController();
  const stop = vi.fn(async () => {});
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch: async () => ({ leaseSignal: app.signal, stop }),
  });
  await runtime.start("target");
  app.abort();
  await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
  expect(runtime.snapshot()).toMatchObject({ phase: "failed", code: "NATIVE_PREVIEW_FAILED" });
  await runtime.dispose();
});

test("an idle Relay native run stops its exact lease and exposes restart state", async () => {
  vi.useFakeTimers();
  try {
    const stop = vi.fn(async () => {});
    const runtime = createNativePreviewLifecycle({
      projectId: "p",
      inactivityRoute: () => "relay",
      workspaceId: "w",
      leaseSignal: new AbortController().signal,
      authorize: () => true,
      launch: async () => ({ stop }),
    });
    await runtime.start("android-test");
    expect(runtime.snapshot().idleDeadlineAt).toBeDefined();
    await vi.advanceTimersByTimeAsync(APP_RELAY_IDLE_TIMEOUT_MS - 15_000);
    expect(runtime.snapshot().phase).toBe("launched");
    expect(runtime.activity()).toBe(true);
    await vi.advanceTimersByTimeAsync(APP_RELAY_IDLE_TIMEOUT_MS);
    expect(stop).toHaveBeenCalledOnce();
    expect(runtime.snapshot()).toMatchObject({ phase: "stopped", idleStopped: true });
    await runtime.start("android-test");
    expect(runtime.snapshot().phase).toBe("launched");
    await runtime.dispose();
    expect(stop).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("project authorization precedes launch and is checked after asynchronous completion", async () => {
  let allowed = false;
  const result = deferred<NativePreviewOwnedLaunch>();
  const stop = vi.fn(async () => {});
  const launch = vi.fn(() => result.promise);
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => allowed,
    launch,
  });
  await expect(runtime.start("t")).rejects.toMatchObject({ code: "NATIVE_TARGET_DENIED" });
  expect(launch).not.toHaveBeenCalled();
  allowed = true;
  const starting = runtime.start("t");
  const assertion = expect(starting).rejects.toMatchObject({ code: "NATIVE_SESSION_STALE" });
  await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
  allowed = false;
  result.resolve({ stop });
  await assertion;
  expect(stop).toHaveBeenCalledOnce();
  expect(runtime.snapshot().phase).not.toBe("launched");
});

test("switching rejects late results and finishes old cleanup before launching the next target", async () => {
  const first = deferred<NativePreviewOwnedLaunch>();
  const cleanup = deferred<void>();
  const stopped = vi.fn(() => cleanup.promise);
  const secondStop = vi.fn(async () => {});
  const launch = vi.fn(({ targetId }: { targetId: string }) =>
    targetId === "first" ? first.promise : Promise.resolve({ stop: secondStop }),
  );
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch,
  });
  const starting = runtime.start("first");
  const assertion = expect(starting).rejects.toMatchObject({ code: "NATIVE_SESSION_STALE" });
  await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
  const switching = runtime.start("second");
  first.resolve({ stop: stopped });
  await vi.waitFor(() => expect(stopped).toHaveBeenCalledOnce());
  expect(launch).toHaveBeenCalledOnce();
  cleanup.resolve();
  await assertion;
  expect((await switching).targetId).toBe("second");
  expect(runtime.snapshot().phase).toBe("launched");
  await runtime.dispose();
  expect(secondStop).toHaveBeenCalledOnce();
});

test("dispose cancels pending launch and releases a late result without notifying removed listeners", async () => {
  const result = deferred<NativePreviewOwnedLaunch>();
  const stop = vi.fn(async () => {});
  let signal!: AbortSignal;
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch: (input) => {
      signal = input.signal;
      return result.promise;
    },
  });
  const listener = vi.fn();
  runtime.onChanged(listener);
  const starting = runtime.start("t");
  const assertion = expect(starting).rejects.toMatchObject({ code: "NATIVE_SESSION_STALE" });
  await vi.waitFor(() => expect(signal).toBeDefined());
  const disposing = runtime.dispose();
  expect(signal.aborted).toBe(true);
  const observations = listener.mock.calls.length;
  result.resolve({ stop });
  await Promise.all([assertion, disposing]);
  expect(stop).toHaveBeenCalledOnce();
  expect(listener).toHaveBeenCalledTimes(observations);
  await expect(runtime.start("t")).rejects.toMatchObject({ code: "NATIVE_TARGET_DENIED" });
});

test("failed cleanup is retained and concurrent retries share the cleanup barrier", async () => {
  const cleanup = deferred<void>();
  const stop = vi
    .fn()
    .mockRejectedValueOnce(new Error("secret/path"))
    .mockImplementation(() => cleanup.promise);
  const launch = vi.fn(async () => ({ stop }));
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch,
  });
  await runtime.start("t");
  await expect(runtime.stop()).rejects.toMatchObject({ code: "NATIVE_PREVIEW_CLEANUP_FAILED" });
  expect(runtime.snapshot()).toMatchObject({
    phase: "failed",
    code: "NATIVE_PREVIEW_CLEANUP_FAILED",
  });
  const first = runtime.stop();
  const second = runtime.stop();
  await vi.waitFor(() => expect(stop).toHaveBeenCalledTimes(2));
  cleanup.resolve();
  await Promise.all([first, second]);
  expect(stop).toHaveBeenCalledTimes(2);
  expect(runtime.snapshot().phase).toBe("stopped");
});

test("diagnostics never expose the launch exception", async () => {
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch: async () => {
      throw new Error("/private/source secret-token");
    },
  });
  await expect(runtime.start("t")).rejects.toThrow("NATIVE_PREVIEW_FAILED");
  expect(JSON.stringify(runtime.snapshot())).not.toMatch(/private|secret/);
  await runtime.stop();
  expect(runtime.snapshot().phase).toBe("stopped");
});

test("publishes only whitelisted adapter diagnostic codes", async () => {
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch: async () => {
      throw Object.assign(new Error("private source"), { code: "ANDROID_BUILD_FAILED" });
    },
  });
  await expect(runtime.start("t")).rejects.toThrow("NATIVE_PREVIEW_FAILED");
  expect(runtime.snapshot()).toMatchObject({ phase: "failed", code: "ANDROID_BUILD_FAILED" });

  const unknown = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch: async () => {
      throw Object.assign(new Error("secret"), { code: "PRIVATE_INTERNAL_ERROR" });
    },
  });
  await expect(unknown.start("t")).rejects.toThrow("NATIVE_PREVIEW_FAILED");
  expect(unknown.snapshot()).toMatchObject({ phase: "failed", code: "NATIVE_PREVIEW_FAILED" });

  const xctest = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch: async () => {
      throw new Error("IOS_XCTEST_TOOLCHAIN_INVALID");
    },
  });
  await expect(xctest.start("t")).rejects.toThrow("NATIVE_PREVIEW_FAILED");
  expect(xctest.snapshot()).toMatchObject({
    phase: "failed",
    code: "IOS_XCTEST_TOOLCHAIN_INVALID",
  });
});

test("revocation immediately cancels the build and retains a late launch for cleanup", async () => {
  const lease = new AbortController();
  const result = deferred<NativePreviewOwnedLaunch>();
  const stop = vi.fn(async () => {});
  let signal!: AbortSignal;
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: lease.signal,
    authorize: () => true,
    launch: (input) => {
      signal = input.signal;
      return result.promise;
    },
  });
  const starting = runtime.start("t");
  const assertion = expect(starting).rejects.toMatchObject({ code: "NATIVE_SESSION_STALE" });
  await vi.waitFor(() => expect(signal).toBeDefined());
  lease.abort();
  expect(signal.aborted).toBe(true);
  result.resolve({ stop });
  await assertion;
  await runtime.dispose();
  expect(stop).toHaveBeenCalledOnce();
});

test("a preparing observer can cancel without launching or resurrecting the preview", async () => {
  const launch = vi.fn(async () => ({ stop: async () => {} }));
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch,
  });
  let stopping: Promise<void> | undefined;
  runtime.onChanged((state) => {
    if (state.phase === "preparing") stopping = runtime.stop();
  });
  await expect(runtime.start("t")).rejects.toMatchObject({ code: "NATIVE_SESSION_STALE" });
  await stopping;
  expect(launch).not.toHaveBeenCalled();
  expect(runtime.snapshot().phase).toBe("stopped");
});

test.each(["local", "relay", "unknown"] as const)(
  "%s native runs expire at the route-specific deadline through unresolved reconnect",
  async (initialRoute) => {
    vi.useFakeTimers();
    try {
      let route: "local" | "relay" | "unknown" = initialRoute;
      const stop = vi.fn(async () => {});
      const controller = new AbortController();
      const runtime = createNativePreviewLifecycle({
        projectId: "p",
        workspaceId: "w",
        leaseSignal: controller.signal,
        authorize: () => true,
        inactivityRoute: () => route,
        idleSettings: TWO_HOURS_LOCAL,
        launch: async () => ({ stop }),
      });
      await runtime.start("android-test");
      const deadline = runtime.idleDeadline();
      const timeout = initialRoute === "relay" ? APP_RELAY_IDLE_TIMEOUT_MS : APP_IDLE_TIMEOUT_MS;
      expect(deadline).toBe(Date.now() + timeout);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(stop).not.toHaveBeenCalled();
      expect(runtime.idleDeadline()).toBe(deadline);
      route = "unknown";
      expect(runtime.reconcileIdle()).toBe(true);
      expect(runtime.idleDeadline()).toBe(deadline);
      await vi.advanceTimersByTimeAsync(60_000);
      route = "unknown";
      runtime.reconcileIdle();
      expect(runtime.idleDeadline()).toBe(deadline);
      await vi.advanceTimersByTimeAsync(timeout - 11 * 60_000 - 1);
      expect(stop).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(stop).toHaveBeenCalledOnce();
      expect(runtime.snapshot()).toMatchObject({ phase: "stopped", idleStopped: true });
      await runtime.dispose();
      expect(stop).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  },
);

test("a preview that will not shut down does not block the next start", async () => {
  const stuck = vi.fn().mockRejectedValue(new Error("simulator is gone"));
  const fresh = vi.fn(async () => {});
  const launch = vi
    .fn()
    .mockResolvedValueOnce({ stop: stuck })
    .mockResolvedValueOnce({ stop: fresh });
  const runtime = createNativePreviewLifecycle({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    launch,
  });
  await runtime.start("t");
  await expect(runtime.stop()).rejects.toMatchObject({ code: "NATIVE_PREVIEW_CLEANUP_FAILED" });

  await expect(runtime.start("t")).resolves.toMatchObject({ phase: "launched" });
  await runtime.stop();

  expect(fresh).toHaveBeenCalledOnce();
  expect(runtime.snapshot().phase).toBe("stopped");
});
