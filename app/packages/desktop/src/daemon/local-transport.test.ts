// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createTcpServer, createConnection } from "node:net";
import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import type { WebContents } from "electron";
import { WebSocketServer } from "ws";
import { describe, expect, it, vi } from "vitest";
import {
  buildSshArgs,
  closeAllTransportSessions,
  registerTransportWindow,
  windowTransport,
  resolveTransportEndpoint,
  buildSshSpawnEnv,
  createLocalTransportManager,
  LOCAL_TRANSPORT_SETUP_TIMEOUT_MS,
  parseTransportTarget,
  resolveLocalTransportSocketPath,
  resolveSshFailureDetail,
  type TransportEndpoint,
  type TransportEventPayload,
  type TransportWebSocket,
} from "./local-transport";

const { sendTransportEvent } = vi.hoisted(() => ({ sendTransportEvent: vi.fn() }));
const transportWindow = { id: 1, send: sendTransportEvent, on: vi.fn(), once: vi.fn() };

async function exchangeMessagesOverRealIpcSocket(): Promise<void> {
  const root = mkdtempSync(path.join(tmpdir(), "ipc-"));
  const socketPath = path.join(root, "space %20.sock");
  const server = createServer();
  const sockets = new WebSocketServer({ server, path: "/ws" });
  const sessionId = "local-real-path-test";
  const events = () =>
    sendTransportEvent.mock.calls
      .map(([, event]) => event as TransportEventPayload)
      .filter((event) => event.sessionId === sessionId);
  sockets.on("connection", (socket) =>
    socket.on("message", (data, isBinary) => socket.send(data, { binary: isBinary })),
  );
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, resolve);
    });
    registerTransportWindow(transportWindow as unknown as WebContents);
    windowTransport(transportWindow.id).open({
      sessionId,
      target: { transportType: "socket", transportPath: socketPath },
    });
    await expect.poll(() => events().some((event) => event.kind === "open")).toBe(true);
    await windowTransport(transportWindow.id).send({ sessionId, text: "exact raw socket" });
    await expect
      .poll(() => events().find((event) => event.kind === "message")?.binaryBase64)
      .toBe(Buffer.from("exact raw socket").toString("base64"));
    expect(events().filter((event) => event.kind === "error")).toEqual([]);
  } finally {
    closeAllTransportSessions();
    for (const socket of sockets.clients) socket.terminate();
    await new Promise<void>((resolve) => sockets.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true });
  }
}

describe("local IPC paths", () => {
  it.each([
    { transportType: "socket", transportPath: "/tmp/amble-ascii.sock" },
    { transportType: "pipe", transportPath: "\\\\.\\pipe\\amble-test" },
  ] as const)("retains the raw $transportType target", async (target) => {
    const endpoint = await resolveTransportEndpoint(parseTransportTarget(target));
    expect(endpoint.url).toBe("ws://localhost/ws");
    expect(endpoint.socketPath).toBe(target.transportPath);
    expect(endpoint.failureDetail()).toBeNull();
    endpoint.close();
  });

  it.skipIf(process.platform === "win32")(
    "exchanges messages over a real socket containing a space and literal percent escape",
    exchangeMessagesOverRealIpcSocket,
  );

  it("rejects missing paths and validates the session id before the target", () => {
    for (const transportPath of ["", " \t ", 123]) {
      expect(() => parseTransportTarget({ transportType: "socket", transportPath })).toThrow(
        "Local transport path is required.",
      );
    }
    registerTransportWindow(transportWindow as unknown as WebContents);
    expect(() =>
      windowTransport(transportWindow.id).open({
        sessionId: "../invalid",
        target: { transportType: "socket", transportPath: "" },
      }),
    ).toThrow("Desktop transport session ID is invalid.");
    expect(() => parseTransportTarget({ transportType: "tcp", transportPath: "/tmp/x" })).toThrow(
      "Unsupported desktop transport type.",
    );
    expect(() =>
      parseTransportTarget({ transportType: "ownerRelay", serverId: "../owner" }),
    ).toThrow("OWNER_HOST_INVALID");
  });
});

const SESSION_INPUT = {
  sessionId: "local-session-test",
  target: { transportType: "ssh", host: "build-box" },
} as const;

describe("viewer desktop target", () => {
  it("accepts only a bounded saved connection ID", () => {
    expect(
      parseTransportTarget({ transportType: "viewerDesktop", connectionId: "viewer_1" }),
    ).toEqual({ transportType: "viewerDesktop", connectionId: "viewer_1" });
    expect(() =>
      parseTransportTarget({ transportType: "viewerDesktop", connectionId: "../../owner" }),
    ).toThrow("PREVIEW_ACCESS_DENIED");
    expect(() =>
      parseTransportTarget({ transportType: "viewerDesktop", serverId: "host" }),
    ).toThrow("PREVIEW_ACCESS_DENIED");
  });
});

function createConnectingSocket(): TransportWebSocket & {
  close: ReturnType<typeof vi.fn>;
  terminate: ReturnType<typeof vi.fn>;
} {
  return {
    readyState: 0,
    once: vi.fn(),
    on: vi.fn(),
    send: vi.fn(),
    close: vi.fn(),
    terminate: vi.fn(),
  } as unknown as TransportWebSocket & {
    close: ReturnType<typeof vi.fn>;
    terminate: ReturnType<typeof vi.fn>;
  };
}

function createEndpoint(): TransportEndpoint & { close: ReturnType<typeof vi.fn> } {
  return {
    url: "ws://127.0.0.1:12345/ws",
    close: vi.fn(),
    failureDetail: () => null,
  };
}

interface ScheduledTimeout {
  callback: () => void;
  delayMs: number;
  cancelled: boolean;
}

function createManagerHarness(
  resolveEndpoint: () => Promise<TransportEndpoint>,
  sockets: TransportWebSocket[],
) {
  const events: TransportEventPayload[] = [];
  const scheduledTimeouts: ScheduledTimeout[] = [];
  const createWebSocket = vi.fn(() => {
    const socket = sockets.shift();
    if (!socket) {
      throw new Error("No fake WebSocket is available");
    }
    return socket;
  });
  const manager = createLocalTransportManager({
    resolveEndpoint,
    createWebSocket,
    scheduleTimeout(callback, delayMs) {
      const scheduled = { callback, delayMs, cancelled: false };
      scheduledTimeouts.push(scheduled);
      return () => {
        scheduled.cancelled = true;
      };
    },
    emitEvent: (event) => events.push(event),
  });
  return { createWebSocket, events, manager, scheduledTimeouts };
}

describe("Remote SSH desktop transport", () => {
  it.skipIf(Boolean(spawnSync("ssh", ["-V"]).error))(
    "closes an aborted SSH stream without an unhandled pending-write error",
    async () => {
      const peer = createTcpServer((socket) => socket.destroy());
      peer.listen(0, "127.0.0.1");
      await once(peer, "listening");
      const address = peer.address();
      if (!address || typeof address === "string") throw new Error("Missing test port");
      const endpoint = await resolveTransportEndpoint({
        transportType: "ssh",
        host: "127.0.0.1",
        sshPort: address.port,
      });
      const client = createConnection({
        host: "127.0.0.1",
        port: Number(new URL(endpoint.url).port),
      });
      client.on("error", () => undefined);
      try {
        const closed = new Promise<void>((resolve) => client.once("close", () => resolve()));
        await once(client, "connect");
        client.write(Buffer.alloc(8 * 1024 * 1024, 65));
        await closed;
        expect(client.destroyed).toBe(true);
        expect(endpoint.failureDetail()).toEqual(expect.any(String));
        expect(endpoint.failureDetail()).not.toBe("");
      } finally {
        client.destroy();
        endpoint.close();
        await new Promise<void>((resolve) => peer.close(() => resolve()));
      }
    },
  );
  it("includes actual route metadata in the open event", async () => {
    const socket = createConnectingSocket();
    const route = { type: "directTcp" as const, endpoint: "192.168.1.20:6792" };
    socket.getConnectionRoute = () => route;
    let opened = () => {};
    vi.mocked(socket.once).mockImplementation((_event, listener) => {
      opened = listener;
    });
    const harness = createManagerHarness(async () => createEndpoint(), [socket]);
    harness.manager.open(SESSION_INPUT);
    await vi.waitFor(() => expect(harness.createWebSocket).toHaveBeenCalledOnce());
    opened();
    expect(harness.events).toContainEqual({
      sessionId: SESSION_INPUT.sessionId,
      kind: "open",
      route,
    });
    harness.manager.closeAll();
  });
  it("builds a batch-mode SSH stdio tunnel with optional connection settings", () => {
    expect(
      buildSshArgs({
        transportType: "ssh",
        host: "deploy@example.com",
        sshPort: 2222,
        daemonPort: 7777,
      }),
    ).toEqual([
      "-T",
      "-o",
      "BatchMode=yes",
      "-o",
      "ConnectTimeout=10",
      "-o",
      "ClearAllForwardings=yes",
      "-o",
      "ExitOnForwardFailure=yes",
      "-p",
      "2222",
      "-W",
      "127.0.0.1:7777",
      "deploy@example.com",
    ]);
  });

  it("rejects unsafe SSH targets at the IPC boundary", () => {
    expect(() =>
      parseTransportTarget({ transportType: "ssh", host: "-oProxyCommand=bad" }),
    ).toThrow("SSH host is invalid");
    expect(() =>
      parseTransportTarget({ transportType: "ssh", host: "build-box", sshPort: 0 }),
    ).toThrow("SSH port must be between 1 and 65535");
    expect(() =>
      parseTransportTarget({ transportType: "ssh", host: "build-box", daemonPort: 65536 }),
    ).toThrow("Daemon port must be between 1 and 65535");
  });

  it("surfaces SSH stderr before the child exit event settles", () => {
    expect(resolveSshFailureDetail(null, "Permission denied.\n")).toBe("Permission denied.");
    expect(resolveSshFailureDetail("ssh exited with code 255", "earlier stderr")).toBe(
      "ssh exited with code 255",
    );
  });

  it("strips AppImage runtime variables from the SSH child environment on Linux", () => {
    const appDir = "/tmp/.mount_Paseo-ssh";
    const callerEnv: NodeJS.ProcessEnv = {
      APPIMAGE: "/home/user/app/Paseo-x86_64.AppImage",
      APPDIR: appDir,
      ARGV0: "/home/user/app/Paseo-x86_64.AppImage",
      OWD: "/home/user",
      APPIMAGE_LIBRARY_PATH: `${appDir}/usr/lib`,
      PATH: `${appDir}:/usr/bin`,
      LD_LIBRARY_PATH: `${appDir}/usr/lib:/opt/lib`,
      HOME: "/home/user",
    };

    const sshEnv = buildSshSpawnEnv(callerEnv, "linux");

    expect("APPIMAGE" in sshEnv).toBe(false);
    expect("APPDIR" in sshEnv).toBe(false);
    expect("ARGV0" in sshEnv).toBe(false);
    expect("OWD" in sshEnv).toBe(false);
    expect("APPIMAGE_LIBRARY_PATH" in sshEnv).toBe(false);
    expect(sshEnv.PATH).toBe("/usr/bin");
    expect(sshEnv.LD_LIBRARY_PATH).toBe("/opt/lib");
    expect(sshEnv.HOME).toBe("/home/user");
    expect(callerEnv.APPIMAGE).toBe("/home/user/app/Paseo-x86_64.AppImage");
  });
});

describe("local transport session lifecycle", () => {
  it("releases an opening transport when its setup deadline expires", async () => {
    const firstEndpoint = createEndpoint();
    const secondEndpoint = createEndpoint();
    const firstSocket = createConnectingSocket();
    const secondSocket = createConnectingSocket();
    const endpoints = [firstEndpoint, secondEndpoint];
    const { events, manager, scheduledTimeouts } = createManagerHarness(
      async () => endpoints.shift() ?? createEndpoint(),
      [firstSocket, secondSocket],
    );

    manager.open(SESSION_INPUT);
    await Promise.resolve();

    expect(scheduledTimeouts[0]?.delayMs).toBe(LOCAL_TRANSPORT_SETUP_TIMEOUT_MS);
    scheduledTimeouts[0]?.callback();

    expect(firstSocket.terminate).toHaveBeenCalledTimes(1);
    expect(firstEndpoint.close).toHaveBeenCalledTimes(1);
    expect(events).toEqual([
      {
        sessionId: SESSION_INPUT.sessionId,
        kind: "error",
        error: "Connection to Remote SSH host build-box timed out during setup.",
      },
    ]);

    manager.close(SESSION_INPUT.sessionId);
    expect(firstSocket.terminate).toHaveBeenCalledTimes(1);
    expect(firstEndpoint.close).toHaveBeenCalledTimes(1);

    expect(() => manager.open(SESSION_INPUT)).not.toThrow();
    await Promise.resolve();
    manager.close(SESSION_INPUT.sessionId);
    expect(secondSocket.terminate).toHaveBeenCalledTimes(1);
    expect(secondEndpoint.close).toHaveBeenCalledTimes(1);
  });

  it("releases a connecting transport when the caller closes it", async () => {
    const endpoint = createEndpoint();
    const socket = createConnectingSocket();
    const { events, manager, scheduledTimeouts } = createManagerHarness(
      async () => endpoint,
      [socket],
    );

    manager.open(SESSION_INPUT);
    await Promise.resolve();
    manager.close(SESSION_INPUT.sessionId);
    manager.close(SESSION_INPUT.sessionId);

    expect(socket.terminate).toHaveBeenCalledTimes(1);
    expect(endpoint.close).toHaveBeenCalledTimes(1);
    expect(scheduledTimeouts[0]?.cancelled).toBe(true);
    expect(events).toEqual([]);
  });

  it("closes an endpoint that resolves after the caller cancels setup", async () => {
    const endpoint = createEndpoint();
    let resolveEndpoint: ((endpoint: TransportEndpoint) => void) | null = null;
    const endpointPromise = new Promise<TransportEndpoint>((resolve) => {
      resolveEndpoint = resolve;
    });
    const socket = createConnectingSocket();
    const { createWebSocket, events, manager } = createManagerHarness(
      () => endpointPromise,
      [socket],
    );

    manager.open(SESSION_INPUT);
    manager.close(SESSION_INPUT.sessionId);
    resolveEndpoint?.(endpoint);
    await Promise.resolve();
    await Promise.resolve();

    expect(endpoint.close).toHaveBeenCalledTimes(1);
    expect(createWebSocket).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it("refreshes a rotated Windows owner pipe from paseo.pid on reconnect without falling back to TCP", async () => {
    const oldPipe = "\\\\.\\pipe\\paseo-owner-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const newPipe = "\\\\.\\pipe\\paseo-owner-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

    expect(
      parseTransportTarget({
        transportType: "pipe",
        transportPath: oldPipe,
        serverId: "srv_local",
      }),
    ).toEqual({
      transportType: "pipe",
      transportPath: oldPipe,
      serverId: "srv_local",
    });

    // Matching daemon identity follows the newly published random owner pipe.
    await expect(
      resolveLocalTransportSocketPath(
        { transportType: "pipe", transportPath: oldPipe, serverId: "srv_local" },
        async () => ({ serverId: "srv_local", ownerEndpoint: newPipe }),
      ),
    ).resolves.toBe(newPipe);

    // Different daemon identity keeps the originally requested pipe.
    await expect(
      resolveLocalTransportSocketPath(
        { transportType: "pipe", transportPath: oldPipe, serverId: "srv_other" },
        async () => ({ serverId: "srv_local", ownerEndpoint: newPipe }),
      ),
    ).resolves.toBe(oldPipe);

    // Non-owner custom pipes are dialed verbatim.
    const customPipe = "\\\\.\\pipe\\custom-paseo";
    await expect(
      resolveLocalTransportSocketPath(
        { transportType: "pipe", transportPath: customPipe, serverId: "srv_local" },
        async () => ({ serverId: "srv_local", ownerEndpoint: newPipe }),
      ),
    ).resolves.toBe(customPipe);

    // Stopped daemon or missing ownerEndpoint keeps the pipe path instead of falling back.
    await expect(
      resolveLocalTransportSocketPath(
        { transportType: "pipe", transportPath: oldPipe, serverId: "srv_local" },
        async () => null,
      ),
    ).resolves.toBe(oldPipe);
  });
});
