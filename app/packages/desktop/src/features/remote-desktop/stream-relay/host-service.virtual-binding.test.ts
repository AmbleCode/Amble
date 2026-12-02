import { describe, expect, test, vi } from "vitest";
import type { StreamDesktopScreen } from "@getpaseo/protocol/whole-desktop";
import type { DesktopStreamHost } from "./desktop-stream-host.js";
import { matchWindowsDesktopScreens } from "./desktop-screens.js";
import type { EngineRegistration, EngineVirtualDisplayCommands } from "./engine-bridge.js";
import { createStreamRelayHostService } from "./host-service.js";
import type { StreamSourceRegistry } from "./source-registry.js";
import type { NativeVirtualDisplay } from "./virtual-display/index.js";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function rig(physical: boolean) {
  let owned: ReturnType<NativeVirtualDisplay["current"]> = null;
  let commands!: EngineVirtualDisplayCommands;
  let registry!: StreamSourceRegistry;
  let topology = () => {};
  let position = { x: -1920, y: 120 };
  let virtualFirst = false;
  const enumerate = () => {
    const displays = [
      ...(physical ? [{ id: 123, bounds: { x: 0, y: 0, width: 2560, height: 1440 } }] : []),
      ...(owned ? [{ id: 987, bounds: { ...position, width: 1920, height: 1080 } }] : []),
    ];
    if (virtualFirst) displays.reverse();
    return matchWindowsDesktopScreens({
      displays,
      sources: displays.toReversed().map((display, index) => ({
        id: `screen:${index}:0`,
        name: `Screen ${index + 1}`,
        display_id: String(display.id),
      })),
      dipToScreenPoint: (point) => point,
    }).screens;
  };
  const listScreens = vi.fn(async () => enumerate());
  const destroy = vi.fn(async () => {
    owned = null;
    return true;
  });
  const registrations: EngineRegistration[] = [];
  const closeSourceSessions = vi.fn(async () => {});
  const service = createStreamRelayHostService({
    resolveCaptureTarget: async () => null,
    listDesktopScreens: listScreens,
    onScreenTopologyChange: (listener) => {
      topology = listener;
      return () => {
        topology = () => {};
      };
    },
    createVirtualDisplay: () => ({
      probe: async () => ({
        supported: true,
        modes: [{ width: 1920, height: 1080, refreshHz: 60 }],
      }),
      create: async () => {
        owned = {
          ownedId: "lease",
          screenId: "virtual-screen-lease",
          osScreenId: "desktop-screen-987",
        };
        return owned;
      },
      current: () => owned,
      destroy,
      excludedOsScreenIds: () => (owned ? [owned.osScreenId!] : []),
      observeOsScreens: () => {},
      close: async () => {
        owned = null;
      },
    }),
    createHost: ({ registry: sources, virtualDisplay }) => {
      registry = sources;
      commands = virtualDisplay!.commands;
      return {
        engine: {
          getCapabilities: () => ({ encoders: ["software"] }),
          closeSourceSessions,
        },
        bridge: {
          updateRegistration: (input: EngineRegistration) => {
            registrations.push(input);
          },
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
    listScreens,
    enumerate,
    destroy,
    registrations,
    closeSourceSessions,
    commands: () => commands,
    registry: () => registry,
    topology: () => topology(),
    move: () => {
      virtualFirst = true;
      position = { x: 2560, y: -1080 };
    },
  };
}

const mode = { width: 1920, height: 1080, refreshHz: 60 };
const session = () => ({ send: vi.fn(), onMessage: () => () => {}, deliver: vi.fn() });
const isPhysicalScreen = (screen: { descriptor: StreamDesktopScreen }) =>
  screen.descriptor.id === "desktop-screen-123";

describe("Windows virtual-screen binding", () => {
  test.each([false, true])(
    "binds the owned display with physical monitor=%s and after reordering",
    async (physical) => {
      const r = rig(physical);
      await r.service.start({ session: session(), apps: [] });
      try {
        expect(await r.commands().create(mode)).toEqual({
          status: "created",
          screenId: "virtual-screen-lease",
        });
        expect(r.registry().resolveTarget("virtual-screen-lease")).toEqual({
          rawSourceId: "screen:os:987",
          displayId: "987",
          screenBounds: { x: -1920, y: 120, width: 1920, height: 1080 },
        });
        r.move();
        await r.service.update([]);
        expect(r.registry().resolveTarget("virtual-screen-lease")).toEqual({
          rawSourceId: "screen:os:987",
          displayId: "987",
          screenBounds: { x: 2560, y: -1080, width: 1920, height: 1080 },
        });
        expect(
          r
            .registry()
            .listDesktopScreens()
            .find((screen) => screen.kind === "virtual")?.id,
        ).toBe("virtual-screen-lease");
        expect(r.destroy).not.toHaveBeenCalled();
      } finally {
        await r.service.stop();
      }
    },
  );

  test.each([false, true])(
    "creation waits for the latest topology mapping with physical monitor=%s",
    async (physical) => {
      const r = rig(physical);
      await r.service.start({ session: session(), apps: [] });
      const older = deferred();
      const newer = deferred();
      r.listScreens
        .mockImplementationOnce(async () => {
          await older.promise;
          return r.enumerate();
        })
        .mockImplementationOnce(async () => {
          await newer.promise;
          return r.enumerate();
        });
      let settled = false;
      const creation = r
        .commands()
        .create(mode)
        .then((result) => {
          settled = true;
          return result;
        });
      try {
        await vi.waitFor(() => expect(r.listScreens).toHaveBeenCalledTimes(2));
        r.move();
        r.topology();
        older.resolve();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(settled).toBe(false);
        expect(r.destroy).not.toHaveBeenCalled();
        expect(r.registry().resolveTarget("virtual-screen-lease")).toBeNull();
        newer.resolve();
        expect(await creation).toEqual({ status: "created", screenId: "virtual-screen-lease" });
        expect(r.registry().resolveTarget("virtual-screen-lease")?.screenBounds?.x).toBe(2560);
        expect(
          r.registrations.at(-1)?.desktopScreens?.find((screen) => screen.kind === "virtual")?.id,
        ).toBe("virtual-screen-lease");
      } finally {
        older.resolve();
        newer.resolve();
        await creation;
        await r.service.stop();
      }
    },
  );

  test("creation denies a latest mapping that no longer contains its owned display", async () => {
    const r = rig(true);
    await r.service.start({ session: session(), apps: [] });
    const older = deferred();
    const newer = deferred();
    r.listScreens
      .mockImplementationOnce(async () => {
        await older.promise;
        return r.enumerate();
      })
      .mockImplementationOnce(async () => {
        await newer.promise;
        return r.enumerate().filter(isPhysicalScreen);
      });
    const creation = r.commands().create(mode);
    try {
      await vi.waitFor(() => expect(r.listScreens).toHaveBeenCalledTimes(2));
      r.topology();
      older.resolve();
      newer.resolve();
      expect(await creation).toMatchObject({ status: "denied", reason: "create-failed" });
      expect(r.registry().resolveTarget("virtual-screen-lease")).toBeNull();
      expect(
        r
          .registry()
          .listDesktopScreens()
          .filter((screen: StreamDesktopScreen) => screen.kind === "virtual"),
      ).toEqual([]);
    } finally {
      older.resolve();
      newer.resolve();
      await creation;
      await r.service.stop();
    }
  });

  test("a superseded missing-screen snapshot cannot destroy the newly confirmed display", async () => {
    const r = rig(true);
    await r.service.start({ session: session(), apps: [] });
    const retirement = deferred();
    try {
      expect(await r.commands().create(mode)).toMatchObject({ status: "created" });
      r.closeSourceSessions.mockImplementationOnce(() => retirement.promise);
      r.listScreens.mockImplementationOnce(async () => r.enumerate().filter(isPhysicalScreen));
      r.topology();
      await vi.waitFor(() => expect(r.closeSourceSessions).toHaveBeenCalled());
      r.move();
      r.topology();
      await vi.waitFor(() =>
        expect(r.registry().resolveTarget("virtual-screen-lease")?.screenBounds?.x).toBe(2560),
      );
      retirement.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(r.destroy).not.toHaveBeenCalled();
      expect(r.registry().resolveTarget("virtual-screen-lease")?.displayId).toBe("987");
    } finally {
      retirement.resolve();
      await r.service.stop();
    }
  });
});
