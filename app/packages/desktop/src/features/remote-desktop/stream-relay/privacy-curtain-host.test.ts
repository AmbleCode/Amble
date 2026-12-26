import { describe, expect, test, vi } from "vitest";
import type { EngineBridgeInbound, EngineBridgeOutbound } from "./engine-bridge.js";
import { createDesktopStreamHost } from "./desktop-stream-host.js";
import { StreamSourceRegistry } from "./source-registry.js";
import type { PrivacyCurtain } from "./privacy-curtain.js";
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
  return { session, sent, registry, deliver: (m: EngineBridgeInbound) => listener?.(m) };
}
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function fakeCurtain() {
  const requests: string[] = [];
  const curtain: PrivacyCurtain = {
    request: vi.fn(async (action) => {
      requests.push(action);
      return { status: "applied" as const, active: action === "engage" };
    }),
    close: vi.fn(),
  };
  return { curtain, requests };
}

describe("host privacy curtain composition", () => {
  test.each(["win32", "linux"] as const)(
    "%s never advertises a cover, so no control is shown",
    (platform) => {
      const { registry } = rig();
      const host = createDesktopStreamHost({
        registry,
        platform,
        isHostLocked: () => false,
        capabilities: { encoders: ["software"] },
      });
      try {
        expect(host.engine.getCapabilities().privacyCurtain).toBeUndefined();
      } finally {
        void host.close();
      }
    },
  );

  test("a Mac without the helper does not advertise it either", () => {
    const { registry } = rig();
    const host = createDesktopStreamHost({
      registry,
      platform: "darwin",
      privacyCurtain: null,
      isHostLocked: () => false,
      capabilities: { encoders: ["software"], privacyCurtain: true },
    });
    try {
      expect(host.engine.getCapabilities().privacyCurtain).toBeUndefined();
    } finally {
      void host.close();
    }
  });

  test("a Mac with the helper advertises it, answers the daemon, and lifts when the bridge stops", async () => {
    const { registry, session, sent, deliver } = rig();
    const { curtain, requests } = fakeCurtain();
    const host = createDesktopStreamHost({
      registry,
      session,
      platform: "darwin",
      privacyCurtain: curtain,
      isHostLocked: () => false,
      capabilities: { encoders: ["software"] },
    });
    try {
      expect(host.engine.getCapabilities().privacyCurtain).toBe(true);
      deliver({
        type: "stream.engine.privacy-curtain.request",
        requestId: "r1",
        action: "engage",
      });
      await flush();
      expect(sent).toContainEqual({
        type: "stream.engine.privacy-curtain.response",
        payload: { requestId: "r1", result: { status: "applied", active: true } },
      });
      host.bridge?.stop();
      await flush();
      expect(requests).toEqual(["engage", "release"]);
    } finally {
      await host.close();
    }
    expect(curtain.close).toHaveBeenCalled();
  });

  test("a host without a cover answers the daemon with unsupported and never covers", async () => {
    const { registry, session, sent, deliver } = rig();
    const host = createDesktopStreamHost({
      registry,
      session,
      platform: "win32",
      isHostLocked: () => false,
      capabilities: { encoders: ["software"] },
    });
    try {
      deliver({
        type: "stream.engine.privacy-curtain.request",
        requestId: "r2",
        action: "engage",
      });
      await flush();
      expect(sent).toContainEqual({
        type: "stream.engine.privacy-curtain.response",
        payload: {
          requestId: "r2",
          result: { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unsupported" },
        },
      });
    } finally {
      await host.close();
    }
  });
});
