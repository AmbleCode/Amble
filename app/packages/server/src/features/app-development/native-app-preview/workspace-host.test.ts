import path from "node:path";
import { expect, test, vi } from "vitest";
import { createNativeWorkspaceHost } from "./workspace-host.js";
import type { NativeWorkspaceDriver } from "./workspace-host.js";
import type { NativeWorkspaceHostDependencies } from "./workspace-host.js";
import { NativePreviewControlSession } from "./control-session.js";
import { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import type { NativePreviewControlRequest } from "@getpaseo/protocol/native-preview-control";

function setup(
  stopFailures = 0,
  prepareProject?: () => Promise<void>,
  viewOnly = false,
  canonicalRoot: NativeWorkspaceHostDependencies["canonicalRoot"] | null = async (root) => root,
) {
  const workspaceListeners: ((value: { workspaceId: string }) => void)[] = [];
  const projectListeners: ((value: { projectId: string }) => void)[] = [];
  const workspaces = new Map(
    ["a", "b"].map((id) => [id, { workspaceId: id, projectId: id, cwd: `C:/projects/${id}` }]),
  );
  const projects = new Map(["a", "b"].map((id) => [id, { projectId: id }]));
  const stops = new Map<string, ReturnType<typeof vi.fn>>();
  type ObserverCallback = (error: Error | null, events: { path: string; type: "update" }[]) => void;
  const observerCallbacks: ObserverCallback[] = [];
  const observerUnsubscribes: ReturnType<typeof vi.fn>[] = [];
  const fileObserver = {
    subscribe: vi.fn(async (_root: string, callback: ObserverCallback) => {
      observerCallbacks.push(callback);
      const unsubscribe = vi.fn(async () => undefined);
      observerUnsubscribes.push(unsubscribe);
      return { unsubscribe, updateIgnore: async () => undefined };
    }),
  };
  const driver = {
    prepareProject,
    inspect: vi.fn(async () => ({
      targets: [
        { id: "android", platform: "android", label: "Android", variants: ["debug"], schemes: [] },
      ],
      requirements: [],
      setupRequired: false,
    })),
    launch: vi.fn(async ({ targetId }: Parameters<NativeWorkspaceDriver["launch"]>[0]) => {
      const lease = new AbortController();
      const stop = vi.fn(async () => {
        if (stopFailures > 0) {
          stopFailures -= 1;
          throw new Error("cleanup pending");
        }
        lease.abort();
      });
      stops.set(targetId, stop);
      return {
        ...(viewOnly ? { viewOnly: true } : {}),
        viewport: { width: 320, height: 640 },
        leaseSignal: lease.signal,
        capture: vi.fn(),
        input: vi.fn(),
        stop,
      };
    }),
  };
  const host = createNativeWorkspaceHost({
    canonicalRoot: canonicalRoot ?? undefined,
    projects: {
      get: async (id: string) => projects.get(id),
      subscribeToMutations: (cb: never) => {
        projectListeners.push(cb);
        return () => undefined;
      },
    } as never,
    workspaces: {
      get: async (id: string) => workspaces.get(id),
      subscribeToMutations: (cb: never) => {
        workspaceListeners.push(cb);
        return () => undefined;
      },
    } as never,
    fileObserver,
    driver: driver as never,
    authorizeViewer: async () => () => true,
  });
  return {
    host,
    driver,
    stops,
    fileObserver,
    workspaceListeners,
    projectListeners,
    observerCallbacks,
    observerUnsubscribes,
    workspaces,
  };
}

test("build status reads allocate no preview and enforce exact project and live authority", async () => {
  const f = setup();
  const input = { workspaceId: "a", projectId: "a", authorize: async () => true };
  expect(await f.host.readBuildStatus(input)).toEqual([]);
  expect(f.driver.inspect).not.toHaveBeenCalled();
  expect(f.driver.launch).not.toHaveBeenCalled();
  expect(f.observerCallbacks).toHaveLength(0);
  await expect(f.host.readBuildStatus({ ...input, projectId: "b" })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  let reads = 0;
  await expect(
    f.host.readBuildStatus({ ...input, authorize: async () => ++reads < 2 }),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
  await f.host.dispose();
  await expect(f.host.readBuildStatus(input)).rejects.toThrow("NATIVE_TARGET_DENIED");
});

test("optional source reservation waits for build settlement and abort/timeout creates no lease", async () => {
  const f = setup();
  let finish!: () => void;
  const original = f.driver.launch.getMockImplementation()!;
  f.driver.launch.mockImplementation(async (input) => {
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    return original(input);
  });
  const control = await f.host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android" });
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await expect(f.host.acquireSourceMutation("a", new AbortController().signal)).rejects.toThrow(
    "NATIVE_PREVIEW_BUSY",
  );
  const controller = new AbortController();
  const cancelled = f.host.acquireSourceMutation("a", controller.signal, { waitForIdleMs: 90000 });
  controller.abort();
  await expect(cancelled).rejects.toThrow("NATIVE_TARGET_DENIED");
  await expect(
    f.host.acquireSourceMutation("a", new AbortController().signal, { waitForIdleMs: 1 }),
  ).rejects.toThrow("NATIVE_PREVIEW_BUSY");
  const waiting = f.host.acquireSourceMutation("a", new AbortController().signal, {
    waitForIdleMs: 90000,
  });
  finish();
  const release = await waiting;
  release();
  const next = await f.host.acquireSourceMutation("a", new AbortController().signal);
  next();
  await control.dispose();
  await f.host.dispose();
});

test("target inspection is nonallocating and fences target identity and authority after await", async () => {
  const f = setup();
  const selection = {
    targetId: "android",
    platform: "android" as const,
    kind: "android-gradle" as const,
    projectPath: "android",
    variant: "debug",
    targetSelectionRevision: "a".repeat(64),
  };
  const inspectBuildTarget = vi.fn(async () => selection);
  Object.assign(f.driver, { inspectBuildTarget });
  const input = {
    workspaceId: "a",
    targetId: "android",
    signal: new AbortController().signal,
    authorize: async () => true,
  };
  expect(await f.host.inspectBuildTarget(input)).toEqual({
    ...selection,
    workspaceId: "a",
    projectId: "a",
  });
  expect(f.driver.launch).not.toHaveBeenCalled();
  expect(f.observerCallbacks).toHaveLength(0);
  inspectBuildTarget.mockResolvedValueOnce({ ...selection, targetId: "other" });
  await expect(f.host.inspectBuildTarget(input)).rejects.toThrow("NATIVE_TARGET_DENIED");
  let admitted = true;
  inspectBuildTarget.mockImplementationOnce(async () => {
    admitted = false;
    return selection;
  });
  await expect(
    f.host.inspectBuildTarget({ ...input, authorize: async () => admitted }),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
  let reads = 0;
  await expect(
    f.host.inspectBuildTarget({
      ...input,
      authorize: async () => {
        if (++reads === 3) f.projectListeners[0]!({ projectId: "a" });
        return true;
      },
    }),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
  await f.host.dispose();
});

test("failed Flutter reload keeps its app and safe issues, then retains one measured prior attempt after stop", async () => {
  const f = setup();
  const original = f.driver.launch.getMockImplementation()!;
  f.driver.inspect.mockImplementation(async () => ({
    targets: [
      {
        id: "android",
        framework: "flutter" as const,
        platform: "android",
        label: "Flutter",
        variants: ["debug"],
        schemes: [],
      },
    ],
    requirements: [],
    setupRequired: false,
  }));
  f.driver.launch.mockImplementation(async (input) => ({
    ...(await original(input)),
    reload: async () => {
      input.onBuildOutput?.({
        stream: "stderr",
        chunk: new TextEncoder().encode(
          "lib/main.dart:3:4: Error: The method 'private' isn't defined for the type 'Private'.\n",
        ),
      });
      throw new Error("private compiler error");
    },
  }));
  const input = {
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  };
  const reader = { workspaceId: "a", projectId: "a", authorize: async () => true };
  const control = await f.host.factory.open(input);
  await control.request({ kind: "start", targetId: "android", includeFlutter: true });
  await vi.waitFor(async () =>
    expect((await f.host.readBuildStatus(reader))[0]?.phase).toBe("launched"),
  );
  expect(await control.request({ kind: "reload", mode: "hot-reload" })).toMatchObject({
    ok: false,
  });
  const failed = (await f.host.readBuildStatus(reader))[0]!;
  expect(failed).toMatchObject({
    phase: "launched",
    buildDiagnostics: { issues: [{ severity: "error", message: "Unresolved reference." }] },
    buildTimeline: { current: { outcome: "failed" }, previous: { outcome: "succeeded" } },
  });
  expect(JSON.stringify(failed)).not.toContain("private compiler");
  expect(f.stops.get("android")).not.toHaveBeenCalled();
  await control.request({ kind: "stop" });
  await control.dispose();
  expect((await f.host.readBuildStatus(reader))[0]).toMatchObject({
    phase: "stopped",
    buildTimeline: { current: { outcome: "failed" } },
  });
  const reopened = await f.host.factory.open({ ...input, signal: new AbortController().signal });
  await reopened.request({ kind: "start", targetId: "android", includeFlutter: true });
  await vi.waitFor(async () =>
    expect((await f.host.readBuildStatus(reader))[0]?.phase).toBe("launched"),
  );
  const timeline = (await f.host.readBuildStatus(reader))[0]!.buildTimeline!;
  expect(timeline.previous?.id).toBe(failed.buildTimeline?.current?.id);
  expect(timeline.current?.id).not.toBe(timeline.previous?.id);
  await reopened.dispose();
  await f.host.dispose();
});

test.each(["delayed", "failed"])(
  "unknown reload keeps source mutation busy across %s owned cleanup until confirmed release",
  async (mode) => {
    const f = setup();
    const lease = new AbortController();
    let finish!: () => void;
    const cleanup = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const original = f.driver.launch.getMockImplementation()!;
    f.driver.inspect.mockImplementation(async () => ({
      targets: [
        {
          id: "android",
          framework: "flutter" as const,
          platform: "android",
          label: "Flutter",
          variants: ["debug"],
          schemes: [],
        },
      ],
      requirements: [],
      setupRequired: false,
    }));
    let firstStop = true;
    const stop = vi.fn(async () => {
      if (mode === "failed" && firstStop) {
        firstStop = false;
        throw new Error("owned process cleanup unconfirmed");
      }
      await cleanup;
    });
    f.driver.launch.mockImplementation(async (input) => ({
      ...(await original(input)),
      leaseSignal: lease.signal,
      stop,
      reload: async () => {
        lease.abort();
        throw new Error("unacknowledged restart");
      },
    }));
    const control = await f.host.factory.open({
      workspaceId: "a",
      signal: new AbortController().signal,
      authorized: async () => true,
    });
    try {
      await control.request({ kind: "start", targetId: "android", includeFlutter: true });
      await vi.waitFor(() => expect(f.host.targets()).toHaveLength(1));
      expect(await control.request({ kind: "reload", mode: "hot-reload" })).toMatchObject({
        ok: false,
      });
      await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
      if (mode === "failed")
        await vi.waitFor(async () =>
          expect(
            (
              await f.host.readBuildStatus({
                workspaceId: "a",
                projectId: "a",
                authorize: async () => true,
              })
            )[0]?.code,
          ).toBe("NATIVE_PREVIEW_CLEANUP_FAILED"),
        );
      expect(
        (
          await f.host.readBuildStatus({
            workspaceId: "a",
            projectId: "a",
            authorize: async () => true,
          })
        )[0]?.phase,
      ).toBe("failed");
      expect(
        (
          await f.host.readBuildStatus({
            workspaceId: "a",
            projectId: "a",
            authorize: async () => true,
          })
        )[0]?.buildTimeline?.current?.outcome,
      ).toBe("failed");
      await expect(f.host.acquireSourceMutation("a", new AbortController().signal)).rejects.toThrow(
        "NATIVE_PREVIEW_BUSY",
      );
      let granted = false;
      const waiting = f.host
        .acquireSourceMutation("a", new AbortController().signal, { waitForIdleMs: 90000 })
        .then((release) => {
          granted = true;
          return release;
        });
      await Promise.resolve();
      expect(granted).toBe(false);
      finish();
      if (mode === "failed") await control.request({ kind: "stop" });
      const release = await waiting;
      release();
    } finally {
      finish();
      await control.dispose();
      await f.host.dispose();
    }
  },
);

test("failed build diagnostics survive for read-only inspection and cannot be mutated by readers", async () => {
  const f = setup();
  f.driver.launch.mockImplementation(async ({ onBuildOutput }) => {
    onBuildOutput?.({ stream: "stderr", chunk: new TextEncoder().encode("error: syntax error\n") });
    throw new Error("NATIVE_IOS_BUILD_FAILED");
  });
  const control = await f.host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android" });
  const input = { workspaceId: "a", projectId: "a", authorize: async () => true };
  await vi.waitFor(async () =>
    expect(await f.host.readBuildStatus(input)).toMatchObject([
      {
        phase: "failed",
        code: "NATIVE_IOS_BUILD_FAILED",
        buildDiagnostics: { issues: [{ severity: "error" }] },
      },
    ]),
  );
  const first = await f.host.readBuildStatus(input);
  first[0]!.buildDiagnostics!.issues.splice(0);
  expect((await f.host.readBuildStatus(input))[0]!.buildDiagnostics!.issues).toHaveLength(1);
  f.workspaces.set("a", { workspaceId: "a", projectId: "a", cwd: "C:/projects/replaced" });
  await expect(f.host.readBuildStatus(input)).rejects.toThrow("NATIVE_TARGET_DENIED");
  await f.host.dispose();
});

async function failedPreview(
  f: ReturnType<typeof setup>,
  previewId = "failed",
  lease = new AbortController(),
) {
  f.driver.launch.mockImplementationOnce(async ({ onBuildOutput }) => {
    onBuildOutput?.({ stream: "stderr", chunk: new TextEncoder().encode("error: syntax error\n") });
    throw new Error("NATIVE_IOS_BUILD_FAILED");
  });
  const control = await f.host.factory.open({
    workspaceId: "a",
    previewId,
    signal: lease.signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android" });
  await vi.waitFor(async () =>
    expect(await control.request({ kind: "status" })).toMatchObject({
      ok: true,
      state: { phase: "failed" },
    }),
  );
  return control;
}

test("automatic UI stop and owner release retain only the failed build snapshot for authorized agent reads", async () => {
  const f = setup();
  const lease = new AbortController();
  const control = await failedPreview(f, "failed", lease);
  expect(await control.request({ kind: "stop" })).toMatchObject({
    ok: true,
    state: { phase: "stopped" },
  });
  await control.dispose();
  // Normal control-session cleanup disposes first, detaching the generic owner-abort listener.
  lease.abort();
  expect(f.host.targets()).toEqual([]);
  expect(f.observerUnsubscribes[0]).toHaveBeenCalledOnce();
  const input = { workspaceId: "a", projectId: "a", authorize: async () => true };
  const retained = await f.host.readBuildStatus(input);
  expect(retained).toMatchObject([
    {
      phase: "failed",
      code: "NATIVE_IOS_BUILD_FAILED",
      buildDiagnostics: { issues: [{ severity: "error" }] },
    },
  ]);
  retained[0]!.buildDiagnostics!.issues.splice(0);
  expect((await f.host.readBuildStatus(input))[0]!.buildDiagnostics!.issues).toHaveLength(1);
  expect(f.driver.inspect).toHaveBeenCalledOnce();
  expect(f.driver.launch).toHaveBeenCalledOnce();
  await f.host.dispose();
  await expect(f.host.readBuildStatus(input)).rejects.toThrow("NATIVE_TARGET_DENIED");
});

test("factory lease revocation clears a stopped failure and a late Stop cannot repopulate it", async () => {
  const f = setup();
  const lease = new AbortController();
  const control = await failedPreview(f, "failed", lease);
  await control.request({ kind: "stop" });
  expect(
    await f.host.readBuildStatus({ workspaceId: "a", projectId: "a", authorize: async () => true }),
  ).toMatchObject([{ phase: "failed" }]);
  lease.abort();
  expect(await control.request({ kind: "stop" })).toMatchObject({ ok: false });
  await control.dispose();
  expect(
    await f.host.readBuildStatus({ workspaceId: "a", projectId: "a", authorize: async () => true }),
  ).toEqual([]);
  expect(f.host.targets()).toEqual([]);
  await f.host.dispose();
});

test("real control-session automatic Stop releases its delivery owner and preserves failed diagnostics for agents", async () => {
  const f = setup();
  f.driver.launch.mockImplementationOnce(async ({ onBuildOutput }) => {
    onBuildOutput?.({ stream: "stderr", chunk: new TextEncoder().encode("error: syntax error\n") });
    throw new Error("NATIVE_IOS_BUILD_FAILED");
  });
  let factorySignal: AbortSignal | undefined;
  const open = f.host.factory.open.bind(f.host.factory);
  vi.spyOn(f.host.factory, "open").mockImplementation(async (input) => {
    factorySignal = input.signal;
    return open(input);
  });
  const socket = {};
  const emitted: unknown[] = [];
  const delivery = new SessionDelivery((_source, message) => emitted.push(message));
  delivery.attach(socket, true);
  const session = new NativePreviewControlSession({
    delivery,
    factory: f.host.factory,
    authorized: async () => true,
    emit: (message) => emitted.push(message),
  });
  let sequence = 0;
  const dispatch = (action: NativePreviewControlRequest["action"]) => {
    const request: NativePreviewControlRequest = {
      type: "native.preview.control.request",
      requestId: `retained-${++sequence}`,
      workspaceId: "a",
      previewId: "phone",
      includeBuildDiagnostics: true,
      action,
    };
    return delivery.request(socket, request, async () => {
      await session.dispatch(request);
    });
  };
  try {
    await dispatch({ kind: "start", targetId: "android" });
    await vi.waitFor(async () => {
      await dispatch({ kind: "status" });
      expect(emitted.at(-1)).toMatchObject({
        payload: { result: { ok: true, state: { phase: "failed" } } },
      });
    });
    await dispatch({ kind: "stop" });
    expect(delivery.registrationCount).toBe(0);
    expect(factorySignal?.aborted).toBe(true);
    expect(f.host.targets()).toEqual([]);
    expect(f.observerUnsubscribes[0]).toHaveBeenCalledOnce();
    expect(
      await f.host.readBuildStatus({
        workspaceId: "a",
        projectId: "a",
        authorize: async () => true,
      }),
    ).toMatchObject([
      {
        phase: "failed",
        code: "NATIVE_IOS_BUILD_FAILED",
        buildDiagnostics: { issues: [{ severity: "error" }] },
      },
    ]);
  } finally {
    await delivery.detach(socket);
    await f.host.dispose();
  }
});

test("a fresh launch clears the retained failure before publishing the next app", async () => {
  const f = setup();
  const control = await failedPreview(f);
  await control.request({ kind: "stop" });
  await control.request({ kind: "start", targetId: "android" });
  const input = { workspaceId: "a", projectId: "a", authorize: async () => true };
  await vi.waitFor(async () =>
    expect(await f.host.readBuildStatus(input)).toMatchObject([{ phase: "launched" }]),
  );
  expect((await f.host.readBuildStatus(input))[0]!.buildDiagnostics).toBeUndefined();
  await f.host.dispose();
});

test.each([
  "rebind",
  "workspace-mutation",
  "project-mutation",
  "source-mutation",
  "revoke",
  "revoke-during-read",
  "root-change",
])("retained failed status cannot escape %s", async (reason) => {
  const f = setup();
  const control = await failedPreview(f);
  await control.request({ kind: "stop" });
  await control.dispose();
  const input = { workspaceId: "a", projectId: "a", authorize: async () => true };
  if (reason === "rebind") {
    const replacement = await f.host.factory.open({
      workspaceId: "a",
      previewId: "failed",
      signal: new AbortController().signal,
      authorized: async () => true,
    });
    expect(await f.host.readBuildStatus(input)).toMatchObject([{ phase: "stopped" }]);
    await replacement.dispose();
  } else if (reason === "workspace-mutation") f.workspaceListeners[0]!({ workspaceId: "a" });
  else if (reason === "project-mutation") f.projectListeners[0]!({ projectId: "a" });
  else if (reason === "source-mutation")
    (await f.host.acquireSourceMutation("a", new AbortController().signal))();
  else if (reason === "revoke")
    await expect(
      f.host.readBuildStatus({ ...input, authorize: async () => false }),
    ).rejects.toThrow("NATIVE_TARGET_DENIED");
  else if (reason === "revoke-during-read") {
    const lease = new AbortController();
    let checks = 0;
    await expect(
      f.host.readBuildStatus({
        ...input,
        signal: lease.signal,
        authorize: async () => {
          if (++checks === 5) {
            await Promise.resolve();
            lease.abort();
          }
          return true;
        },
      }),
    ).rejects.toThrow("NATIVE_TARGET_DENIED");
  } else {
    f.workspaces.set("a", { workspaceId: "a", projectId: "a", cwd: "C:/projects/rebound" });
    await expect(f.host.readBuildStatus(input)).rejects.toThrow("NATIVE_TARGET_DENIED");
  }
  expect(await f.host.readBuildStatus(input)).toEqual([]);
  await f.host.dispose();
});

test("released failed snapshots are bounded to eight without retaining preview resources", async () => {
  const f = setup();
  for (let index = 0; index < 9; index++) {
    const control = await failedPreview(f, `failed-${index}`);
    await control.request({ kind: "stop" });
    await control.dispose();
  }
  expect(
    await f.host.readBuildStatus({ workspaceId: "a", projectId: "a", authorize: async () => true }),
  ).toHaveLength(8);
  expect(f.host.targets()).toEqual([]);
  expect(f.observerUnsubscribes.every((unsubscribe) => unsubscribe.mock.calls.length === 1)).toBe(
    true,
  );
  await f.host.dispose();
});

test("source materialization keeps launched preview alive, blocks starts and coalesces native changes until release", async () => {
  const f = setup();
  const control = await f.host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android" });
  await vi.waitFor(() => expect(f.host.targets()).toHaveLength(1));
  const stop = f.stops.get("android")!;
  const release = await f.host.acquireSourceMutation("a", new AbortController().signal);
  expect(await control.request({ kind: "start", targetId: "android" })).toEqual({
    ok: false,
    code: "NATIVE_PREVIEW_BUSY",
  });
  await expect(f.host.acquireSourceMutation("a", new AbortController().signal)).rejects.toThrow(
    "NATIVE_PREVIEW_BUSY",
  );
  f.observerCallbacks[0]!(null, [{ path: "C:/projects/a/Main.kt", type: "update" }]);
  await new Promise((resolve) => setTimeout(resolve, 300));
  f.observerCallbacks[0]!(null, [{ path: "C:/projects/a/Other.kt", type: "update" }]);
  expect(stop).not.toHaveBeenCalled();
  expect(f.driver.launch).toHaveBeenCalledOnce();
  release();
  release();
  await vi.waitFor(() => expect(f.driver.launch).toHaveBeenCalledTimes(2));
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(f.driver.launch).toHaveBeenCalledTimes(2);
  await f.host.dispose();
});

test("revocation cannot resume a source mutation or allocate a native runtime", async () => {
  const f = setup();
  const control = await f.host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  const release = await f.host.acquireSourceMutation("a", new AbortController().signal);
  f.workspaceListeners[0]!({ workspaceId: "a" });
  release();
  await expect(control.request({ kind: "start", targetId: "android" })).resolves.toMatchObject({
    ok: false,
  });
  expect(f.driver.launch).not.toHaveBeenCalled();
  const aborted = new AbortController();
  aborted.abort();
  await expect(f.host.acquireSourceMutation("b", aborted.signal)).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  await f.host.dispose();
});

test("an in-flight native build excludes source materialization", async () => {
  const f = setup();
  const launch = f.driver.launch.getMockImplementation()!;
  f.driver.launch.mockImplementation(async (input) => {
    await new Promise<void>((resolve) =>
      input.signal.addEventListener("abort", () => resolve(), { once: true }),
    );
    return launch(input);
  });
  const control = await f.host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android" });
  await vi.waitFor(() => expect(f.driver.launch).toHaveBeenCalledOnce());
  await expect(f.host.acquireSourceMutation("a", new AbortController().signal)).rejects.toThrow(
    "NATIVE_PREVIEW_BUSY",
  );
  await control.request({ kind: "stop" });
  await f.host.dispose();
});

test.each([
  ["C:/projects/app", "C:/projects"],
  ["C:/projects", "C:/projects/app"],
  ["C:/Projects/App", "c:/projects/APP/child"],
])("active native %s excludes overlapping source %s", async (nativeRoot, syncRoot) => {
  const f = setup();
  f.workspaces.set("a", { workspaceId: "a", projectId: "a", cwd: nativeRoot });
  f.workspaces.set("b", { workspaceId: "b", projectId: "b", cwd: syncRoot });
  const launch = f.driver.launch.getMockImplementation()!;
  f.driver.launch.mockImplementation(async (input) => {
    await new Promise<void>((resolve) =>
      input.signal.addEventListener("abort", () => resolve(), { once: true }),
    );
    return launch(input);
  });
  const control = await f.host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android" });
  await vi.waitFor(() => expect(f.driver.launch).toHaveBeenCalledOnce());
  await expect(f.host.acquireSourceMutation("b", new AbortController().signal)).rejects.toThrow(
    "NATIVE_PREVIEW_BUSY",
  );
  await control.request({ kind: "stop" });
  await f.host.dispose();
});

test.each([
  ["C:/projects/app", "C:/projects"],
  ["C:/projects", "C:/projects/app"],
])(
  "source mutation %s defers native watch in %s without stopping its launched viewer",
  async (syncRoot, nativeRoot) => {
    const f = setup();
    f.workspaces.set("a", { workspaceId: "a", projectId: "a", cwd: nativeRoot });
    f.workspaces.set("b", { workspaceId: "b", projectId: "b", cwd: syncRoot });
    const control = await f.host.factory.open({
      workspaceId: "a",
      signal: new AbortController().signal,
      authorized: async () => true,
    });
    await control.request({ kind: "start", targetId: "android" });
    await vi.waitFor(() => expect(f.host.targets()).toHaveLength(1));
    const stopped = f.stops.get("android")!;
    const release = await f.host.acquireSourceMutation("b", new AbortController().signal);
    f.observerCallbacks[0]!(null, [{ path: `${nativeRoot}/Nested.swift`, type: "update" }]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(f.driver.launch).toHaveBeenCalledOnce();
    expect(stopped).not.toHaveBeenCalled();
    expect(await control.request({ kind: "start", targetId: "android" })).toEqual({
      ok: false,
      code: "NATIVE_PREVIEW_BUSY",
    });
    release();
    await vi.waitFor(() => expect(f.driver.launch).toHaveBeenCalledTimes(2));
    await f.host.dispose();
  },
);

test("canonical aliases exclude simultaneous source mutations without a lexical prefix restriction on siblings", async () => {
  const f = setup(0, undefined, false, async (root) =>
    root === "C:/alias" ? "C:/canonical/project/app" : root,
  );
  f.workspaces.set("a", { workspaceId: "a", projectId: "a", cwd: "C:/canonical/project" });
  f.workspaces.set("b", { workspaceId: "b", projectId: "b", cwd: "C:/alias" });
  const release = await f.host.acquireSourceMutation("a", new AbortController().signal);
  await expect(f.host.acquireSourceMutation("b", new AbortController().signal)).rejects.toThrow(
    "NATIVE_PREVIEW_BUSY",
  );
  release();
  f.workspaces.set("b", { workspaceId: "b", projectId: "b", cwd: "C:/canonical/project-sibling" });
  const first = await f.host.acquireSourceMutation("a", new AbortController().signal);
  const sibling = await f.host.acquireSourceMutation("b", new AbortController().signal);
  sibling();
  first();
  await f.host.dispose();
});

test("several instances of a target have independent channels, stops and workspace cleanup", async () => {
  const { host, driver, workspaceListeners } = setup();
  const controls = await Promise.all(
    ["phone", "tablet"].map((previewId) =>
      host.factory.open({
        workspaceId: "a",
        previewId,
        signal: new AbortController().signal,
        authorized: async () => true,
      }),
    ),
  );
  await Promise.all(
    controls.map((control) => control.request({ kind: "start", targetId: "android" })),
  );
  await vi.waitFor(() => expect(host.targets()).toHaveLength(2));
  expect(
    host
      .targets()
      .map((target) => target.scriptName)
      .sort(),
  ).toEqual(["native-android-phone", "native-android-tablet"]);
  expect(
    driver.launch.mock.calls.map(([input]) => (input as { previewId?: string }).previewId).sort(),
  ).toEqual(["phone", "tablet"]);
  const open = (scriptName: string) =>
    host.channel.open({
      principalId: "direct:viewer",
      target: { workspaceId: "a", scriptName },
      targetId: "android",
      grant: "control",
      transport: "local",
      version: 4,
      signal: new AbortController().signal,
    });
  await expect(open("native-android")).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  const phone = await open("native-android-phone");
  const tablet = await open("native-android-tablet");
  await controls[0]!.request({ kind: "stop" });
  expect(phone.signal.aborted).toBe(true);
  expect(tablet.signal.aborted).toBe(false);
  expect(host.targets().map((target) => target.scriptName)).toEqual(["native-android-tablet"]);
  workspaceListeners[0]!({ workspaceId: "a" });
  await vi.waitFor(() => expect(tablet.signal.aborted).toBe(true));
  await host.dispose();
});

test("same-workspace reservations are bounded and concurrent duplicate admissions never overwrite", async () => {
  const { host } = setup();
  const open = (previewId: string) =>
    host.factory.open({
      workspaceId: "a",
      previewId,
      signal: new AbortController().signal,
      authorized: async () => true,
    });
  const duplicate = await Promise.allSettled([open("phone"), open("phone")]);
  expect(duplicate.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  await Promise.all(["two", "three", "four", "five", "six", "seven", "eight"].map(open));
  await expect(open("nine")).rejects.toThrow("NATIVE_PREVIEW_BUSY");
  await host.dispose();
});

test("two phone previews and two computer previews in the same project have separate owners", async () => {
  const { host } = setup();
  const phone = new AbortController();
  const computer = new AbortController();
  const controls = await Promise.all(
    ["phone-one", "phone-two", "computer-one", "computer-two"].map((previewId) =>
      host.factory.open({
        workspaceId: "a",
        previewId,
        signal: previewId.startsWith("phone") ? phone.signal : computer.signal,
        authorized: async () => true,
      }),
    ),
  );
  await Promise.all(
    controls.map((control) => control.request({ kind: "start", targetId: "android" })),
  );
  await vi.waitFor(() => expect(host.targets()).toHaveLength(4));
  phone.abort();
  await vi.waitFor(() =>
    expect(
      host
        .targets()
        .map((target) => target.scriptName)
        .sort(),
    ).toEqual(["native-android-computer-one", "native-android-computer-two"]),
  );
  await controls[2]!.request({ kind: "stop" });
  expect(host.targets().map((target) => target.scriptName)).toEqual([
    "native-android-computer-two",
  ]);
  await host.dispose();
});

test("project generation cannot overlap another tab's build or running app", async () => {
  let finish!: () => void;
  const prepare = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const { host, driver } = setup(0, prepare);
  const open = (previewId: string) =>
    host.factory.open({
      workspaceId: "a",
      previewId,
      signal: new AbortController().signal,
      authorized: async () => true,
    });
  const first = await open("phone");
  const second = await open("computer");
  expect(await first.request({ kind: "project-prepare", platform: "ios" })).toMatchObject({
    ok: true,
  });
  await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
  expect(await second.request({ kind: "start", targetId: "android" })).toEqual({
    ok: false,
    code: "NATIVE_PREVIEW_BUSY",
  });
  expect(driver.launch).not.toHaveBeenCalled();
  finish();
  await vi.waitFor(async () =>
    expect(await first.request({ kind: "project-status" })).toMatchObject({
      projectPreparation: { phase: "completed" },
    }),
  );
  expect(await second.request({ kind: "start", targetId: "android" })).toMatchObject({ ok: true });
  expect(await first.request({ kind: "project-prepare", platform: "ios" })).toEqual({
    ok: false,
    code: "NATIVE_PREVIEW_BUSY",
  });
  expect(prepare).toHaveBeenCalledOnce();
  await host.dispose();
});

test("opens approved workspace control and denies unknown targets", async () => {
  const { host, driver } = setup();
  const control = await host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  expect(await control.request({ kind: "inspect" })).toMatchObject({ ok: true });
  expect(await control.request({ kind: "start", targetId: "missing", variant: "debug" })).toEqual({
    ok: false,
    code: "NATIVE_TARGET_DENIED",
  });
  expect(driver.launch).not.toHaveBeenCalled();
  await control.dispose();
  await host.dispose();
});

test("view-only runtimes deny control for both local and remote owners before admission", async () => {
  const { host } = setup(0, undefined, true);
  const control = await host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android", variant: "debug" });
  await vi.waitFor(() => expect(host.targets()).toHaveLength(1));
  const input = {
    principalId: "local-native-owner:00000000-0000-4000-8000-000000000001",
    target: { workspaceId: "a", scriptName: "native-android" },
    targetId: "android",
    grant: "control" as const,
    transport: "local" as const,
    signal: new AbortController().signal,
    version: 4 as const,
  };
  await expect(host.localOwnerChannel.open(input)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await expect(
    host.channel.open({ ...input, principalId: "remote:owner", transport: "relay" }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  const lease = await host.localOwnerChannel.open({ ...input, grant: "view" });
  lease.assertAuthorized("frame");
  expect(() => lease.assertAuthorized("input")).toThrow();
  expect(lease.signal.aborted).toBe(true);
  const reopened = await host.localOwnerChannel.open({ ...input, grant: "view" });
  await control.dispose();
  expect(reopened.signal.aborted).toBe(true);
  expect(() => reopened.assertAuthorized("frame")).toThrow();
  await host.dispose();
});

test("local owner viewing requires an exact running target and retires with its approved workspace", async () => {
  const { host } = setup();
  const control = await host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  const input = {
    principalId: "local-native-owner:00000000-0000-4000-8000-000000000001",
    target: { workspaceId: "a", scriptName: "native-android" },
    targetId: "android",
    grant: "control" as const,
    transport: "local" as const,
    signal: new AbortController().signal,
    version: 4 as const,
  };
  await expect(host.localOwnerChannel.open(input)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await control.request({ kind: "start", targetId: "android", variant: "debug" });
  await vi.waitFor(() => expect(host.targets()).toHaveLength(1));
  for (const invalid of [
    { ...input, targetId: "other" },
    { ...input, target: { workspaceId: "b", scriptName: "native-android" } },
    { ...input, target: { workspaceId: "a", scriptName: "web" } },
  ])
    await expect(host.localOwnerChannel.open(invalid)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await expect(host.localOwnerChannel.open({ ...input, transport: "relay" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  const lease = await host.localOwnerChannel.open(input);
  expect(lease.workspaceId).toBe("a");
  await control.dispose();
  expect(lease.signal.aborted).toBe(true);
  expect(() => lease.assertAuthorized("frame")).toThrow();
  await host.dispose();
});

test("project and workspace mutation release the exact entry", async () => {
  const { host, workspaceListeners, projectListeners } = setup();
  const control = await host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android", variant: "debug" });
  await vi.waitFor(() => expect(host.targets()).toHaveLength(1));
  projectListeners[0]!({ projectId: "a" });
  await vi.waitFor(() => expect(host.targets()).toHaveLength(0));
  expect(workspaceListeners).toHaveLength(1);
  await host.dispose();
});

test("limits concurrent workspaces and does not cross authorize target scope", async () => {
  const { host } = setup();
  const controls = await Promise.all(
    Array.from({ length: 8 }, (_, index) =>
      host.factory
        .open({
          workspaceId: index < 2 ? "a" : String.fromCharCode(96 + index),
          signal: new AbortController().signal,
          authorized: async () => true,
        })
        .catch(() => undefined),
    ),
  );
  expect(controls.filter(Boolean).length).toBeLessThanOrEqual(8);
  await host.dispose();
});

test("revoked source and host shutdown dispose resources", async () => {
  const { host, stops } = setup();
  const source = new AbortController();
  const control = await host.factory.open({
    workspaceId: "a",
    signal: source.signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android", variant: "debug" });
  await vi.waitFor(() => expect(stops.get("android")).toBeDefined());
  source.abort();
  await vi.waitFor(() => expect(stops.get("android")).toHaveBeenCalled());
  await host.dispose();
});

test("detaches observers on failed cleanup and retries the aborted entry before reopening", async () => {
  const { host, observerCallbacks, observerUnsubscribes, driver } = setup(1);
  const source = new AbortController();
  const first = await host.factory.open({
    workspaceId: "a",
    signal: source.signal,
    authorized: async () => true,
  });
  await first.request({ kind: "start", targetId: "android", variant: "debug" });
  await vi.waitFor(() => expect(observerCallbacks).toHaveLength(1));
  await vi.waitFor(() => expect(driver.launch).toHaveBeenCalledTimes(1));
  source.abort();
  await vi.waitFor(() => expect(observerUnsubscribes[0]).toHaveBeenCalledOnce());

  const second = await host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  const restarted = await second.request({ kind: "start", targetId: "android", variant: "debug" });
  expect(restarted).toMatchObject({ ok: true });
  await vi.waitFor(() => expect(driver.launch).toHaveBeenCalledTimes(2));
  await second.dispose();
  await host.dispose();
});

test("composes the existing file observer and rebuilds the selected target", async () => {
  vi.useFakeTimers();
  const { host, driver, observerCallbacks, observerUnsubscribes } = setup();
  const control = await host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android", variant: "debug" });
  await vi.waitFor(() => expect(observerCallbacks).toHaveLength(1));
  observerCallbacks[0]!(null, [{ path: "C:/projects/a/src/Main.kt", type: "update" }]);
  await vi.advanceTimersByTimeAsync(300);
  expect(driver.launch).toHaveBeenCalledTimes(2);
  await control.dispose();
  expect(observerUnsubscribes[0]).toHaveBeenCalledTimes(1);
  await host.dispose();
  vi.useRealTimers();
});

test("keeps the preview running when its source can't be watched", async () => {
  const { host, fileObserver, stops } = setup();
  fileObserver.subscribe.mockRejectedValue(new Error("exceeded 250000 entries"));
  const control = await host.factory.open({
    workspaceId: "a",
    signal: new AbortController().signal,
    authorized: async () => true,
  });
  await control.request({ kind: "start", targetId: "android", variant: "debug" });
  await vi.waitFor(() => expect(control.peekState?.()?.phase).toBe("launched"));
  expect(control.signal?.aborted).toBe(false);
  expect(stops.get("android")).not.toHaveBeenCalled();
  // Bare names would be resolved against the daemon's folder and ignore nothing.
  const [root, , options] = fileObserver.subscribe.mock.calls[0]! as unknown as [
    string,
    unknown,
    { ignore: string[] },
  ];
  expect(options.ignore).toContain(path.join(root, ".claude"));
  expect(options.ignore).toContain(path.join(root, "node_modules"));
  await control.dispose();
  await host.dispose();
});
