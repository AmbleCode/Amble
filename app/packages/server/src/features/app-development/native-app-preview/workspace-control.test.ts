import { expect, test, vi } from "vitest";
import { createNativeWorkspaceControl } from "./workspace-control.js";
import { createNativeSourceWatch } from "./source-watch.js";
import { APP_RELAY_IDLE_TIMEOUT_MS } from "../../preview-lifecycle/app-idle/index.js";

test("idle-stopped previews cannot be resurrected by queued source changes", async () => {
  vi.useFakeTimers();
  let rebuild!: (signal: AbortSignal) => Promise<void>;
  const launch = vi.fn(async () => ({ stop: async () => {} }));
  const control = createNativeWorkspaceControl({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inactivityRoute: () => "relay",
    inspect: async () => inventory,
    launch,
    watch: (callback) => {
      rebuild = callback;
      return { dispose: async () => {} };
    },
  });
  try {
    await control.request({ kind: "start", targetId: "android", updateMode: "live" });
    await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(APP_RELAY_IDLE_TIMEOUT_MS);
    expect(control.peekState()).toMatchObject({ phase: "stopped", idleStopped: true });
    await rebuild(new AbortController().signal);
    expect(launch).toHaveBeenCalledOnce();
  } finally {
    await control.dispose();
    vi.useRealTimers();
  }
});

test("failed disposal retains the native resource for a real cleanup retry", async () => {
  const stop = vi
    .fn()
    .mockRejectedValueOnce(new Error("pending cleanup"))
    .mockResolvedValue(undefined);
  const control = createNativeWorkspaceControl({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect: async () => inventory,
    launch: async () => ({ stop }),
  });
  await control.request({ kind: "start", targetId: "android" });
  await vi.waitFor(() => expect(control.peekState()?.phase).toBe("launched"));
  await expect(control.dispose()).rejects.toMatchObject({ code: "NATIVE_PREVIEW_CLEANUP_FAILED" });
  await control.dispose();
  expect(stop).toHaveBeenCalledTimes(2);
});

test("lists connected-host simulators and emulators through the bounded device action", async () => {
  const inspectDevices = vi.fn(async () => ({
    devices: [
      { id: "ios_simulator", platform: "ios" as const, label: "iPhone 16 / iOS 27.0" },
      { id: "android_emulator", platform: "android" as const, label: "Android emulator · Pixel_8" },
    ],
  }));
  const control = createNativeWorkspaceControl({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect: async () => inventory,
    inspectDevices,
    launch: async () => ({ stop: async () => {} }),
  });
  await expect(control.request({ kind: "devices" })).resolves.toEqual({
    ok: true,
    devices: [
      { id: "ios_simulator", platform: "ios", label: "iPhone 16 / iOS 27.0" },
      { id: "android_emulator", platform: "android", label: "Android emulator · Pixel_8" },
    ],
  });
  expect(inspectDevices).toHaveBeenCalledOnce();
  await control.dispose();
});

test("rejects an oversized or malformed device inventory", async () => {
  const control = createNativeWorkspaceControl({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect: async () => inventory,
    inspectDevices: async () => ({
      devices: Array.from({ length: 33 }, (_, index) => ({
        id: `device_${index}`,
        platform: "android" as const,
        label: `Emulator ${index}`,
      })),
    }),
    launch: async () => ({ stop: async () => {} }),
  });
  await expect(control.request({ kind: "devices" })).resolves.toEqual({
    ok: false,
    code: "NATIVE_PREVIEW_FAILED",
  });
  await control.dispose();
});

const inventory = {
  targets: [
    {
      id: "android",
      platform: "android" as const,
      label: "Android",
      variants: ["debug"],
      schemes: [],
      simulators: ["amble-avd"],
    },
  ],
  requirements: [],
  setupRequired: false,
};

test("Flutter watcher changes serialize after manual reload and retain the same owned app", async () => {
  let rebuild!: Parameters<
    NonNullable<Parameters<typeof createNativeWorkspaceControl>[0]["watch"]>
  >[0];
  let finish!: () => void;
  const stop = vi.fn(async () => {});
  const reload = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const applyChanges = vi.fn(async () => ({ outcome: "reloaded" as const }));
  const launch = vi.fn(async () => ({ stop, reload, applyChanges }));
  const control = createNativeWorkspaceControl({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect: async () => ({
      ...inventory,
      targets: [{ ...inventory.targets[0]!, framework: "flutter" as const }],
    }),
    launch,
    watch: (callback) => {
      rebuild = callback;
      return { dispose: async () => {} };
    },
  });
  try {
    expect(
      await control.request({ kind: "start", targetId: "android", includeFlutter: true }),
    ).toEqual({ ok: true });
    await vi.waitFor(() => expect(control.peekState()?.phase).toBe("launched"));
    const manual = control.request({ kind: "reload", mode: "hot-reload" });
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    const watching = rebuild(new AbortController().signal, {
      action: "hot-reload",
      truncated: false,
      changes: [{ path: "lib/main.dart", type: "update" }],
    });
    await Promise.resolve();
    expect(applyChanges).not.toHaveBeenCalled();
    finish();
    await manual;
    await watching;
    expect(applyChanges).toHaveBeenCalledOnce();
    expect(launch).toHaveBeenCalledOnce();
    expect(stop).not.toHaveBeenCalled();
    expect(control.peekState()?.phase).toBe("launched");
  } finally {
    finish?.();
    await control.dispose();
  }
});
test("private native build selection identity is omitted from public inventory", async () => {
  const control = createNativeWorkspaceControl({
    projectId: "p",
    workspaceId: "w",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect: async () => ({
      ...inventory,
      targets: inventory.targets.map((target) => ({
        ...target,
        buildSelectionKey: "/private/native/project",
      })),
    }),
    launch: async () => ({ stop: async () => {} }),
  });
  try {
    const result = await control.request({ kind: "inspect" });
    expect(result).toMatchObject({ ok: true, inventory: { targets: [{ id: "android" }] } });
    expect(JSON.stringify(result)).not.toContain("buildSelectionKey");
    expect(JSON.stringify(result)).not.toContain("/private/native/project");
  } finally {
    await control.dispose();
  }
});
test("watch inventory is opt-in and cached negotiated inventory cannot admit an unnegotiated start", async () => {
  const watch = {
    id: "watchos_target",
    platform: "watchos" as const,
    label: "Watch",
    viewOnly: true,
    variants: [],
    schemes: ["Watch"],
  };
  const launch = vi.fn(async () => ({ stop: async () => undefined }));
  const inspect = vi.fn(async () => ({
    targets: [watch],
    requirements: [
      {
        id: "watch-runtime",
        platform: "watchos" as const,
        label: "Watch runtime",
        status: "missing" as const,
        detail: "Install runtime",
      },
    ],
    setupRequired: true,
  }));
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect,
    launch,
  });
  expect(await control.request({ kind: "inspect" })).toEqual({
    ok: true,
    inventory: { targets: [], requirements: [], setupRequired: false },
  });
  expect(await control.request({ kind: "inspect", includeWatchos: true })).toMatchObject({
    ok: true,
    inventory: { targets: [watch], setupRequired: true },
  });
  expect(await control.request({ kind: "start", targetId: watch.id })).toEqual({
    ok: false,
    code: "NATIVE_TARGET_DENIED",
  });
  expect(launch).not.toHaveBeenCalled();
  expect(
    await control.request({ kind: "start", targetId: watch.id, includeWatchos: true }),
  ).toEqual({ ok: true });
  await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
  expect(inspect).toHaveBeenCalledWith({ includeWatchos: true });
  await control.dispose();
});
function setup() {
  const lease = new AbortController();
  const launch = vi.fn(async ({ phase }: { phase: (value: "preparing" | "building") => void }) => {
    phase("building");
    return { stop: vi.fn(async () => undefined) };
  });
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: lease.signal,
    authorize: () => true,
    inspect: vi.fn(async () => inventory),
    launch,
  });
  return { control, launch, lease };
}

test("Wear and Apple opt-ins remain independent and cached watch inventory cannot bypass negotiation", async () => {
  const targets = [
    {
      id: "wearos_target",
      platform: "wearos" as const,
      label: "Wear",
      viewOnly: true,
      variants: ["debug"],
      schemes: [],
    },
    {
      id: "watchos_target",
      platform: "watchos" as const,
      label: "Apple Watch",
      viewOnly: true,
      variants: [],
      schemes: ["Watch"],
    },
  ];
  const inspect = vi.fn(async () => ({ targets, requirements: [], setupRequired: false }));
  const launch = vi.fn(async () => ({ stop: async () => undefined }));
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect,
    launch,
  });
  try {
    expect(await control.request({ kind: "inspect" })).toEqual({
      ok: true,
      inventory: { targets: [], requirements: [], setupRequired: false },
    });
    expect(await control.request({ kind: "inspect", includeWearos: true })).toMatchObject({
      inventory: { targets: [targets[0]] },
    });
    expect(inspect).toHaveBeenLastCalledWith({ includeWearos: true });
    for (const action of [
      { kind: "start", targetId: "wearos_target" },
      { kind: "start", targetId: "wearos_target", includeWatchos: true },
      { kind: "start", targetId: "watchos_target", includeWearos: true },
    ])
      expect(await control.request(action)).toEqual({ ok: false, code: "NATIVE_TARGET_DENIED" });
    expect(launch).not.toHaveBeenCalled();
    expect(await control.request({ kind: "inspect", includeWatchos: true })).toMatchObject({
      inventory: { targets: [targets[1]] },
    });
    expect(
      await control.request({ kind: "inspect", includeWatchos: true, includeWearos: true }),
    ).toMatchObject({ inventory: { targets } });
    expect(
      await control.request({
        kind: "start",
        targetId: "wearos_target",
        includeWearos: true,
        variant: "debug",
      }),
    ).toEqual({ ok: true });
    await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
  } finally {
    await control.dispose();
  }
});

test("Expo metadata is opt-in so older clients retain the strict inventory contract", async () => {
  const projectSetup = {
    kind: "expo" as const,
    cliReady: true,
    platforms: [{ platform: "ios" as const, status: "missing" as const }],
  };
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect: async () => ({ ...inventory, projectSetup }),
    launch: async () => ({ stop: async () => undefined }),
  });
  const legacy = await control.request({ kind: "inspect" });
  expect(legacy).toEqual({
    ok: true,
    inventory: {
      targets: inventory.targets.map(({ simulators: _simulators, ...rest }) => rest),
      requirements: [],
      setupRequired: false,
    },
  });
  expect(await control.request({ kind: "inspect", includeProjectSetup: true })).toMatchObject({
    ok: true,
    inventory: { projectSetup },
  });
  await control.dispose();
});

test("generation and launch cannot overlap, and revoked workspaces cannot prepare", async () => {
  let authorized = true;
  const request = vi.fn(async () => ({ ok: true as const }));
  const launch = vi.fn();
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: new AbortController().signal,
    authorize: () => authorized,
    inspect: async () => inventory,
    launch,
    projectSetup: { request, busy: () => true, dispose: async () => undefined },
  });
  expect(await control.request({ kind: "start", targetId: "android" })).toEqual({
    ok: false,
    code: "NATIVE_PREVIEW_BUSY",
  });
  expect(launch).not.toHaveBeenCalled();
  authorized = false;
  expect(await control.request({ kind: "project-prepare", platform: "ios" })).toEqual({
    ok: false,
    code: "NATIVE_TARGET_DENIED",
  });
  expect(request).not.toHaveBeenCalled();
  await control.dispose();
});

test("returns bounded inventory and starts only an inventoried target", async () => {
  const { control, launch } = setup();
  expect(await control.request({ kind: "inspect" })).toMatchObject({
    ok: true,
    inventory: { targets: [{ id: "android" }] },
  });
  expect(await control.request({ kind: "start", targetId: "unknown", variant: "debug" })).toEqual({
    ok: false,
    code: "NATIVE_TARGET_DENIED",
  });
  expect(
    await control.request({
      kind: "start",
      targetId: "android",
      variant: "debug",
      simulatorId: "wrong",
    }),
  ).toEqual({ ok: false, code: "NATIVE_TARGET_DENIED" });
  const result = await control.request({
    kind: "start",
    targetId: "android",
    variant: "debug",
  });
  expect(result).toEqual({ ok: true });
  await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
  await control.dispose();
});

test("project preparation cannot race a pending native target inspection", async () => {
  let resolveInspection!: (value: typeof inventory) => void;
  const prepare = vi.fn(async () => ({ ok: true as const }));
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect: () =>
      new Promise((resolve) => {
        resolveInspection = resolve;
      }),
    launch: async () => ({ stop: async () => undefined }),
    projectSetup: { request: prepare, busy: () => false, dispose: async () => undefined },
  });
  const starting = control.request({ kind: "start", targetId: "android" });
  await vi.waitFor(() => expect(resolveInspection).toBeTypeOf("function"));
  expect(await control.request({ kind: "project-prepare", platform: "ios" })).toEqual({
    ok: false,
    code: "NATIVE_PREVIEW_BUSY",
  });
  expect(prepare).not.toHaveBeenCalled();
  resolveInspection(inventory);
  await starting;
  await control.dispose();
});

test("stale authorization denies start and disposal releases owned resources", async () => {
  let allowed = true;
  const { control, launch } = setup();
  // A control created with an authority callback that has been revoked must reject admission.
  allowed = false;
  const denied = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: new AbortController().signal,
    authorize: () => allowed,
    inspect: vi.fn(async () => inventory),
    launch: async () => ({ stop: vi.fn(async () => undefined) }),
  });
  expect(await denied.request({ kind: "start", targetId: "android", variant: "debug" })).toEqual({
    ok: false,
    code: "NATIVE_TARGET_DENIED",
  });
  expect(launch).not.toHaveBeenCalled();
  await denied.dispose();
  await control.dispose();
});

test("status and stop remain bounded after source revocation", async () => {
  const { control, lease } = setup();
  expect(await control.request({ kind: "status" })).toMatchObject({
    ok: true,
    state: { phase: "stopped" },
  });
  lease.abort();
  expect(await control.request({ kind: "start", targetId: "android", variant: "debug" })).toEqual({
    ok: false,
    code: "NATIVE_TARGET_DENIED",
  });
  await control.dispose();
});

test("propagates sanitized adapter diagnostics through status", async () => {
  const lease = new AbortController();
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: lease.signal,
    authorize: () => true,
    inspect: vi.fn(async () => inventory),
    launch: async () => {
      throw Object.assign(new Error("/private/source"), { code: "ANDROID_DEVICE_FAILED" });
    },
  });
  await expect(
    control.request({ kind: "start", targetId: "android", variant: "debug" }),
  ).resolves.toEqual({ ok: true });
  await vi.waitFor(async () => {
    await expect(control.request({ kind: "status" })).resolves.toMatchObject({
      ok: true,
      state: { phase: "failed", code: "ANDROID_DEVICE_FAILED" },
    });
  });
  await control.dispose();
});

test("a failed inspection keeps its wire code and logs the cause", async () => {
  const warn = vi.fn();
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    logger: { warn },
    inspect: async () => {
      throw new Error("NATIVE_IOS_SELECTION_INVALID");
    },
    launch: async () => ({ stop: async () => undefined }),
  });
  await expect(control.request({ kind: "inspect" })).resolves.toEqual({
    ok: false,
    code: "NATIVE_PREVIEW_FAILED",
  });
  expect(warn).toHaveBeenCalledWith(
    expect.objectContaining({
      code: "NATIVE_PREVIEW_FAILED",
      reason: "NATIVE_IOS_SELECTION_INVALID",
    }),
    "Native preview workspace request failed",
  );
  await control.dispose();
});

test("stop invalidates a pending inspection so it cannot start late", async () => {
  const lease = new AbortController();
  let resolveInspection!: (value: typeof inventory) => void;
  const launch = vi.fn(async () => ({ stop: vi.fn(async () => undefined) }));
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: lease.signal,
    authorize: () => true,
    inspect: () =>
      new Promise((resolve) => {
        resolveInspection = resolve;
      }),
    launch,
  });
  const starting = control.request({ kind: "start", targetId: "android", variant: "debug" });
  const stopping = control.request({ kind: "stop" });
  await vi.waitFor(() => expect(resolveInspection).toBeTypeOf("function"));
  resolveInspection(inventory);
  await expect(stopping).resolves.toMatchObject({ ok: true });
  await expect(starting).resolves.toEqual({ ok: false, code: "NATIVE_TARGET_DENIED" });
  expect(launch).not.toHaveBeenCalled();
  await control.dispose();
});

test("rebuilds the selected target through the existing lifecycle and disposes the watch", async () => {
  let rebuild!: (signal: AbortSignal) => Promise<void>;
  const watchDispose = vi.fn(async () => undefined);
  const launch = vi.fn(async () => ({ stop: vi.fn(async () => undefined) }));
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: new AbortController().signal,
    authorize: () => true,
    inspect: vi.fn(async () => inventory),
    launch,
    watch: (callback) => {
      rebuild = callback;
      return { dispose: watchDispose };
    },
  });
  await control.request({ kind: "start", targetId: "android", variant: "debug" });
  await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
  await rebuild(new AbortController().signal);
  await vi.waitFor(() => expect(launch).toHaveBeenCalledTimes(2));
  await control.request({ kind: "stop" });
  expect(watchDispose).toHaveBeenCalledOnce();
  await control.dispose();
});

test("stop aborts an active source rebuild before awaiting watcher disposal", async () => {
  const lease = new AbortController();
  let changed!: (path: string) => void;
  let launches = 0;
  let aborted = false;
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: lease.signal,
    authorize: () => true,
    inspect: async () => inventory,
    launch: async ({ signal, phase }) => {
      if (++launches > 1) {
        phase("building");
        await new Promise<void>((resolve) => {
          signal.addEventListener(
            "abort",
            () => {
              aborted = true;
              resolve();
            },
            { once: true },
          );
        });
      }
      return { stop: async () => undefined };
    },
    watch: (rebuild) =>
      createNativeSourceWatch({
        leaseSignal: lease.signal,
        authorize: () => true,
        subscribe: (listener) => {
          changed = listener;
          return () => undefined;
        },
        rebuild,
        debounceMs: 100,
      }),
  });
  try {
    await control.request({ kind: "start", targetId: "android" });
    await vi.waitFor(() => expect(launches).toBe(1));
    changed("src/Main.kt");
    await vi.waitFor(() => expect(launches).toBe(2));
    const stopping = control.request({ kind: "stop" });
    await vi.waitFor(() => expect(aborted).toBe(true));
    await expect(stopping).resolves.toMatchObject({ ok: true, state: { phase: "stopped" } });
  } finally {
    lease.abort();
    await control.dispose();
  }
});
test("switching targets replaces the old watch closure", async () => {
  const lease = new AbortController();
  const callbacks: Array<(signal: AbortSignal) => Promise<void>> = [];
  const dispose = vi.fn(async () => undefined);
  const launch = vi.fn(async () => ({ stop: vi.fn(async () => undefined) }));
  const control = createNativeWorkspaceControl({
    projectId: "project",
    workspaceId: "workspace",
    leaseSignal: lease.signal,
    authorize: () => true,
    inspect: vi.fn(async () => ({
      ...inventory,
      targets: [
        ...inventory.targets,
        { ...inventory.targets[0]!, id: "ios", platform: "ios" as const },
      ],
    })),
    launch,
    watch: (callback) => {
      callbacks.push(callback);
      return { dispose };
    },
  });
  await control.request({ kind: "start", targetId: "android", variant: "debug" });
  await vi.waitFor(() => expect(callbacks).toHaveLength(1));
  await control.request({ kind: "start", targetId: "ios", variant: "debug" });
  expect(dispose).toHaveBeenCalledOnce();
  expect(callbacks).toHaveLength(2);
  await control.dispose();
});
