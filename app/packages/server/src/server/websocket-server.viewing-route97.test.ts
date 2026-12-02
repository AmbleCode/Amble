import { expect, test, vi } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";

test("successor97 a resumed physical source cannot inherit the prior socket LAN provenance", () => {
  const lan = {},
    overlay = {},
    unknown = {};
  const server = Object.create(VoiceAssistantWebSocketServer.prototype) as {
    socketIdentities: Map<object, { transport: string; attestedRoute: string }>;
    viewingRouteForSocket(source: object): string;
  };
  server.socketIdentities = new Map([
    [lan, { transport: "direct", attestedRoute: "lan" }],
    [overlay, { transport: "direct", attestedRoute: "overlay" }],
  ]);
  expect(server.viewingRouteForSocket(lan)).toBe("lan");
  expect(server.viewingRouteForSocket(overlay)).toBe("overlay");
  expect(server.viewingRouteForSocket(unknown)).toBe("unknown");
  server.socketIdentities.delete(lan);
  expect(server.viewingRouteForSocket(lan)).toBe("unknown");
});

// Invoke the real attach/peer extraction/identity code. Only unrelated logging
// and hello handlers are stubbed; no injected route map stands in for admission.
test.each([
  { address: undefined, remote: false, attestedRoute: undefined, expected: "local-ipc" },
  { address: "127.0.0.1", remote: false, attestedRoute: undefined, expected: "local-loopback" },
  { address: undefined, remote: true, attestedRoute: "local-ipc", expected: "local-ipc" },
  {
    address: "127.0.0.1",
    remote: true,
    attestedRoute: "local-loopback",
    expected: "local-loopback",
  },
  { address: "203.0.113.10", remote: true, attestedRoute: "local-ipc", expected: "unknown" },
  { address: "203.0.113.10", remote: true, attestedRoute: "local-loopback", expected: "unknown" },
] as const)(
  "successor97b actual socket identity $address/$attestedRoute requires matching local peer evidence",
  async (row) => {
    const server = Object.create(VoiceAssistantWebSocketServer.prototype) as {
      pendingConnections: Map<object, { helloTimeout: ReturnType<typeof setTimeout> | null }>;
      socketIdentities: Map<object, { attestedRoute: string }>;
      attachSocket(
        socket: object,
        request: unknown,
        metadata: undefined,
        allowDuringStartup: boolean,
        admission: object | null,
      ): Promise<void>;
      viewingRouteForSocket(source: object): string;
    };
    const logger = { child: vi.fn(), info: vi.fn(), warn: vi.fn() };
    logger.child.mockReturnValue(logger);
    Object.assign(server, {
      connectionLifecycle: "running",
      logger,
      pendingConnections: new Map(),
      socketIdentities: new Map(),
      bindSocketHandlers: vi.fn(),
      incrementRuntimeCounter: vi.fn(),
    });
    const socket = { close: vi.fn() };
    const request = row.address ? { socket: { remoteAddress: row.address } } : undefined;
    const admission = row.remote
      ? { principalId: "viewer", permissions: [], isRemote: true, attestedRoute: row.attestedRoute }
      : null;
    try {
      await server.attachSocket(socket, request, undefined, false, admission);
      expect(server.viewingRouteForSocket(socket)).toBe(row.expected);
      expect(server.socketIdentities.get(socket)?.attestedRoute).toBe(row.expected);
      expect(socket.close).not.toHaveBeenCalled();
    } finally {
      for (const pending of server.pendingConnections.values())
        if (pending.helloTimeout) clearTimeout(pending.helloTimeout);
      server.pendingConnections.clear();
      server.socketIdentities.clear();
    }
  },
);
