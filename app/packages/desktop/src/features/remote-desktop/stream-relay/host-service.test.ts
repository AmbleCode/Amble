import { describe, expect, test, vi } from "vitest";
import type { EngineRegistration, EngineVirtualDisplayCommands } from "./engine-bridge.js";
import type { DesktopStreamHost } from "./desktop-stream-host.js";
import type { StreamDesktopScreen } from "@getpaseo/protocol/whole-desktop";
import {
  STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
} from "@getpaseo/protocol/whole-desktop";
import { createStreamRelayHostService } from "./host-service.js";
import type { StreamRelayBridgeSession } from "./host-service.js";
import type {
  CaptureTarget,
  ConfiguredStreamApp,
  StreamSourceRegistry,
} from "./source-registry.js";
import type { NativeVirtualDisplay } from "./virtual-display/index.js";

interface FakeHost {
  registry: StreamSourceRegistry;
  registrations: EngineRegistration[];
  closed: boolean;
}

function session() {
  const delivered: unknown[] = [];
  const fake: StreamRelayBridgeSession = {
    send: vi.fn(),
    onMessage: vi.fn(() => () => {}),
    deliver: (message) => delivered.push(message),
  };
  return { session: fake, delivered };
}

function rig() {
  const hosts: FakeHost[] = [];
  const service = createStreamRelayHostService({
    resolveCaptureTarget: async (app) =>
      app.targetRef === "unresolved" ? null : { rawSourceId: `raw:${app.id}` },
    createHost: ({ registry }) => {
      const host: FakeHost = {
        registry,
        registrations: [
          {
            sources: registry.list(),
            capabilities: { encoders: ["software"] } as const,
          } as unknown as EngineRegistration,
        ],
        closed: false,
      };
      hosts.push(host);
      const bridge = {
        updateRegistration: (input: EngineRegistration) => host.registrations.push(input),
        reportEnded: vi.fn(),
      };
      return {
        engine: { getCapabilities: () => ({ encoders: ["software"] }) },
        bridge,
        close: async () => {
          host.closed = true;
        },
      } as unknown as DesktopStreamHost;
    },
  });
  return { service, hosts };
}

const APPS: ConfiguredStreamApp[] = [
  { id: "unity-game", kind: "unity-project", targetRef: "C:/Projects/MyGame" },
];

/** One enumerated desktop screen as the discovery seam returns it. */
interface ScreenFixture {
  descriptor: StreamDesktopScreen;
  target: CaptureTarget;
}

const UNITY_SOURCE = {
  sourceId: "unity-game",
  kind: "unity-project",
  title: "Unity project",
  available: true,
  controlAvailable: false,
};

const READY_VIRTUAL = {
  supported: true as const,
  modes: [{ width: 1920, height: 1080, refreshHz: 60 }],
  customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
  customRefreshRate: STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
};

function virtualReadinessRig() {
  let owned: ReturnType<NativeVirtualDisplay["current"]> = null;
  let commands: EngineVirtualDisplayCommands | undefined;
  const registrations: EngineRegistration[] = [];
  const probe = vi.fn<NativeVirtualDisplay["probe"]>().mockResolvedValue(READY_VIRTUAL);
  const create = vi.fn<NativeVirtualDisplay["create"]>(async () => {
    owned = {
      ownedId: "owned-virtual",
      screenId: "virtual-screen-owned",
      osScreenId: "desktop-screen-42",
    };
    return owned;
  });
  const destroy = vi.fn(async () => {
    owned = null;
    return true;
  });
  const onError = vi.fn();
  const native: NativeVirtualDisplay = {
    probe,
    create,
    destroy,
    current: () => owned,
    excludedOsScreenIds: () => [],
    observeOsScreens: () => {},
    close: async () => {
      owned = null;
    },
  };
  const service = createStreamRelayHostService({
    resolveCaptureTarget: async () => null,
    listDesktopScreens: async () =>
      owned?.osScreenId
        ? [
            {
              descriptor: { id: owned.osScreenId, label: "Virtual", width: 1920, height: 1080 },
              target: { rawSourceId: "screen:42:0", displayId: "42" },
            },
          ]
        : [],
    createVirtualDisplay: () => native,
    onError,
    createHost: ({ registry, virtualDisplay }) => {
      commands = virtualDisplay?.commands;
      registrations.push({
        sources: registry.list(),
        desktopScreens: registry.listDesktopScreens(),
        capabilities: { encoders: ["software"] },
        ...(virtualDisplay ? { virtualDisplay: virtualDisplay.capability } : {}),
      });
      return {
        engine: {
          getCapabilities: () => ({ encoders: ["software"] }),
          closeSourceSessions: vi.fn(async () => {}),
        },
        bridge: {
          updateRegistration: (input: EngineRegistration) => registrations.push(input),
          updateRegistrationAndWait: async (input: EngineRegistration) => {
            registrations.push(input);
            return true;
          },
        },
        close: async () => {},
      } as unknown as DesktopStreamHost;
    },
  });
  return {
    service,
    native,
    probe,
    create,
    destroy,
    registrations,
    onError,
    commands: () => commands!,
  };
}

describe("virtual display readiness refresh", () => {
  test("recovers a failed startup probe and enables creation without restarting the host", async () => {
    const { service, probe, registrations, commands, create } = virtualReadinessRig();
    probe.mockResolvedValueOnce({ supported: false, reason: "helper-failed" });
    await service.start({ session: session().session, apps: [] });
    expect(registrations.at(-1)?.virtualDisplay).toMatchObject({ state: "setup-required" });
    await service.update([]);
    expect(registrations.at(-1)?.virtualDisplay).toEqual({
      state: "ready",
      maxDisplays: 1,
      modes: READY_VIRTUAL.modes,
      customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS,
      customRefreshRate: STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS,
    });
    expect(await commands().create(READY_VIRTUAL.modes[0]!)).toEqual({
      status: "created",
      screenId: "virtual-screen-owned",
    });
    expect(create).toHaveBeenCalledOnce();
    await service.stop();
  });

  test("a failed fresh probe clears obsolete modes and denies creation", async () => {
    const { service, probe, registrations, commands, create } = virtualReadinessRig();
    await service.start({ session: session().session, apps: [] });
    probe.mockResolvedValue({ supported: false, reason: "capture-permission-required" });
    await service.update([]);
    expect(registrations.at(-1)?.virtualDisplay).toEqual({
      state: "setup-required",
      reason: "permission-required",
      modes: [],
      maxDisplays: 1,
    });
    expect(await commands().create(READY_VIRTUAL.modes[0]!)).toMatchObject({
      status: "denied",
      reason: "not-ready",
    });
    expect(create).not.toHaveBeenCalled();
    await service.stop();
  });

  test("a rejected refresh probe fails closed and a later refresh can recover", async () => {
    const { service, probe, registrations, onError } = virtualReadinessRig();
    await service.start({ session: session().session, apps: [] });
    const error = new Error("VIRTUAL_DISPLAY_PROBE_FAILED");
    probe.mockRejectedValueOnce(error);
    await service.update([]);
    expect(onError).toHaveBeenCalledWith(error);
    expect(registrations.at(-1)?.virtualDisplay).toMatchObject({
      state: "setup-required",
      reason: "adapter-unavailable",
      modes: [],
    });
    await service.update([]);
    expect(registrations.at(-1)?.virtualDisplay?.state).toBe("ready");
    await service.stop();
  });

  test("refresh preserves an active lease and its existing remove command", async () => {
    const { service, probe, registrations, commands, destroy } = virtualReadinessRig();
    await service.start({ session: session().session, apps: [] });
    await commands().create(READY_VIRTUAL.modes[0]!);
    probe.mockResolvedValue({ supported: false, reason: "helper-failed" });
    await service.update([]);
    expect(probe).toHaveBeenCalledOnce();
    expect(destroy).not.toHaveBeenCalled();
    expect(registrations.at(-1)?.virtualDisplay).toMatchObject({
      state: "ready",
      activeScreenId: "virtual-screen-owned",
    });
    expect(await commands().remove("virtual-screen-owned")).toEqual({ status: "removed" });
    await service.stop();
  });

  test("refresh does not probe or interrupt an in-flight virtual creation", async () => {
    const { service, probe, create, commands } = virtualReadinessRig();
    await service.start({ session: session().session, apps: [] });
    const originalCreate = create.getMockImplementation()!;
    let releaseCreate!: () => void;
    create.mockImplementationOnce(async (mode) => {
      await new Promise<void>((resolve) => {
        releaseCreate = resolve;
      });
      return originalCreate(mode);
    });
    const creating = commands().create(READY_VIRTUAL.modes[0]!);
    await service.update([]);
    expect(probe).toHaveBeenCalledOnce();
    releaseCreate();
    expect(await creating).toMatchObject({ status: "created" });
    await service.stop();
  });

  test("concurrent host refreshes serialize their native probes", async () => {
    const { service, probe } = virtualReadinessRig();
    await service.start({ session: session().session, apps: [] });
    let resolveProbe!: (value: Awaited<ReturnType<NativeVirtualDisplay["probe"]>>) => void;
    probe.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveProbe = resolve;
        }),
    );
    const first = service.update([]);
    const second = service.update([]);
    await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(2));
    resolveProbe(READY_VIRTUAL);
    await Promise.all([first, second]);
    expect(probe).toHaveBeenCalledTimes(3);
    await service.stop();
  });

  test("a late probe cannot replace the capability changed by creation", async () => {
    const { service, probe, registrations, commands } = virtualReadinessRig();
    await service.start({ session: session().session, apps: [] });
    let resolveProbe!: (value: Awaited<ReturnType<NativeVirtualDisplay["probe"]>>) => void;
    probe.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveProbe = resolve;
        }),
    );
    const updating = service.update([]);
    await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(2));
    await commands().create(READY_VIRTUAL.modes[0]!);
    await commands().remove("virtual-screen-owned");
    resolveProbe({ supported: false, reason: "helper-failed" });
    await updating;
    expect(registrations.at(-1)?.virtualDisplay?.state).toBe("ready");
    await service.stop();
  });

  test("stopping during a probe prevents late publication to a replacement host", async () => {
    const { service, probe, registrations } = virtualReadinessRig();
    await service.start({ session: session().session, apps: [] });
    let resolveProbe!: (value: Awaited<ReturnType<NativeVirtualDisplay["probe"]>>) => void;
    probe.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveProbe = resolve;
        }),
    );
    const updating = service.update([]);
    await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(2));
    await service.stop();
    probe.mockResolvedValue({ supported: false, reason: "unsupported-platform" });
    await service.start({ session: session().session, apps: [] });
    const replacement = registrations.at(-1);
    resolveProbe(READY_VIRTUAL);
    await updating;
    expect(registrations.at(-1)).toBe(replacement);
    expect(replacement?.virtualDisplay?.state).toBe("unsupported");
    await service.stop();
  });
});

describe("stream relay host service", () => {
  test.each([
    [true, true],
    [true, false],
    [false, false],
  ])(
    "custom creation requires advertised adapter support (%s, refresh %s)",
    async (supported, refreshSupported) => {
      let owned: { ownedId: string; screenId: string; osScreenId: string } | null = null;
      let commands: EngineVirtualDisplayCommands | undefined;
      const mode = {
        kind: "custom" as const,
        width: 390,
        height: 844,
        refreshHz: refreshSupported ? 144 : 60,
      };
      const create = vi.fn(
        async () =>
          (owned = {
            ownedId: "owner",
            screenId: "virtual-custom",
            osScreenId: "desktop-screen-42",
          }),
      );
      const service = createStreamRelayHostService({
        resolveCaptureTarget: async () => null,
        listDesktopScreens: async () =>
          owned
            ? [
                {
                  descriptor: { id: owned.osScreenId, label: "Virtual", width: 390, height: 844 },
                  target: { rawSourceId: "screen:42:0", displayId: "42" },
                },
              ]
            : [],
        createVirtualDisplay: () => ({
          probe: async () => ({
            supported: true,
            modes: [],
            ...(supported ? { customMode: STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS } : {}),
            ...(refreshSupported
              ? { customRefreshRate: STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS }
              : {}),
          }),
          create,
          current: () => owned,
          destroy: async () => {
            owned = null;
            return true;
          },
          excludedOsScreenIds: () => [],
          observeOsScreens: () => {},
          close: async () => {
            owned = null;
          },
        }),
        createHost: ({ virtualDisplay }) => {
          commands = virtualDisplay?.commands;
          expect(virtualDisplay?.capability.customMode).toEqual(
            supported ? STREAM_VIRTUAL_DISPLAY_CUSTOM_LIMITS : undefined,
          );
          expect(virtualDisplay?.capability.customRefreshRate).toEqual(
            refreshSupported ? STREAM_VIRTUAL_DISPLAY_CUSTOM_REFRESH_LIMITS : undefined,
          );
          return {
            engine: {
              getCapabilities: () => ({ encoders: ["software"] }),
              closeSourceSessions: vi.fn(),
            },
            bridge: {
              updateRegistrationAndWait: vi.fn(async () => true),
              updateRegistration: vi.fn(),
              stop: vi.fn(),
            },
            close: async () => {},
          } as unknown as DesktopStreamHost;
        },
      });
      await service.start({ session: session().session, apps: [] });
      expect(await commands!.create({ ...mode, width: 319 })).toMatchObject({
        status: "denied",
        reason: "invalid-mode",
      });
      if (!refreshSupported)
        expect(await commands!.create({ ...mode, refreshHz: 144 })).toMatchObject({
          status: "denied",
          reason: "invalid-mode",
        });
      const result = await commands!.create(mode);
      if (supported) {
        expect(result).toEqual({ status: "created", screenId: "virtual-custom" });
        expect(create).toHaveBeenCalledExactlyOnceWith(mode);
      } else {
        expect(result).toMatchObject({ status: "denied", reason: "invalid-mode" });
        expect(create).not.toHaveBeenCalled();
      }
      await service.stop();
    },
  );
  test("the validated local engine bridge retains optional owner secure authority", async () => {
    const { service } = rig();
    const bridge = session();
    try {
      await service.start({ session: bridge.session, apps: APPS });
      service.forward({
        type: "stream.engine.open.request",
        requestId: "owner-one",
        sessionId: "owner-one",
        sourceId: "desktop-screen-1",
        grant: "view",
        allowSecureDesktop: true,
      });
      expect(bridge.delivered[0]).toHaveProperty("allowSecureDesktop", true);
      service.forward({
        type: "stream.engine.open.request",
        requestId: "legacy-one",
        sessionId: "legacy-one",
        sourceId: "desktop-screen-1",
        grant: "view",
      });
      expect(bridge.delivered[1]).not.toHaveProperty("allowSecureDesktop");
    } finally {
      await service.stop();
    }
  });
  test("registers a portal-owned source without inventing an Electron OS display id", async () => {
    let owned: {
      ownedId: string;
      screenId: string;
      portal: { leaseId: string; width: number; height: number };
    } | null = null;
    let commands: EngineVirtualDisplayCommands | undefined;
    let registry: StreamSourceRegistry | undefined;
    const pipeline = { start: vi.fn() };
    const service = createStreamRelayHostService({
      resolveCaptureTarget: async () => null,
      listDesktopScreens: async () => [],
      createVirtualDisplay: () => ({
        portalPipeline: pipeline,
        probe: async () => ({
          supported: true,
          modes: [],
          automaticMode: true,
        }),
        create: async () =>
          (owned = {
            ownedId: "portal-owner-1",
            screenId: "virtual-screen-opaque-1",
            portal: { leaseId: "portal-lease-1", width: 1280, height: 720 },
          }),
        current: () => owned,
        destroy: async () => {
          owned = null;
          return true;
        },
        excludedOsScreenIds: () => [],
        observeOsScreens: () => undefined,
        close: async () => {
          owned = null;
        },
      }),
      createHost: ({ registry: sources, portalPipeline, virtualDisplay }) => {
        registry = sources;
        commands = virtualDisplay?.commands;
        expect(portalPipeline).toBe(pipeline);
        return {
          engine: {
            getCapabilities: () => ({ encoders: ["software"] }),
            closeSourceSessions: vi.fn(async () => undefined),
          },
          bridge: {
            updateRegistrationAndWait: vi.fn(async () => true),
            updateRegistration: vi.fn(),
            stop: vi.fn(),
          },
          close: async () => undefined,
        } as unknown as DesktopStreamHost;
      },
    });
    await service.start({ session: session().session, apps: [] });
    expect(await commands?.create({ width: 1280, height: 720, refreshHz: 60 })).toMatchObject({
      status: "denied",
      reason: "invalid-mode",
    });
    expect(await commands?.create({ kind: "automatic" })).toEqual({
      status: "created",
      screenId: "virtual-screen-opaque-1",
    });
    expect(registry?.listDesktopScreens()).toEqual([
      {
        id: "virtual-screen-opaque-1",
        kind: "virtual",
        label: "Virtual Screen",
        width: 1280,
        height: 720,
      },
    ]);
    expect(registry?.resolveTarget("virtual-screen-opaque-1")).toEqual({
      rawSourceId: "portal:portal-lease-1",
      portalLeaseId: "portal-lease-1",
    });
    await service.stop();
  });

  test("does not reclassify an exited helper's lingering OS screen as physical", async () => {
    let registry: StreamSourceRegistry | undefined;
    const service = createStreamRelayHostService({
      resolveCaptureTarget: async () => null,
      listDesktopScreens: async () => [
        {
          descriptor: { id: "desktop-screen-123", label: "Physical", width: 1920, height: 1080 },
          target: { rawSourceId: "screen:123:0" },
        },
        {
          descriptor: {
            id: "desktop-screen-987",
            label: "Lingering virtual",
            width: 1920,
            height: 1080,
          },
          target: { rawSourceId: "screen:987:0" },
        },
      ],
      createVirtualDisplay: () => ({
        probe: async () => ({ supported: false, reason: "helper-failed" }),
        create: async () => {
          throw new Error("unused");
        },
        destroy: async () => false,
        current: () => null,
        excludedOsScreenIds: () => ["desktop-screen-987"],
        observeOsScreens: () => undefined,
        close: async () => undefined,
      }),
      createHost: ({ registry: sourceRegistry }) => {
        registry = sourceRegistry;
        return {
          engine: { getCapabilities: () => ({ encoders: ["software"] }) },
          bridge: { updateRegistration: vi.fn() },
          close: async () => undefined,
        } as unknown as DesktopStreamHost;
      },
    });
    await service.start({ session: session().session, apps: [] });
    expect(registry?.listDesktopScreens().map((screen) => screen.id)).toEqual([
      "desktop-screen-123",
    ]);
    await service.update([]);
    expect(registry?.listDesktopScreens().map((screen) => screen.id)).toEqual([
      "desktop-screen-123",
    ]);
    await service.stop();
  });

  test("virtual create registers an exact owned screen before reply and remove refuses physical screens", async () => {
    const events: string[] = [];
    let targetDisplayId = "987";
    let owned: { ownedId: string; screenId: string; osScreenId: string } | null = null;
    let commands: EngineVirtualDisplayCommands | undefined;
    const service = createStreamRelayHostService({
      resolveCaptureTarget: async () => null,
      listDesktopScreens: async () => [
        {
          descriptor: { id: "desktop-screen-123", label: "Physical", width: 1920, height: 1080 },
          target: { rawSourceId: "screen:123:0" },
        },
        ...(owned
          ? [
              {
                descriptor: {
                  id: "desktop-screen-987",
                  label: "Amble Virtual Screen",
                  width: 1920,
                  height: 1080,
                },
                target: { rawSourceId: "screen:987:0", displayId: targetDisplayId },
              },
            ]
          : []),
      ],
      createVirtualDisplay: () => ({
        probe: async () => ({
          supported: true,
          modes: [{ width: 1920, height: 1080, refreshHz: 60 }],
        }),
        create: async () => {
          owned = {
            ownedId: "owned-1",
            screenId: "virtual-screen-generation-1",
            osScreenId: "desktop-screen-987",
          };
          events.push("created");
          return owned;
        },
        destroy: async (id) => {
          if (owned?.ownedId !== id) return false;
          owned = null;
          events.push("destroyed");
          return true;
        },
        current: () => owned,
        excludedOsScreenIds: () => [],
        observeOsScreens: () => undefined,
        close: async () => {
          owned = null;
        },
      }),
      createHost: ({ virtualDisplay }) => {
        commands = virtualDisplay?.commands;
        return {
          engine: {
            getCapabilities: () => ({ encoders: ["software"] }),
            closeSourceSessions: async (sourceId: string) => {
              events.push(`retired:${sourceId}`);
            },
          },
          bridge: {
            updateRegistrationAndWait: async (input: EngineRegistration) => {
              events.push(
                `registered:${
                  input.desktopScreens?.find((screen) => screen.kind === "virtual")?.id ?? "none"
                }`,
              );
              return true;
            },
            updateRegistration: vi.fn(),
            stop: vi.fn(),
          },
          close: async () => undefined,
        } as unknown as DesktopStreamHost;
      },
    });
    await service.start({ session: session().session, apps: [] });
    expect(commands).toBeDefined();
    expect(await commands!.create({ width: 1920, height: 1080, refreshHz: 60 })).toEqual({
      status: "created",
      screenId: "virtual-screen-generation-1",
    });
    expect(events).toEqual(["created", "registered:virtual-screen-generation-1"]);
    expect(await commands!.create({ width: 1920, height: 1080, refreshHz: 60 })).toMatchObject({
      status: "denied",
      reason: "busy",
    });
    expect(await commands!.remove("desktop-screen-123")).toMatchObject({
      status: "denied",
      reason: "not-owned",
    });
    expect(await commands!.remove("virtual-screen-generation-1")).toEqual({ status: "removed" });
    expect(events).toEqual([
      "created",
      "registered:virtual-screen-generation-1",
      "retired:virtual-screen-generation-1",
      "destroyed",
      "registered:none",
    ]);
    targetDisplayId = "123";
    expect(await commands!.create({ width: 1920, height: 1080, refreshHz: 60 })).toMatchObject({
      status: "denied",
      reason: "create-failed",
    });
    expect(events.slice(-3)).toEqual([
      "created",
      "retired:virtual-screen-generation-1",
      "destroyed",
    ]);
    await service.stop();
  });

  test("start registers resolved sources and replaces the previous host", async () => {
    const { service, hosts } = rig();
    await service.start({ session: session().session, apps: APPS });
    expect(service.isActive()).toBe(true);
    expect(hosts[0]!.registrations[0]!.sources).toEqual([UNITY_SOURCE]);

    await service.start({
      session: session().session,
      apps: [...APPS, { id: "doc", kind: "file", targetRef: "unresolved" }],
    });
    expect(hosts).toHaveLength(2);
    expect(hosts[0]!.closed).toBe(true);
    expect(hosts[1]!.closed).toBe(false);
    // The replacement retains saved apps without a capture window; the close
    // path announced an empty registry before the replacement registered.
    expect(hosts[1]!.registrations[0]!.sources).toEqual([
      UNITY_SOURCE,
      {
        sourceId: "doc",
        kind: "file",
        title: "File",
        available: false,
        controlAvailable: false,
      },
    ]);
    expect(hosts[0]!.registrations.at(-1)!.sources).toEqual([]);
    await service.stop();
  });

  test("a topology event denies input before enumeration and resumes on a fresh exact target", async () => {
    let registry: StreamSourceRegistry | undefined;
    let releaseEnumeration: (() => void) | null = null;
    let screens: ScreenFixture[] = [
      {
        descriptor: { id: "desktop-screen-42", label: "Screen 1", width: 1440, height: 900 },
        target: {
          rawSourceId: "screen:0:0",
          displayId: "42",
          screenBounds: { x: 100, y: 50, width: 1440, height: 900 },
        },
      },
    ];
    let emitTopology = (): (() => void) => () => {};
    const seen: string[] = [];
    const service = createStreamRelayHostService({
      resolveCaptureTarget: async () => null,
      listDesktopScreens: async () => {
        if (releaseEnumeration)
          await new Promise<void>((resolve) => {
            const previous = releaseEnumeration!;
            releaseEnumeration = () => {
              previous();
              resolve();
            };
          });
        return screens;
      },
      onScreenTopologyChange: (listener) => {
        emitTopology = listener;
        return () => {
          emitTopology = () => {};
        };
      },
      createHost: ({ registry: sourceRegistry }) => {
        registry = sourceRegistry;
        registry.onDesktopTopologyChange(() => {
          seen.push(registry!.resolveTarget("desktop-screen-42") ? "confirmed" : "uncertain");
        });
        return {
          engine: { getCapabilities: () => ({ encoders: ["software"] }) },
          bridge: { updateRegistration: vi.fn() },
          close: async () => undefined,
        } as unknown as DesktopStreamHost;
      },
    });
    await service.start({ session: session().session, apps: [] });
    expect(registry?.resolveTarget("desktop-screen-42")).toMatchObject({ displayId: "42" });
    expect(seen).toEqual([]);

    // Hold the enumeration open so only the synchronous invalidation can fire.
    releaseEnumeration = () => {};
    screens = [
      {
        descriptor: { id: "desktop-screen-42", label: "Screen 1", width: 1920, height: 1080 },
        target: {
          rawSourceId: "screen:0:0",
          displayId: "42",
          screenBounds: { x: 200, y: 100, width: 2880, height: 1800 },
        },
      },
    ];
    emitTopology();
    // Denied synchronously, before any enumeration result exists.
    expect(registry?.desktopScreensUncertain()).toBe(true);
    expect(registry?.resolveTarget("desktop-screen-42")).toBeNull();
    // The id stays listed so the viewer's source and open path are unchanged.
    expect(registry?.listDesktopScreens()).toHaveLength(1);
    expect(seen).toEqual(["uncertain"]);

    releaseEnumeration();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(registry?.desktopScreensUncertain()).toBe(false);
    expect(registry?.resolveTarget("desktop-screen-42")?.screenBounds).toEqual({
      x: 200,
      y: 100,
      width: 2880,
      height: 1800,
    });
    expect(seen).toEqual(["uncertain", "confirmed"]);
    await service.stop();
  });

  test("a removed screen stays unconfirmed instead of resolving to another display", async () => {
    let registry: StreamSourceRegistry | undefined;
    let screens: ScreenFixture[] = [
      {
        descriptor: { id: "desktop-screen-42", label: "Screen 1", width: 1440, height: 900 },
        target: {
          rawSourceId: "screen:0:0",
          displayId: "42",
          screenBounds: { x: 100, y: 50, width: 1440, height: 900 },
        },
      },
    ];
    let emitTopology = (): (() => void) => () => {};
    const service = createStreamRelayHostService({
      resolveCaptureTarget: async () => null,
      listDesktopScreens: async () => screens,
      onScreenTopologyChange: (listener) => {
        emitTopology = listener;
        return () => {
          emitTopology = () => {};
        };
      },
      createHost: ({ registry: sourceRegistry }) => {
        registry = sourceRegistry;
        return {
          engine: { getCapabilities: () => ({ encoders: ["software"] }) },
          bridge: { updateRegistration: vi.fn() },
          close: async () => undefined,
        } as unknown as DesktopStreamHost;
      },
    });
    await service.start({ session: session().session, apps: [] });

    // The selected display is gone and a different one remains.
    screens = [
      {
        descriptor: { id: "desktop-screen-99", label: "Screen 2", width: 1920, height: 1080 },
        target: {
          rawSourceId: "screen:1:0",
          displayId: "99",
          screenBounds: { x: 0, y: 0, width: 1920, height: 1080 },
        },
      },
    ];
    emitTopology();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(registry?.listDesktopScreens().map((screen) => screen.id)).toEqual([
      "desktop-screen-99",
    ]);
    expect(registry?.resolveTarget("desktop-screen-42")).toBeNull();
    expect(registry?.desktopScreensUncertain()).toBe(false);
    await service.stop();
  });

  test("a stale enumeration cannot publish geometry over a newer one", async () => {
    let registry: StreamSourceRegistry | undefined;
    const gates: Array<() => void> = [];
    let call = 0;
    let emitTopology = (): (() => void) => () => {};
    const service = createStreamRelayHostService({
      resolveCaptureTarget: async () => null,
      listDesktopScreens: async () => {
        call += 1;
        const mine = call;
        if (mine > 1) await new Promise<void>((resolve) => gates.push(resolve));
        return [
          {
            descriptor: { id: "desktop-screen-42", label: "S", width: mine * 100, height: 900 },
            target: {
              rawSourceId: "screen:0:0",
              displayId: "42",
              screenBounds: { x: 0, y: 0, width: mine * 100, height: 900 },
            },
          },
        ];
      },
      onScreenTopologyChange: (listener) => {
        emitTopology = listener;
        return () => {
          emitTopology = () => {};
        };
      },
      createHost: ({ registry: sourceRegistry }) => {
        registry = sourceRegistry;
        return {
          engine: { getCapabilities: () => ({ encoders: ["software"] }) },
          bridge: { updateRegistration: vi.fn() },
          close: async () => undefined,
        } as unknown as DesktopStreamHost;
      },
    });
    await service.start({ session: session().session, apps: [] });

    // Two topology events; the first enumeration is still pending.
    emitTopology();
    emitTopology();
    expect(gates).toHaveLength(2);
    // Let the newer enumeration finish first, then the older one.
    gates[1]!();
    await new Promise((resolve) => setTimeout(resolve, 0));
    gates[0]!();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(registry?.resolveTarget("desktop-screen-42")?.screenBounds?.width).toBe(300);
    await service.stop();
  });

  test("stopping unsubscribes from topology so a later event cannot refresh a dead host", async () => {
    let screens = 0;
    let emitTopology = (): (() => void) => () => {};
    const service = createStreamRelayHostService({
      resolveCaptureTarget: async () => null,
      listDesktopScreens: async () => {
        screens += 1;
        return [];
      },
      onScreenTopologyChange: (listener) => {
        emitTopology = listener;
        return () => {
          emitTopology = () => {};
        };
      },
      createHost: () =>
        ({
          engine: { getCapabilities: () => ({ encoders: ["software"] }) },
          bridge: { updateRegistration: vi.fn() },
          close: async () => undefined,
        }) as unknown as DesktopStreamHost,
    });
    await service.start({ session: session().session, apps: [] });
    await service.stop();
    const afterStop = screens;
    emitTopology();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screens).toBe(afterStop);
  });

  test("forward validates daemon commands and delivers them to the active session", async () => {
    const { service } = rig();
    const active = session();
    await service.start({ session: active.session, apps: APPS });

    service.forward({
      type: "stream.engine.open.request",
      requestId: "open-1",
      sessionId: "engine-1",
      sourceId: "unity-game",
      grant: "view",
    });
    expect(active.delivered).toHaveLength(1);

    service.forward({ type: "stream.engine.stop", payload: { sessionId: "engine-1" } });
    expect(active.delivered).toHaveLength(2);

    service.forward({
      type: "stream.engine.virtual.create.request",
      requestId: "virtual-1",
      mode: { width: 1920, height: 1080, refreshHz: 60 },
    });
    expect(active.delivered).toHaveLength(3);

    service.forward({ type: "totally.unknown", payload: {} });
    service.forward({
      type: "stream.engine.register.request",
      requestId: "register-1",
      sources: [],
      capabilities: { encoders: ["software"] },
    });
    expect(active.delivered).toHaveLength(3);

    await service.stop();
    service.forward({ type: "stream.engine.stop", payload: { sessionId: "engine-1" } });
    expect(active.delivered).toHaveLength(3);
  });

  test("update refreshes sources and re-announces through the active bridge", async () => {
    const { service, hosts } = rig();
    await service.start({ session: session().session, apps: APPS });
    const host = hosts[0]!;

    await service.update([]);
    expect(host.registrations.at(-1)!.sources).toEqual([]);
    expect(host.closed).toBe(false);

    await service.update(APPS);
    expect(host.registrations.at(-1)!.sources).toEqual([UNITY_SOURCE]);
    await service.stop();
    expect(host.closed).toBe(true);
  });
});
