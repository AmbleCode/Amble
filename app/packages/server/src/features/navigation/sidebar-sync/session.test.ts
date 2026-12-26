import { describe, expect, it, vi } from "vitest";
import { Session } from "../../../server/session.js";
import { VoiceAssistantWebSocketServer } from "../../../server/websocket-server.js";
import { DaemonPasswordStore } from "../../../server/auth/daemon-password-store.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import { createServerInfoSessionStub } from "../../../server/test-utils/server-info-session.js";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { handleSidebarSyncExchange, SidebarSyncService } from "./index.js";
const request = { type: "sidebar.sync.exchange.request" as const, requestId: "one", changes: {} };
const entries = { private: { value: "opaque-project", clock: 1, sourceId: "phone" } };
function ownerSession() {
  const session: Session = Object.create(Session.prototype);
  Object.assign(session, {
    authorization: new SessionAuthorization(["daemon.manage"]),
    isRemote: false,
  });
  return session;
}
describe("sidebar sync session authority", () => {
  it("requires live Owner authority and excludes Developer and app-only lanes", () => {
    const session = ownerSession();
    expect(session.allowsSidebarSync()).toBe(true);
    Object.assign(session, { viewerDesktop: true });
    expect(session.allowsSidebarSync()).toBe(false);
    Object.assign(session, {
      viewerDesktop: undefined,
      isRemote: true,
      principalId: "paired",
      revalidatePrincipal: () => ({ permissions: ["daemon.manage"] }),
    });
    expect(session.allowsSidebarSync()).toBe(true);
    Object.assign(session, { revalidatePrincipal: () => ({ permissions: [] }) });
    expect(session.allowsSidebarSync()).toBe(false);
    Object.assign(session, {
      revalidatePrincipal: () => {
        throw new Error("revoked");
      },
    });
    expect(session.allowsSidebarSync()).toBe(false);
    Object.assign(session, { isRemote: false, isCleanedUp: true });
    expect(session.allowsSidebarSync()).toBe(false);
  });
  it("gates both request and response by daemon.manage and revokes immediately", () => {
    const reply: SessionOutboundMessage = {
      type: "sidebar.sync.exchange.response",
      payload: { requestId: "one", entries },
    };
    for (const permissions of [
      [],
      ["daemon.read"],
      ["workspace.read", "workspace.write"],
      ["desktop.use"],
    ] as const) {
      const auth = new SessionAuthorization(permissions);
      expect(auth.allowsInbound(request)).toBe(false);
      expect(auth.allowsOutbound(reply)).toBe(false);
    }
    const owner = new SessionAuthorization(["daemon.manage"]);
    expect(owner.allowsInbound(request)).toBe(true);
    expect(owner.allowsOutbound(reply)).toBe(true);
    owner.replacePermissions([]);
    expect(owner.allowsInbound(request)).toBe(false);
    expect(owner.allowsOutbound(reply)).toBe(false);
    expect(new SessionAuthorization(["daemon.manage"], true).allowsOutbound(reply)).toBe(false);
  });
  it("denies before feature dispatch and suppresses data when authority changes while awaited", async () => {
    const emit = vi.fn(),
      host = { exchange: vi.fn(async () => entries) };
    await handleSidebarSyncExchange(
      request,
      host,
      () => false,
      emit,
      () => true,
    );
    expect(host.exchange).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "rpc_error",
        payload: expect.objectContaining({ code: "permission_denied" }),
      }),
    );
    emit.mockClear();
    let allowed = true;
    host.exchange = vi.fn(async () => {
      allowed = false;
      return entries;
    });
    await handleSidebarSyncExchange(
      request,
      host,
      () => allowed,
      emit,
      () => true,
    );
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit.mock.calls[0][0].type).toBe("rpc_error");
  });
  it("redacts unavailable storage errors and returns only an admitted correlated snapshot", async () => {
    const emit = vi.fn();
    await handleSidebarSyncExchange(
      request,
      {
        exchange: async () => {
          throw new Error("C:/private/path");
        },
      },
      () => true,
      emit,
      () => true,
    );
    expect(emit.mock.calls[0][0]).toEqual({
      type: "rpc_error",
      payload: {
        requestId: "one",
        requestType: request.type,
        code: "SIDEBAR_SYNC_UNAVAILABLE",
        error: "SIDEBAR_SYNC_UNAVAILABLE",
      },
    });
    emit.mockClear();
    await handleSidebarSyncExchange(
      request,
      { exchange: async () => entries },
      () => true,
      emit,
      () => true,
    );
    expect(emit).toHaveBeenCalledWith({
      type: "sidebar.sync.exchange.response",
      payload: { requestId: "one", entries },
    });
  });
  it("blocks stale live authority again at final delivery", () => {
    const session = ownerSession(),
      sent = vi.fn();
    Object.assign(session, {
      onMessage: sent,
      messageForClient: (value: unknown) => value,
      harnessExperimentSession: { isResponse: () => false, allowed: () => true },
      delivery: { reply: () => false },
      emitSubscribedEvent: () => false,
      sessionLogger: { isLevelEnabled: () => false },
    });
    const reply: SessionOutboundMessage = {
      type: "sidebar.sync.exchange.response",
      payload: { requestId: "one", entries },
    };
    session["emit"](reply);
    expect(sent).toHaveBeenCalledTimes(1);
    Object.assign(session, {
      isRemote: true,
      principalId: "paired",
      revalidatePrincipal: () => ({ permissions: [] }),
    });
    session["emit"](reply);
    expect(sent).toHaveBeenCalledTimes(1);
  });
  it("keeps pins and order between the host owner and nobody else", async () => {
    const pin = { value: true, clock: 1, sourceId: "owner-laptop" };
    const shared = { [JSON.stringify(["view", "groupMode"])]: { ...pin, value: "status" } };
    const mine = { [JSON.stringify(["pin", "project", "remote:example.test/mine"])]: pin };
    const theirs = { [JSON.stringify(["order", "projects"])]: { ...pin, value: ["theirs"] } };
    const service = new SidebarSyncService({ read: async () => undefined, write: async () => {} });
    const exchange = async (session: Session, changes: typeof shared, lists?: true) => {
      const emit = vi.fn();
      await handleSidebarSyncExchange(
        { ...request, changes, seed: changes, ...(lists ? { lists } : {}) },
        service,
        () => session.allowsSidebarSync(),
        emit,
        () => session.allowsSidebarSyncLists(),
      );
      return emit.mock.calls[0][0].payload;
    };
    const paired = (principalId: string) => {
      const session = ownerSession();
      Object.assign(session, {
        isRemote: true,
        principalId,
        revalidatePrincipal: () => ({ permissions: ["daemon.manage"] }),
        isHostAccountPrincipal: (id: string) => id === "owner-phone",
      });
      return session;
    };
    const colleague = paired("colleague-full-access");
    expect(colleague.allowsSidebarSync()).toBe(true);
    expect(colleague.allowsSidebarSyncLists()).toBe(false);

    await exchange(ownerSession(), { ...shared, ...mine }, true);
    // Asking for them, or offering their own, changes nothing for another person.
    expect(await exchange(colleague, theirs as never, true)).toEqual({
      requestId: "one",
      entries: shared,
    });
    expect((await exchange(paired("owner-phone"), {}, true)).entries).toEqual({
      ...shared,
      ...mine,
    });
    // An older app does not ask, so it cannot carry them on to another computer.
    expect((await exchange(ownerSession(), {})).entries).toEqual(shared);
  });
  it("advertises the optional marker only for a composed currently admitted Owner", () => {
    const server: VoiceAssistantWebSocketServer = Object.create(
      VoiceAssistantWebSocketServer.prototype,
    );
    Object.assign(server, {
      agentManager: {},
      daemonConfigStore: { get: () => ({}) },
      pushNotifications: {},
      passwordStore: new DaemonPasswordStore(),
      frameCodecs: [],
      sharedQueueStaging: { available: false, imagesAvailable: false },
      providerSnapshotManager: { supportsConfigRequiredProvider: () => false },
    });
    const session = createServerInfoSessionStub({
      allowsOwnerAccountTransfer: () => false,
      allowsSidebarSync: () => true,
      allowsSidebarSyncLists: () => false,
      getPermissions: () => ["daemon.manage"],
      allowsPermission: () => true,
    });
    expect(
      server["buildServerInfoStatusPayload"]({ session } as never).features?.sidebarSync,
    ).toBeUndefined();
    Object.assign(server, { sidebarSync: {} });
    expect(server["buildServerInfoStatusPayload"]({ session } as never).features?.sidebarSync).toBe(
      true,
    );
    session.allowsSidebarSync = () => false;
    expect(
      server["buildServerInfoStatusPayload"]({ session } as never).features?.sidebarSync,
    ).toBeUndefined();
  });
  it("rejects denied payloads before schema parsing and redacts invalid Owner payloads", () => {
    for (const allowed of [false, true]) {
      const server: VoiceAssistantWebSocketServer = Object.create(
          VoiceAssistantWebSocketServer.prototype,
        ),
        socket = {};
      Object.assign(server, {
        connectionLifecycle: "running",
        applicationSocketLease: { renew: vi.fn() },
        sessions: new Map([[socket, { session: { allowsSidebarSync: () => allowed } }]]),
        pendingConnections: new Map(),
        maybeHandleBinaryFrame: () => false,
        handleInvalidInboundMessage: vi.fn(),
        sendToClient: vi.fn(),
      });
      server["handleRawMessage"](
        socket as never,
        JSON.stringify({
          type: "session",
          message: { ...request, changes: { "C:/private/project": { arbitrary: "secret" } } },
        }),
      );
      expect(server["handleInvalidInboundMessage"]).not.toHaveBeenCalled();
      expect(server["sendToClient"]).toHaveBeenCalledWith(
        socket,
        expect.objectContaining({
          type: "session",
          message: {
            type: "rpc_error",
            payload: {
              requestId: "one",
              requestType: request.type,
              code: allowed ? "SIDEBAR_SYNC_INVALID" : "permission_denied",
              error: allowed ? "SIDEBAR_SYNC_INVALID" : "permission_denied",
            },
          },
        }),
      );
    }
  });
});
