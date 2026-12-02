import { expect, test, vi } from "vitest";
import { Session } from "./session.js";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { SessionAuthorization } from "./authorization/index.js";
import { createServerInfoSessionStub } from "./test-utils/server-info-session.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "./messages.js";

test("transfer requires live Owner authority, including owners in the shared pairing family", () => {
  const session = Object.create(Session.prototype);
  Object.assign(session, {
    authorization: new SessionAuthorization(["daemon.manage"]),
    isRemote: true,
    principalId: "paired",
    revalidatePrincipal: () => ({ permissions: ["daemon.manage"] }),
  });
  expect(session.allowsOwnerAccountTransfer()).toBe(true);
  // The Developer access level is not part of Amble, so its two denial cases are dropped.
  Object.assign(session, { revalidatePrincipal: () => null });
  expect(session.allowsOwnerAccountTransfer()).toBe(false);
  Object.assign(session, { isRemote: false, viewerDesktop: {} });
  expect(session.allowsOwnerAccountTransfer()).toBe(false);
  Object.assign(session, { viewerDesktop: undefined, isCleanedUp: true });
  expect(session.allowsOwnerAccountTransfer()).toBe(false);
});
test("incoming and outgoing transfer data require daemon management", () => {
  const input = { type: "owner.accounts.transfer.request" } as SessionInboundMessage;
  const output = { type: "owner.accounts.transfer.response" } as SessionOutboundMessage;
  for (const permissions of [[], ["workspace.read", "workspace.write"], ["desktop.use"]] as const) {
    const auth = new SessionAuthorization([...permissions]);
    expect(auth.allowsInbound(input)).toBe(false);
    expect(auth.allowsOutbound(output)).toBe(false);
  }
  const owner = new SessionAuthorization(["daemon.manage"]);
  expect(owner.allowsInbound(input)).toBe(true);
  expect(owner.allowsOutbound(output)).toBe(true);
});
test("raw denied transfer is rejected before its malformed credential payload reaches schema or dispatch", () => {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype),
    socket = {};
  Object.assign(server, {
    connectionLifecycle: "running",
    applicationSocketLease: { renew: vi.fn() },
    sessions: new Map([[socket, { session: { allowsOwnerAccountTransfer: () => false } }]]),
    pendingConnections: new Map(),
    handleNonJsonFrame: () => false,
    handleInvalidInboundMessage: vi.fn(),
    sendToClient: vi.fn(),
  });
  server["handleRawMessage"](
    socket as never,
    JSON.stringify({
      type: "session",
      message: {
        type: "owner.accounts.transfer.request",
        requestId: "denied",
        operation: "export",
        credential: "invalid",
      },
    }),
  );
  expect(server["handleInvalidInboundMessage"]).not.toHaveBeenCalled();
  expect(server["sendToClient"]).toHaveBeenCalledWith(
    socket,
    expect.objectContaining({
      type: "session",
      message: expect.objectContaining({
        type: "rpc_error",
        payload: expect.objectContaining({
          code: "permission_denied",
          error: "OWNER_ACCOUNT_DENIED",
        }),
      }),
    }),
  );
});
test("capability is additive and advertised only when composed and currently authorized", () => {
  const server = Object.create(VoiceAssistantWebSocketServer.prototype);
  Object.assign(server, {
    daemonConfigStore: { get: () => ({}) },
    sharedQueueStaging: { available: false, imagesAvailable: false },
    providerSnapshotManager: { supportsConfigRequiredProvider: () => false },
  });
  const session = createServerInfoSessionStub({
    allowsOwnerAccountTransfer: () => true,
    getPermissions: () => ["daemon.manage"],
    allowsPermission: () => true,
  });
  expect(
    server["buildServerInfoStatusPayload"](session as never).features?.ownerAccountTransfer,
  ).toBeUndefined();
  Object.assign(server, { ownerAccountTransfer: {} });
  expect(
    server["buildServerInfoStatusPayload"](session as never).features?.ownerAccountTransfer,
  ).toBe(true);
  session.allowsOwnerAccountTransfer = () => false;
  expect(
    server["buildServerInfoStatusPayload"](session as never).features?.ownerAccountTransfer,
  ).toBeUndefined();
});
