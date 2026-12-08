import { expect, test, vi } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";

test("revoking a paired device closes its active direct sockets", () => {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype);
  const socket = { close: vi.fn() };
  const session = { setPermissions: vi.fn() };
  server.sessions = new Map();
  server.pendingConnections = new Map();
  server.pushNotifications = { revokePrincipal: vi.fn() };
  server.networkTunnel = { revokePrincipal: vi.fn() };
  // Structural base: connected-host links are tracked per socket.
  server.hostLinks = new Map();
  server.externalSessionsByKey = new Map([
    ["paired", { principalId: "paired", session, sockets: new Set([socket]) }],
  ]);
  server.syncBrowserToolsClientRegistration = vi.fn();
  server.connectedClientsNotifier = { notify: vi.fn() };
  server.updatePrincipalPermissions("paired", []);
  expect(session.setPermissions).toHaveBeenCalledWith([]);
  expect(socket.close).toHaveBeenCalledWith(4003, "OWNER_ACCESS_REVOKED");
});

test("LAN sockets cannot bypass pairing when the daemon has no password", async () => {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype);
  server.attachSocket = vi.fn();
  const socket = { close: vi.fn() };
  const request = { socket: { remoteAddress: "192.168.1.40" }, headers: {} };
  await server.attachAuthenticatedSocket(socket, request, undefined);
  expect(socket.close).toHaveBeenCalledWith(4003, "OWNER_REPAIR_REQUIRED");
  expect(server.attachSocket).not.toHaveBeenCalled();
  await server.attachAuthenticatedSocket(socket, request, undefined, () => {
    throw new Error("denied");
  });
  expect(server.attachSocket).not.toHaveBeenCalled();
});

test("raw LAN owner tokens are refused and local desktop sockets retain hello admission", async () => {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype);
  server.attachSocket = vi.fn();
  const socket = { close: vi.fn(), pause: vi.fn(), resume: vi.fn() };
  const request = {
    socket: { remoteAddress: "192.168.1.40" },
    headers: { "sec-websocket-protocol": "paseo.bearer.saved-credential" },
  };
  await server.attachAuthenticatedSocket(socket, request, undefined);
  expect(socket.close).toHaveBeenCalledWith(4003, "OWNER_REPAIR_REQUIRED");
  expect(server.attachSocket).not.toHaveBeenCalled();
  const local = { socket: { remoteAddress: "127.0.0.1" }, headers: {} };
  await server.attachAuthenticatedSocket(socket, local, undefined);
  expect(server.attachSocket).toHaveBeenCalledWith(socket, local, undefined, false, null);
  expect(socket.pause).toHaveBeenCalledOnce();
  expect(socket.resume).toHaveBeenCalledOnce();
});
