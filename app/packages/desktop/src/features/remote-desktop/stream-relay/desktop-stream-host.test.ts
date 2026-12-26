import { describe, expect, test, vi } from "vitest";
import type { EngineBridgeInbound, EngineBridgeOutbound } from "./engine-bridge.js";
import { createDesktopStreamHost, createHostInputSink } from "./desktop-stream-host.js";
import { StreamSourceRegistry } from "./source-registry.js";
vi.mock("electron-log/main", () => ({ default: { info: vi.fn() } }));

vi.mock("electron", () => ({
  clipboard: { readText: vi.fn(() => ""), writeText: vi.fn() },
  BrowserWindow: vi.fn(),
  desktopCapturer: { getSources: vi.fn(async () => []) },
  ipcMain: { on: vi.fn(), removeListener: vi.fn() },
  powerMonitor: { on: vi.fn(), off: vi.fn() },
}));

function rig() {
  const sent: EngineBridgeOutbound[] = [];
  let listener: ((message: EngineBridgeInbound) => void) | undefined;
  const session = {
    send: (message: EngineBridgeOutbound) => sent.push(message),
    onMessage: (next: (message: EngineBridgeInbound) => void) => {
      listener = next;
      return () => {
        listener = undefined;
      };
    },
  };
  const registry = new StreamSourceRegistry(async () => ({ rawSourceId: "window:12:0" }));
  return {
    session,
    sent,
    registry,
    deliver: (message: EngineBridgeInbound) => listener?.(message),
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("desktop stream host composition", () => {
  test("Store composition withholds native input and clipboard while retaining screen capture", async () => {
    const { registry } = rig();
    registry.setDesktopScreens([
      {
        descriptor: { id: "physical", label: "Display", width: 1280, height: 720 },
        target: { rawSourceId: "screen:1:0", portalLeaseId: "test-lease" },
      },
    ]);
    const applyInput = vi.fn(() => ({ status: "accepted" as const }));
    const start = vi.fn(async () => ({
      applyInput,
      signal: () => true,
      stop: async () => undefined,
    }));
    const host = createDesktopStreamHost({
      registry,
      platform: "darwin",
      nativeInputAllowed: false,
      isHostLocked: () => false,
      capabilities: {
        encoders: ["software"],
        pointerSpace: "normalized",
        textInput: true,
        nativeClipboard: true,
      },
      portalPipeline: { start },
    });
    try {
      expect(host.engine.getCapabilities()).toMatchObject({ nativeClipboard: false });
      expect(host.engine.getCapabilities().pointerSpace).toBeUndefined();
      expect(host.engine.getCapabilities().textInput).toBeUndefined();
      const opened = host.engine.openSession({
        deviceId: "paired",
        paired: true,
        sourceId: "physical",
        grant: "control",
      });
      if (opened.status !== "opened") throw new Error("expected viewable screen");
      await flush();
      expect(start).toHaveBeenCalledOnce();
      expect(host.engine.sendInput(opened.session.sessionId, { kind: "key", key: "a" })).toEqual({
        status: "denied",
        code: "STREAM_INPUT_DENIED",
      });
      expect(applyInput).not.toHaveBeenCalled();
    } finally {
      await host.close();
    }
  });
  test("pointer modes follow the platform and are withheld without native input", async () => {
    const { registry } = rig();
    const modes = async (platform: NodeJS.Platform, nativeInputAllowed: boolean) => {
      const host = createDesktopStreamHost({ registry, platform, nativeInputAllowed });
      try {
        return host.engine.getCapabilities().pointerModes;
      } finally {
        await host.close();
      }
    };
    expect(await modes("darwin", true)).toEqual(["relative"]);
    expect(await modes("win32", true)).toContain("relative");
    expect(await modes("linux", true)).toBeUndefined();
    expect(await modes("win32", false)).toBeUndefined();
    expect(await modes("darwin", false)).toBeUndefined();
  });

  const portalScreen = {
    descriptor: {
      id: "portal-screen",
      kind: "virtual" as const,
      label: "Virtual Screen",
      width: 1280,
      height: 720,
    },
    target: { rawSourceId: "portal:lease-1", portalLeaseId: "lease-1" },
  };

  test("Linux offers a live bitrate change only when a portal pipeline can prove support", async () => {
    const { registry } = rig();
    registry.setDesktopScreens([portalScreen]);
    // Pin the base capabilities so the result does not depend on the OS running the test.
    const base = {
      registry,
      platform: "linux" as const,
      isHostLocked: () => false,
      capabilities: {
        encoders: ["software" as const],
        softwareFallback: true,
        maxFrameRate: 120,
        videoPreferences: ["detail" as const, "motion" as const],
      },
    };
    const none = createDesktopStreamHost(base);
    const withoutSeam = createDesktopStreamHost({
      ...base,
      portalPipeline: { start: vi.fn() },
    });
    const withPortal = createDesktopStreamHost({
      ...base,
      portalPipeline: { supportsLiveBitrate: () => true, start: vi.fn() },
    });
    try {
      expect(none.engine.getCapabilities().liveBitrateUpdate).toBeUndefined();
      expect(withoutSeam.engine.getCapabilities().liveBitrateUpdate).toBeUndefined();
      expect(withPortal.engine.getCapabilities().liveBitrateUpdate).toBe(true);
      // Nothing else changes: no native text, direct input or clipboard on Linux.
      const capabilities = withPortal.engine.getCapabilities();
      expect(capabilities.textInput).toBeUndefined();
      expect(capabilities.directInput).toBeUndefined();
      expect(capabilities.nativeClipboard).toBe(false);
    } finally {
      await Promise.all([none.close(), withoutSeam.close(), withPortal.close()]);
    }
  });

  test("a portal screen routes live bitrate to the portal owner and rechecks it per change", async () => {
    const { registry } = rig();
    registry.setDesktopScreens([portalScreen]);
    const updateBitrate = vi.fn(async (kbps: number | null) => ({
      status: "applied" as const,
      maxBitrateKbps: kbps,
      effectiveMaxBitrateKbps: kbps ?? 50_000,
    }));
    const supports = vi.fn(() => true);
    const host = createDesktopStreamHost({
      registry,
      platform: "linux",
      isHostLocked: () => false,
      portalPipeline: {
        supportsLiveBitrate: supports,
        start: async () => ({
          applyInput: () => ({ status: "accepted" as const }),
          signal: () => true,
          stop: async () => undefined,
          updateBitrate,
        }),
      },
    });
    try {
      const opened = host.engine.openSession({
        deviceId: "paired",
        paired: true,
        sourceId: "portal-screen",
        grant: "view",
      });
      if (opened.status !== "opened") throw new Error("expected viewable portal screen");
      await flush();
      expect(opened.session.liveBitrateUpdate).toBe(true);
      expect(supports).toHaveBeenCalledWith("portal-screen");
      await expect(
        host.engine.updateBitrate(opened.session.sessionId, 5000),
      ).resolves.toMatchObject({ status: "applied" });
      expect(updateBitrate).toHaveBeenCalledExactlyOnceWith(5000);
    } finally {
      await host.close();
    }
  });

  test("only supported OS adapters advertise optional committed text", async () => {
    const { registry } = rig();
    const host = createDesktopStreamHost({ registry });
    try {
      expect(host.engine.getCapabilities().textInput === true).toBe(
        process.platform === "win32" || process.platform === "darwin",
      );
      expect(host.engine.getCapabilities().videoPreferences).toEqual(["detail", "motion"]);
      expect(host.engine.getCapabilities().appDocumentLaunch).toBe(true);
    } finally {
      await host.close();
    }
  });
  test("checks Electron's lock state again before sending screen input", async () => {
    const { registry } = rig();
    registry.setDesktopScreens([
      {
        descriptor: { id: "physical", label: "Display", width: 1280, height: 720 },
        target: { rawSourceId: "screen:1:0", portalLeaseId: "test-lease" },
      },
    ]);
    let locked = false;
    const applyInput = vi.fn(() => ({ status: "accepted" as const }));
    const host = createDesktopStreamHost({
      registry,
      isHostLocked: () => locked,
      portalPipeline: {
        start: async () => ({ applyInput, signal: () => true, stop: async () => undefined }),
      },
    });
    try {
      const opened = host.engine.openSession({
        deviceId: "paired-device",
        paired: true,
        sourceId: "physical",
        grant: "control",
      });
      if (opened.status !== "opened") throw new Error("expected screen session");
      await flush();
      locked = true;
      expect(host.engine.sendInput(opened.session.sessionId, { kind: "key", key: "a" })).toEqual({
        status: "denied",
        code: "STREAM_INPUT_DENIED",
      });
      expect(applyInput).not.toHaveBeenCalled();
      locked = false;
      expect(host.engine.sendInput(opened.session.sessionId, { kind: "key", key: "a" })).toEqual({
        status: "accepted",
      });
      expect(applyInput).toHaveBeenCalledOnce();
    } finally {
      await host.close();
    }
  });

  test.each(["darwin", "win32"] as const)(
    "locked %s input needs fresh per-event desktop consent and a control grant",
    async (platform) => {
      const { registry } = rig();
      registry.setDesktopScreens([
        {
          descriptor: { id: "physical", label: "Display", width: 1280, height: 720 },
          target: { rawSourceId: "screen:1:0", portalLeaseId: "test-lease" },
        },
      ]);
      const applyInput = vi.fn(() => ({ status: "accepted" as const }));
      const host = createDesktopStreamHost({
        registry,
        platform,
        isHostLocked: () => true,
        portalPipeline: {
          start: async () => ({ applyInput, signal: () => true, stop: async () => undefined }),
        },
      });
      try {
        for (const grant of ["view", "control"] as const) {
          const opened = host.engine.openSession({
            deviceId: "paired",
            paired: true,
            sourceId: "physical",
            grant,
          });
          if (opened.status !== "opened") throw new Error("expected screen");
          await flush();
          const event = { kind: "key" as const, key: "a" };
          expect(host.engine.sendInput(opened.session.sessionId, event)).toMatchObject({
            status: "denied",
          });
          expect(host.engine.sendInput(opened.session.sessionId, event, true)).toMatchObject({
            status: platform === "darwin" && grant === "control" ? "accepted" : "denied",
          });
          expect(host.engine.sendInput(opened.session.sessionId, event, false)).toMatchObject({
            status: "denied",
          });
          host.engine.closeSession(opened.session.sessionId);
          expect(host.engine.sendInput(opened.session.sessionId, event, true)).toMatchObject({
            status: "denied",
          });
        }
        expect(applyInput).toHaveBeenCalledTimes(platform === "darwin" ? 1 : 0);
      } finally {
        await host.close();
      }
    },
  );

  test("Linux input fails closed until the portal EIS session is bound", () => {
    const input = createHostInputSink("linux");
    expect(input.applyInput("portal-session", { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    expect(
      input.applyInput("portal-session", {
        kind: "pointer",
        x: 8192,
        y: 8192,
        space: "normalized",
      }),
    ).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
    input.close?.();
  });

  test("registers sources and reports a failed capture back to the daemon session", async () => {
    const { session, sent, registry, deliver } = rig();
    await registry.refresh([
      { id: "unity-game", kind: "unity-project", targetRef: "C:/Projects/MyGame" },
    ]);
    const host = createDesktopStreamHost({ registry, session });

    expect(sent[0]).toMatchObject({
      type: "stream.engine.register.request",
      sources: [{ sourceId: "unity-game", kind: "unity-project" }],
      capabilities: { encoders: ["software"] },
    });

    deliver({
      type: "stream.engine.open.request",
      requestId: "open-1",
      sessionId: "engine-1",
      sourceId: "unity-game",
      grant: "control",
    });
    await flush();

    // The mocked Electron window cannot run the capture page, so the pipeline
    // start rejects and the session retires daemon-side instead of faking media.
    expect(sent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "stream.engine.open.response",
          payload: expect.objectContaining({
            requestId: "open-1",
            sessionId: "engine-1",
            result: expect.objectContaining({ status: "opened" }),
          }),
        }),
        {
          type: "stream.engine.ended",
          payload: { sessionId: "engine-1", reason: "capture-error" },
        },
      ]),
    );

    await host.close();
  });
});
