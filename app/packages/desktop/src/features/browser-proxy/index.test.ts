import { BrowserProxyStatusSnapshotSchema } from "@getpaseo/protocol/browser-proxy-status";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { TunnelWireConnection } from "./internal/tunnel-transport.js";

const electron = vi.hoisted(() => {
  const sessions = new Map<string, ReturnType<typeof createSession>>();
  const sent: Array<{ channel: string; payload: unknown }> = [];
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();

  function createSession() {
    let proxyRules = "";
    return {
      setProxy: async (config: { proxyRules: string }) => {
        proxyRules = config.proxyRules;
      },
      closeAllConnections: async () => {},
      resolveProxy: async () => `SOCKS5 ${proxyRules.replace("socks5://", "")}`,
      setPermissionCheckHandler: vi.fn(),
      setPermissionRequestHandler: vi.fn(),
    };
  }

  const window = {
    isDestroyed: () => false,
    webContents: {
      send: (channel: string, payload: unknown) => {
        sent.push({ channel, payload });
        if (channel !== "paseo:event:browser-proxy-ticket-request") return;
        const { requestId } = payload as { requestId: string };
        queueMicrotask(() => {
          handlers.get("paseo:browser-proxy:deliver-ticket")?.({}, { requestId, ticket: "t" });
        });
      },
    },
  };

  return {
    sessions,
    sent,
    handlers,
    module: {
      BrowserWindow: { getAllWindows: () => [window] },
      dialog: { showMessageBox: vi.fn() },
      ipcMain: { handle: vi.fn() },
      session: {
        fromPartition: (partition: string) => {
          let existing = sessions.get(partition);
          if (!existing) {
            existing = createSession();
            sessions.set(partition, existing);
          }
          return existing;
        },
      },
    },
  };
});

vi.mock("electron", () => electron.module);
vi.mock("electron-log/main", () => ({ default: { info: vi.fn(), warn: vi.fn() } }));

import { createElectronBrowserProxyController } from "./index.js";

const wire: TunnelWireConnection = {
  ready: {
    maxFramePayloadBytes: 65536,
    initialStreamWindowBytes: 262144,
    initialConnectionWindowBytes: 1048576,
  },
  sendBinary: async () => {},
  onBinary: () => () => {},
  onClose: () => () => {},
  close: () => {},
};

describe("browser proxy IPC", () => {
  const controllers: Array<ReturnType<typeof createElectronBrowserProxyController>> = [];

  afterEach(async () => {
    await Promise.all(controllers.splice(0).map((controller) => controller.dispose()));
    electron.sessions.clear();
    electron.handlers.clear();
    electron.sent.length = 0;
  });

  function start() {
    const controller = createElectronBrowserProxyController({ openTunnelWire: async () => wire });
    controllers.push(controller);
    controller.registerIpc({
      handle: (channel, listener) => electron.handlers.set(channel, listener),
    });
    return (channel: string, input: unknown) =>
      Promise.resolve(electron.handlers.get(`paseo:browser-proxy:${channel}`)!({}, input));
  }

  const target = "tcp://10.0.0.5:6767";

  test("answers and broadcasts exactly the snapshot shape the app reads", async () => {
    const invoke = start();

    const reply = await invoke("ensure-host", {
      serverId: "remote-1",
      target,
      profileSlug: "work",
    });
    const status = await invoke("get-status", "remote-1");
    const broadcasts = electron.sent
      .filter((message) => message.channel === "paseo:event:browser-proxy-status")
      .map((message) => message.payload);

    expect(broadcasts.length).toBeGreaterThan(0);
    for (const snapshot of [reply, status, ...broadcasts]) {
      // Parsing strips unknown keys, so equality also rejects extra or renamed fields.
      expect(BrowserProxyStatusSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    }
    expect(reply).toMatchObject({
      status: "ready",
      profilePartitions: {
        work: expect.stringMatching(/^persist:paseo-browser-host-[0-9a-f]{16}-profile-work$/),
      },
    });
  });

  test("sets up every host session with the website session policy", async () => {
    const invoke = start();

    await invoke("ensure-host", { serverId: "remote-1", target });
    await invoke("ensure-host", { serverId: "remote-1", target, profileSlug: "work" });

    expect(electron.sessions.size).toBe(2);
    for (const hostSession of electron.sessions.values()) {
      expect(hostSession.setPermissionCheckHandler).toHaveBeenCalledTimes(1);
      expect(hostSession.setPermissionRequestHandler).toHaveBeenCalledTimes(1);
    }
  });

  test("refuses a profile that is not a string", async () => {
    const invoke = start();

    await expect(
      invoke("ensure-host", { serverId: "remote-1", target, profileSlug: 7 }),
    ).rejects.toThrow(/profile/i);
    expect(electron.sessions.size).toBe(0);
  });
});
