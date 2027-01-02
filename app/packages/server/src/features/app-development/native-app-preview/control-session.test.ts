import { expect, test, vi } from "vitest";
import { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import { NativePreviewControlSession } from "./control-session.js";
import { createNativeWorkspaceHost } from "./workspace-host.js";
import type { NativePreviewControlRequest } from "@getpaseo/protocol/native-preview-control";

const socket = {};

test.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true],
])(
  "independent observation opt-ins preserve strict old state (console %s, timeline %s)",
  async (includeRuntimeConsole, includeBuildTimeline) => {
    const legacy = {
      projectId: "p",
      workspaceId: "workspace-a",
      targetId: "android",
      revision: 1,
      phase: "launched" as const,
    };
    const runtimeConsole = {
      sequence: 1,
      state: "streaming" as const,
      truncated: false,
      suppressedCount: 0,
      records: [],
    };
    const buildTimeline = {
      sequence: 1,
      truncated: false,
      current: { id: "attempt", startedAt: 1000, outcome: "succeeded" as const, steps: [] },
    };
    const resource = {
      request: vi.fn(async () => ({
        ok: true as const,
        state: {
          ...legacy,
          runtimeConsole,
          buildTimeline,
          buildDiagnostics: {
            stage: "compiling" as const,
            sequence: 1,
            completedUnits: 1,
            truncated: false,
            issues: [],
          },
        },
      })),
      dispose: vi.fn(async () => {}),
    };
    const h = harness({ factory: { open: async () => resource } });
    try {
      await h.dispatch({
        ...request("workspace-a"),
        ...(includeRuntimeConsole ? { includeRuntimeConsole: true } : {}),
        ...(includeBuildTimeline ? { includeBuildTimeline: true } : {}),
      });
      const reply = h.emitted.at(-1) as { payload: { result: { state: unknown } } };
      expect(reply.payload.result.state).toEqual({
        ...legacy,
        ...(includeRuntimeConsole ? { runtimeConsole } : {}),
        ...(includeBuildTimeline ? { buildTimeline } : {}),
      });
    } finally {
      await h.delivery.detach(socket);
    }
  },
);

test("close releases an owned reservation while the work budget remains full", async () => {
  const finish = new Set<() => void>();
  const resource = {
    request: vi.fn(async () => ({ ok: true as const })),
    dispose: vi.fn(async () => {
      for (const resolve of finish) resolve();
    }),
  };
  const open = vi.fn(async () => resource);
  const h = harness({ factory: { open } });
  const input = { ...request("workspace-a"), previewId: "phone" };
  await h.dispatch(input);
  resource.request.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish.add(() => resolve({ ok: true }));
      }),
  );
  resource.request.mockClear();
  const pending = Array.from({ length: 8 }, (_, index) =>
    h.dispatch({
      ...input,
      requestId: `status-${index}`,
      action: { kind: "status" },
    }),
  );
  try {
    await vi.waitFor(() => expect(resource.request).toHaveBeenCalledTimes(8));
    await h.dispatch({ ...input, previewId: "other", requestId: "over-budget" });
    expect(h.emitted).toContainEqual(
      expect.objectContaining({
        payload: expect.objectContaining({
          requestId: "over-budget",
          result: { ok: false, code: "NATIVE_PREVIEW_BUSY" },
        }),
      }),
    );
    await h.dispatch({ ...input, requestId: "close", action: { kind: "close" } });
    expect(resource.dispose).toHaveBeenCalledOnce();
    await Promise.all(pending);
    await h.dispatch({ ...input, previewId: "missing", action: { kind: "close" } });
    expect(open).toHaveBeenCalledOnce();
  } finally {
    for (const resolve of finish) resolve();
    h.session.revoke();
    await Promise.all(pending);
  }
});

test("concurrent requests for one tab share its pending admission", async () => {
  let resolve!: (value: {
    request: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  }) => void;
  const open = vi.fn(
    () =>
      new Promise<Parameters<typeof resolve>[0]>((finish) => {
        resolve = finish;
      }),
  );
  const h = harness({ factory: { open } });
  const input = { ...request("workspace-a"), previewId: "phone" };
  const first = h.dispatch(input);
  const second = h.dispatch({ ...input, requestId: "second" });
  await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  const resource = {
    request: vi.fn(async () => ({ ok: true as const })),
    dispose: vi.fn(async () => {}),
  };
  resolve(resource);
  await Promise.all([first, second]);
  expect(resource.request).toHaveBeenCalledTimes(2);
  expect(resource.dispose).not.toHaveBeenCalled();
  h.session.revoke();
  await vi.waitFor(() => expect(resource.dispose).toHaveBeenCalledOnce());
});

test("independent tabs in one workspace retain siblings and close without reopening", async () => {
  const resources = new Map<
    string,
    { request: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }
  >();
  const h = harness({
    factory: {
      open: async ({ previewId }) => {
        const resource = {
          request: vi.fn(async () => ({ ok: true as const })),
          dispose: vi.fn(async () => {}),
        };
        resources.set(previewId!, resource);
        return resource;
      },
    },
  });
  const tab = (previewId: string, kind: "inspect" | "stop" | "status" | "close" = "inspect") => ({
    ...request("workspace-a", `${previewId}-${kind}`),
    previewId,
    action: { kind },
  });
  await Promise.all([h.dispatch(tab("phone")), h.dispatch(tab("tablet"))]);
  await h.dispatch(tab("phone", "stop"));
  expect(resources.get("tablet")!.request).toHaveBeenCalledTimes(1);
  expect(resources.get("tablet")!.dispose).not.toHaveBeenCalled();
  await h.dispatch(tab("phone", "close"));
  expect(resources.get("phone")!.dispose).toHaveBeenCalledOnce();
  await h.dispatch(tab("phone", "status"));
  expect(resources.get("phone")!.request).toHaveBeenCalledTimes(2);
  expect(h.emitted).toContainEqual(
    expect.objectContaining({ payload: expect.objectContaining({ previewId: "phone" }) }),
  );
  h.session.revoke();
  await vi.waitFor(() => expect(resources.get("tablet")!.dispose).toHaveBeenCalledOnce());
});

test("another transport cannot stop or replace an existing independent tab", async () => {
  const resource = {
    request: vi.fn(async () => ({ ok: true as const })),
    dispose: vi.fn(async () => {}),
  };
  const open = vi.fn(async () => resource);
  const h = harness({ factory: { open } });
  const input = { ...request("workspace-a"), previewId: "phone" };
  await h.dispatch(input);
  const other = {};
  h.delivery.attach(other, true);
  for (const kind of ["inspect", "close", "stop"] as const)
    await h.delivery.request(other, input, async () =>
      h.session.dispatch({ ...input, action: { kind } }),
    );
  expect(open).toHaveBeenCalledOnce();
  expect(resource.dispose).not.toHaveBeenCalled();
  expect(resource.request).toHaveBeenCalledOnce();
  await h.delivery.detach(socket);
  expect(resource.dispose).toHaveBeenCalledOnce();
});
test("a tab asked for again while its old connection is torn down waits, then opens", async () => {
  let finish!: () => void;
  const disposing = new Promise<void>((resolve) => (finish = resolve));
  const open = vi.fn(async () => ({
    request: vi.fn(async () => ({ ok: true as const })),
    dispose: vi.fn(() => disposing),
  }));
  const h = harness({ factory: { open } });
  const input = { ...request("workspace-a"), previewId: "phone" };
  await h.dispatch(input);
  const reloaded = {};
  h.delivery.attach(reloaded, true);
  const gone = h.delivery.detach(socket);
  const again = h.delivery.request(reloaded, input, async () => {
    await h.session.dispatch(input);
  });
  await new Promise((resolve) => setImmediate(resolve));
  expect(open).toHaveBeenCalledOnce();
  finish();
  await Promise.all([gone, again]);
  expect(open).toHaveBeenCalledTimes(2);
});

const request = (workspaceId: string, requestId = workspaceId): NativePreviewControlRequest => ({
  type: "native.preview.control.request",
  requestId,
  workspaceId,
  action: { kind: "inspect" },
});

function harness(options: {
  authorized?: (workspaceId: string) => Promise<boolean>;
  authorizedSetup?: () => boolean;
  factory?: ConstructorParameters<typeof NativePreviewControlSession>[0]["factory"];
  logger?: ConstructorParameters<typeof NativePreviewControlSession>[0]["logger"];
}) {
  const emitted: unknown[] = [];
  const delivery = new SessionDelivery((_source, message) => emitted.push(message));
  delivery.attach(socket, true);
  const session = new NativePreviewControlSession({
    delivery,
    authorized: options.authorized ?? (async () => true),
    authorizedSetup: options.authorizedSetup,
    factory: options.factory,
    emit: (message) => emitted.push(message),
    ...(options.logger ? { logger: options.logger } : {}),
  });
  const dispatch = (message: NativePreviewControlRequest) =>
    delivery.request(socket, message, async () => {
      await session.dispatch(message);
    });
  return { emitted, delivery, session, dispatch };
}

test("native build diagnostics require explicit opt-in for strict older clients", async () => {
  const buildDiagnostics = {
    stage: "compiling" as const,
    completedUnits: 1,
    sequence: 2,
    truncated: false,
    issues: [
      {
        severity: "error" as const,
        message: "The compiler reported an error." as const,
        location: { path: "App.swift", line: 12 },
      },
    ],
  };
  const state = {
    workspaceId: "workspace-a",
    projectId: "project-a",
    targetId: "ios-app",
    revision: 1,
    phase: "failed" as const,
    code: "NATIVE_IOS_BUILD_FAILED" as const,
    buildDiagnostics,
  };
  const h = harness({
    factory: {
      open: async () => ({
        request: async () => ({ ok: true as const, state }),
        dispose: async () => {},
      }),
    },
  });
  await h.dispatch(request("workspace-a", "legacy"));
  const { buildDiagnostics: _diagnostics, ...legacyState } = state;
  expect(h.emitted.at(-1)).toMatchObject({ payload: { result: { state: legacyState } } });
  expect(JSON.stringify(h.emitted.at(-1))).not.toContain("buildDiagnostics");
  await h.dispatch({
    ...request("workspace-a", "current"),
    includeBuildDiagnostics: true,
    action: { kind: "status" },
  });
  expect(h.emitted.at(-1)).toMatchObject({ payload: { result: { state } } });
  h.session.revoke();
});

test("denies an unapproved workspace before invoking the factory", async () => {
  const open = vi.fn();
  const h = harness({ authorized: async () => false, factory: { open } });
  await h.dispatch(request("workspace-denied"));
  expect(open).not.toHaveBeenCalled();
  expect(h.emitted).toContainEqual(
    expect.objectContaining({
      payload: expect.objectContaining({ result: { ok: false, code: "NATIVE_TARGET_DENIED" } }),
    }),
  );
});

test("workspace development permission does not authorize managed host setup", async () => {
  const open = vi.fn();
  const h = harness({ authorized: async () => true, factory: { open } });
  await h.dispatch({ ...request("workspace-a"), action: { kind: "setup-inspect" } });
  expect(open).not.toHaveBeenCalled();
  expect(h.emitted).toContainEqual(
    expect.objectContaining({
      payload: expect.objectContaining({ result: { ok: false, code: "NATIVE_TARGET_DENIED" } }),
    }),
  );
});

test("late setup polling and cancellation cannot switch back to an old workspace", async () => {
  const dispose = vi.fn(async () => {});
  const runtimeRequest = vi.fn(async () => ({ ok: true as const }));
  const open = vi.fn(async () => ({ request: runtimeRequest, dispose }));
  const h = harness({ authorizedSetup: () => true, factory: { open } });
  await h.dispatch(request("workspace-b"));
  await h.dispatch({ ...request("workspace-a"), action: { kind: "setup-status" } });
  await h.dispatch({ ...request("workspace-a"), action: { kind: "setup-cancel" } });
  expect(open).toHaveBeenCalledOnce();
  expect(runtimeRequest).toHaveBeenCalledOnce();
  expect(dispose).not.toHaveBeenCalled();
  h.session.revoke();
  await vi.waitFor(() => expect(dispose).toHaveBeenCalledOnce());
});

test.each([
  ["NATIVE_PREVIEW_BUSY", "NATIVE_PREVIEW_BUSY"],
  ["NATIVE_TARGET_DENIED", "NATIVE_TARGET_DENIED"],
  ["NATIVE_PREVIEW_UNAVAILABLE", "NATIVE_PREVIEW_UNAVAILABLE"],
  ["secret process output /private/source", "NATIVE_PREVIEW_FAILED"],
])("factory failure %s exposes only a fixed diagnostic", async (message, code) => {
  const h = harness({
    factory: {
      open: async () => {
        throw new Error(message);
      },
    },
  });
  await h.dispatch(request("workspace-a"));
  expect(h.emitted).toContainEqual(
    expect.objectContaining({
      payload: expect.objectContaining({ result: { ok: false, code } }),
    }),
  );
});

test("revoke disposes the current runtime exactly once", async () => {
  const dispose = vi.fn(async () => {});
  const h = harness({
    factory: { open: vi.fn(async () => ({ request: vi.fn(async () => ({ ok: true })), dispose })) },
  });
  await h.dispatch(request("workspace-a"));
  h.session.revoke();
  await vi.waitFor(() => expect(dispose).toHaveBeenCalledTimes(1));
  h.session.revoke();
  await Promise.resolve();
  expect(dispose).toHaveBeenCalledTimes(1);
});

test("late factory completion is disposed after source close", async () => {
  let resolveOpen!: (runtime: {
    request: () => Promise<{ ok: true }>;
    dispose: () => Promise<void>;
  }) => void;
  const dispose = vi.fn(async () => {});
  const h = harness({
    factory: {
      open: vi.fn(
        () =>
          new Promise((resolve) => {
            resolveOpen = resolve;
          }),
      ),
    },
  });
  const pending = h.dispatch(request("workspace-a"));
  await vi.waitFor(() => expect(h.delivery.registrationCount).toBe(1));
  const detached = h.delivery.detach(socket);
  resolveOpen({ request: async () => ({ ok: true }), dispose });
  await detached;
  await pending;
  await vi.waitFor(() => expect(dispose).toHaveBeenCalledTimes(1));
});

test("project switch cannot let a late runtime replace the current project", async () => {
  let resolveA!: (runtime: {
    request: () => Promise<{ ok: true }>;
    dispose: () => Promise<void>;
  }) => void;
  const disposeA = vi.fn(async () => {});
  const disposeB = vi.fn(async () => {});
  const open = vi
    .fn()
    .mockImplementationOnce(() => new Promise((resolve) => (resolveA = resolve)))
    .mockResolvedValueOnce({ request: vi.fn(async () => ({ ok: true })), dispose: disposeB });
  const h = harness({ factory: { open } });
  const first = h.dispatch(request("workspace-a", "a"));
  await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
  const second = h.dispatch(request("workspace-b", "b"));
  resolveA({ request: async () => ({ ok: true }), dispose: disposeA });
  await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
  await Promise.all([first, second]);
  await vi.waitFor(() => expect(disposeA).toHaveBeenCalledTimes(1));
  expect(disposeB).not.toHaveBeenCalled();
});

test("bounds concurrent control requests and returns a fixed busy code", async () => {
  const resolveOpen: Array<
    (runtime: { request: () => Promise<{ ok: true }>; dispose: () => Promise<void> }) => void
  > = [];
  const h = harness({
    factory: {
      open: vi.fn(() => new Promise((resolve) => resolveOpen.push(resolve))),
    },
  });
  const pending = Array.from({ length: 9 }, (_, index) =>
    h.dispatch(request("workspace-a", `${index}`)),
  );
  await vi.waitFor(() => expect(h.emitted).toHaveLength(1));
  expect(h.emitted).toContainEqual(
    expect.objectContaining({
      payload: expect.objectContaining({ result: { ok: false, code: "NATIVE_PREVIEW_BUSY" } }),
    }),
  );
  for (const resolve of resolveOpen) {
    resolve({ request: async () => ({ ok: true }), dispose: async () => {} });
  }
  await Promise.all(pending);
});

test("sanitizes runtime failures and logs their cause", async () => {
  const warn = vi.fn();
  const h = harness({
    logger: { warn },
    factory: {
      open: vi.fn(async () => ({
        request: vi.fn(async () => {
          throw new Error("private runtime secret");
        }),
        dispose: async () => {},
      })),
    },
  });
  await h.dispatch(request("workspace-a"));
  expect(h.emitted).toContainEqual(
    expect.objectContaining({
      payload: expect.objectContaining({ result: { ok: false, code: "NATIVE_PREVIEW_FAILED" } }),
    }),
  );
  expect(JSON.stringify(h.emitted)).not.toContain("private runtime secret");
  expect(warn).toHaveBeenCalledWith(
    expect.objectContaining({ code: "NATIVE_PREVIEW_FAILED", reason: "private runtime secret" }),
    "Native preview control request failed",
  );
});

test("keeps well-known control codes and their causes", async () => {
  const warn = vi.fn();
  const h = harness({
    logger: { warn },
    factory: {
      open: vi.fn(async () => ({
        request: vi.fn(async () => {
          throw new Error("NATIVE_PREVIEW_BUSY");
        }),
        dispose: async () => {},
      })),
    },
  });
  await h.dispatch(request("workspace-a"));
  expect(h.emitted).toContainEqual(
    expect.objectContaining({
      payload: expect.objectContaining({ result: { ok: false, code: "NATIVE_PREVIEW_BUSY" } }),
    }),
  );
  expect(warn).toHaveBeenCalledWith(
    expect.objectContaining({ code: "NATIVE_PREVIEW_BUSY" }),
    "Native preview control request failed",
  );
});

test("sanitizes an invalid runtime result", async () => {
  const h = harness({
    factory: {
      open: vi.fn(async () => ({
        request: vi.fn(async () => ({ ok: false, code: "PRIVATE_RUNTIME_CODE" }) as never),
        dispose: async () => {},
      })),
    },
  });
  await h.dispatch(request("workspace-a"));
  expect(h.emitted).toContainEqual(
    expect.objectContaining({
      payload: expect.objectContaining({ result: { ok: false, code: "NATIVE_PREVIEW_FAILED" } }),
    }),
  );
  expect(JSON.stringify(h.emitted)).not.toContain("PRIVATE_RUNTIME_CODE");
});

test("stale stop and status cannot replace the selected workspace", async () => {
  const dispose = vi.fn(async () => {});
  const invoke = vi.fn(async () => ({ ok: true as const }));
  const open = vi.fn(async () => ({ request: invoke, dispose }));
  const h = harness({ factory: { open } });
  await h.dispatch(request("workspace-current"));
  for (const kind of ["stop", "status"] as const) {
    await h.dispatch({ ...request("workspace-old", kind), action: { kind } });
  }
  expect(open).toHaveBeenCalledTimes(1);
  expect(dispose).not.toHaveBeenCalled();
  expect(invoke).toHaveBeenCalledTimes(1);
  await h.delivery.detach(socket);
});

test("idle stop and status allocate no preview resources", async () => {
  const open = vi.fn();
  const h = harness({ factory: { open } });
  for (const kind of ["stop", "status"] as const) {
    await h.dispatch({ ...request("workspace-idle", kind), action: { kind } });
  }
  expect(open).not.toHaveBeenCalled();
  expect(h.delivery.registrationCount).toBe(0);
});

test("stop releases the inspected workspace slot and permits a fresh preview owner", async () => {
  const host = createNativeWorkspaceHost({
    canonicalRoot: async (root) => root,
    projects: {
      get: async () => ({ projectId: "project" }),
      subscribeToMutations: () => () => {},
    } as never,
    workspaces: {
      get: async () => ({ workspaceId: "workspace-a", projectId: "project", cwd: "/project" }),
      subscribeToMutations: () => () => {},
    } as never,
    driver: {
      inspect: async () => ({ targets: [], requirements: [], setupRequired: false }),
      launch: async () => {
        throw new Error("No app launch expected");
      },
    },
    authorizeViewer: async () => () => false,
  });
  const h = harness({ factory: host.factory });
  const nextInput = {
    workspaceId: "workspace-a",
    signal: new AbortController().signal,
    authorized: async () => true,
  };
  try {
    await h.dispatch(request("workspace-a"));
    await expect(host.factory.open(nextInput)).rejects.toThrow("NATIVE_PREVIEW_BUSY");
    await h.dispatch({ ...request("workspace-a", "stop"), action: { kind: "stop" } });
    expect(h.delivery.registrationCount).toBe(0);
    expect(h.emitted.at(-1)).toMatchObject({
      payload: { result: { ok: true, state: { phase: "stopped" } } },
    });
    const next = await host.factory.open(nextInput);
    expect(await next.request({ kind: "inspect" })).toMatchObject({ ok: true });
    await next.dispose();
    await h.dispatch(request("workspace-a", "restart"));
    expect(h.emitted.at(-1)).toMatchObject({ payload: { result: { ok: true } } });
  } finally {
    await h.delivery.detach(socket);
    await host.dispose();
  }
});

test("stop waits for disposal and sanitizes a failed cleanup", async () => {
  let finishDispose!: () => void;
  const cleanup = new Promise<void>((resolve) => {
    finishDispose = resolve;
  });
  const dispose = vi.fn(async () => {
    await cleanup;
    throw new Error("private cleanup details");
  });
  const h = harness({
    factory: { open: async () => ({ request: async () => ({ ok: true }), dispose }) },
  });
  await h.dispatch(request("workspace-a"));
  let finished = false;
  const stop = h
    .dispatch({ ...request("workspace-a", "stop"), action: { kind: "stop" } })
    .then(() => {
      finished = true;
      return undefined;
    });
  await vi.waitFor(() => expect(dispose).toHaveBeenCalledOnce());
  expect(finished).toBe(false);
  finishDispose();
  await stop;
  expect(h.emitted.at(-1)).toMatchObject({
    payload: { result: { ok: false, code: "NATIVE_PREVIEW_FAILED" } },
  });
  expect(JSON.stringify(h.emitted)).not.toContain("private cleanup details");
});

test("a refused stop does not release the preview owner", async () => {
  const dispose = vi.fn(async () => {});
  const h = harness({
    factory: {
      open: async () => ({
        request: async (action) =>
          action.kind === "stop"
            ? { ok: false as const, code: "NATIVE_PREVIEW_FAILED" as const }
            : { ok: true as const },
        dispose,
      }),
    },
  });
  await h.dispatch(request("workspace-a"));
  await h.dispatch({ ...request("workspace-a", "stop"), action: { kind: "stop" } });
  expect(dispose).not.toHaveBeenCalled();
  expect(h.delivery.registrationCount).toBe(1);
  await h.delivery.detach(socket);
});

test.each([
  ["workspace", undefined],
  ["project", undefined],
  ["workspace", "phone"],
  ["project", "phone"],
] as const)(
  "refresh replaces a disposed runtime after a %s mutation for preview %s without reopening on status",
  async (scope, previewId) => {
    let workspaceChanged!: (value: { workspaceId: string }) => void;
    let projectChanged!: (value: { projectId: string }) => void;
    const inspect = vi.fn(async () => ({
      targets: [],
      requirements: [],
      setupRequired: false,
    }));
    const host = createNativeWorkspaceHost({
      canonicalRoot: async (root) => root,
      projects: {
        get: async () => ({ projectId: "project" }),
        subscribeToMutations: (listener: typeof projectChanged) => {
          projectChanged = listener;
          return () => {};
        },
      } as never,
      workspaces: {
        get: async () => ({ workspaceId: "workspace-a", projectId: "project", cwd: "/project" }),
        subscribeToMutations: (listener: typeof workspaceChanged) => {
          workspaceChanged = listener;
          return () => {};
        },
      } as never,
      driver: {
        inspect,
        launch: async () => {
          throw new Error("No app launch expected");
        },
      },
      authorizeViewer: async () => () => false,
    });
    const h = harness({ factory: host.factory });
    try {
      await h.dispatch({ ...request("workspace-a"), ...(previewId ? { previewId } : {}) });
      if (scope === "workspace") workspaceChanged({ workspaceId: "workspace-a" });
      else projectChanged({ projectId: "project" });
      await h.dispatch({
        ...request("workspace-a", "status"),
        ...(previewId ? { previewId } : {}),
        action: { kind: "status" },
      });
      expect(h.emitted.at(-1)).toMatchObject({ payload: { result: { ok: true } } });
      expect(h.delivery.registrationCount).toBe(0);
      expect(inspect).toHaveBeenCalledOnce();
      await h.dispatch({
        ...request("workspace-a", "refresh"),
        ...(previewId ? { previewId } : {}),
      });
      expect(h.emitted.at(-1)).toMatchObject({
        payload: { result: { ok: true, inventory: { targets: [] } } },
      });
      expect(inspect).toHaveBeenCalledTimes(2);
      expect(h.delivery.registrationCount).toBe(1);
    } finally {
      await h.delivery.detach(socket);
      await host.dispose();
    }
  },
);
