import { describe, expect, test, vi } from "vitest";
import type { SessionInboundMessage } from "@getpaseo/protocol/messages";
import { Session } from "../../../server/session.js";
import { mirrorCheckpointContext } from "./test-session-context.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import { CloudRuntimeAdmission } from "../cloud-runtime/index.js";
import {
  CHECKPOINT_CODES,
  type CloudCheckpointHostPort,
  type CheckpointRestoreAuthority,
} from "./index.js";

const message: Extract<SessionInboundMessage, { type: "cloud.checkpoint.request" }> = {
  type: "cloud.checkpoint.request",
  requestId: "request",
  request: { action: "status", workspaceId: "workspace", cloudComputerId: "cloud" },
};
function sessionFixture() {
  const session: Session = Object.create(Session.prototype);
  const emit = vi.fn();
  let allowed = true;
  const workspace = {
    workspaceId: "workspace",
    projectId: "project",
    cwd: "C:/approved",
    archivedAt: null,
  };
  const project = { projectId: "project", rootPath: "C:/approved", archivedAt: null };
  const hostGrant = new AbortController(),
    request = new AbortController();
  const projectObservers = new Set<(mutation: { projectId: string }) => void>();
  const workspaceObservers = new Set<(mutation: { workspaceId: string }) => void>();
  const port: CloudCheckpointHostPort = {
    close: vi.fn(async () => undefined),
    request: vi.fn(async () => ({
      action: "status",
      data: {
        continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
        lastSuccessfulSync: null,
      },
    })),
  };
  Object.assign(session, {
    authorization: new SessionAuthorization(["workspace.write"]),
    cloudCheckpoints: port,
    isRemote: true,
    principalId: "device",
    isCleanedUp: false,
    viewerDesktop: false,
    revalidatePrincipal: () => ({
      permissions: allowed ? ["workspace.write"] : [],
      developer: { projectIds: ["project"] },
    }),
    harnessLifetime: hostGrant,
    delivery: { requestSignal: request.signal },
    workspaceRegistry: {
      get: vi.fn(async () => workspace),
      subscribeToMutations: (listener: (mutation: { workspaceId: string }) => void) => {
        workspaceObservers.add(listener);
        return () => {
          workspaceObservers.delete(listener);
        };
      },
    },
    projectRegistry: {
      get: vi.fn(async () => project),
      subscribeToMutations: (listener: (mutation: { projectId: string }) => void) => {
        projectObservers.add(listener);
        return () => {
          projectObservers.delete(listener);
        };
      },
    },
    emit,
  });
  mirrorCheckpointContext(session);
  const dispatch = (envelope = message) =>
    (
      session as unknown as {
        dispatchCloudCheckpointMessage(input: SessionInboundMessage): Promise<void>;
      }
    ).dispatchCloudCheckpointMessage(envelope);
  return {
    session,
    port,
    emit,
    dispatch,
    workspace,
    hostGrant,
    request,
    projectObservers,
    workspaceObservers,
    deny: () => {
      allowed = false;
    },
  };
}

describe("checkpoint Session integration", () => {
  test("advertises safe return only for a supporting live checkpoint port and admitted session", () => {
    const f = sessionFixture();
    expect(f.session.allowsCloudCheckpointSafeReturn()).toBe(false);
    Object.assign(f.port, { safeReturn: true });
    expect(f.session.allowsCloudCheckpointSafeReturn()).toBe(true);
    f.deny();
    expect(f.session.allowsCloudCheckpointSafeReturn()).toBe(false);
  });
  test("dispatches only after live host/project authorization and fences outgoing data", async () => {
    const f = sessionFixture();
    await f.dispatch();
    expect(f.port.request).toHaveBeenCalledWith(
      {
        principalId: "device",
        authorize: expect.any(Function),
        acquireRestoreAuthority: expect.any(Function),
        owner: expect.any(Function),
      },
      message.request,
    );
    expect(f.emit).toHaveBeenCalledWith({
      type: "cloud.checkpoint.response",
      payload: {
        requestId: "request",
        workspaceId: "workspace",
        cloudComputerId: "cloud",
        result: {
          action: "status",
          data: {
            continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
            lastSuccessfulSync: null,
          },
        },
      },
    });
    f.emit.mockClear();
    f.deny();
    await f.dispatch();
    expect(f.port.request).toHaveBeenCalledTimes(1);
    expect(f.emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "cloud.checkpoint.response" }),
    );
  });
  test("suppresses result after awaited revocation and detects in-place root changes", async () => {
    const f = sessionFixture();
    vi.mocked(f.port.request).mockImplementationOnce(async (context) => {
      expect(await context.authorize()).toBe(true);
      f.deny();
      return {
        action: "status",
        data: {
          continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
          lastSuccessfulSync: null,
        },
      };
    });
    await f.dispatch();
    expect(f.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "rpc_error",
        payload: expect.objectContaining({ code: CHECKPOINT_CODES.DENIED }),
      }),
    );
    expect(f.emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "cloud.checkpoint.response" }),
    );
    const g = sessionFixture();
    vi.mocked(g.port.request).mockImplementationOnce(async (context) => {
      g.workspace.cwd = "C:/different";
      expect(await context.authorize()).toBe(false);
      return {
        action: "status",
        data: {
          continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
          lastSuccessfulSync: null,
        },
      };
    });
    await g.dispatch();
    expect(g.emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "cloud.checkpoint.response" }),
    );
  });
  test("keeps Viewer and missing-service sessions unavailable and withdraws the feature through the setter", async () => {
    const f = sessionFixture();
    expect(f.session.allowsCloudCheckpoints()).toBe(true);
    Object.assign(f.session, { viewerDesktop: true });
    expect(f.session.allowsCloudCheckpoints()).toBe(false);
    Object.assign(f.session, { viewerDesktop: false });
    f.session.setCloudCheckpoints(undefined);
    expect(f.session.allowsCloudCheckpoints()).toBe(false);
    await f.dispatch();
    expect(f.port.request).not.toHaveBeenCalled();
  });

  test.each(["host grant", "request", "project", "workspace"] as const)(
    "retires the actual Session restore proof across held work: %s",
    async (boundary) => {
      const f = sessionFixture();
      let issued!: CheckpointRestoreAuthority;
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.mocked(f.port.request).mockImplementationOnce(async (context) => {
        const authority = await context.acquireRestoreAuthority?.();
        expect(authority).toBeTruthy();
        issued = authority!;
        expect(issued.current()).toBe(true);
        await held;
        expect(issued.current()).toBe(false);
        return {
          action: "status",
          data: {
            continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
            lastSuccessfulSync: null,
          },
        };
      });
      const pending = f.dispatch();
      try {
        await vi.waitFor(() => expect(issued).toBeDefined(), { timeout: 1500 });
        if (boundary === "host grant") {
          // setPermissions/cleanup retire this real Session-owned lifetime. A new
          // lifetime cannot resurrect a lease issued under the previous grant.
          f.hostGrant.abort();
          Object.assign(f.session, { harnessLifetime: new AbortController() });
        } else if (boundary === "request") f.request.abort();
        else if (boundary === "project")
          for (const listener of f.projectObservers) listener({ projectId: "project" });
        else for (const listener of f.workspaceObservers) listener({ workspaceId: "workspace" });
        expect(issued.signal.aborted || !issued.current()).toBe(true);
      } finally {
        release();
        await pending;
      }
      expect(issued.current()).toBe(false);
      expect(f.projectObservers.size).toBe(0);
      expect(f.workspaceObservers.size).toBe(0);
    },
  );

  test("does not issue a restore proof when registry invalidation cannot be observed", async () => {
    const f = sessionFixture();
    Object.assign(f.session, {
      projectRegistry: {
        get: async () => ({ projectId: "project", rootPath: "C:/approved", archivedAt: null }),
      },
    });
    vi.mocked(f.port.request).mockImplementationOnce(async (context) => {
      expect(await context.acquireRestoreAuthority?.()).toBeNull();
      return {
        action: "status",
        data: {
          continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
          lastSuccessfulSync: null,
        },
      };
    });
    await f.dispatch();
    expect(f.port.request).toHaveBeenCalledTimes(1); // Read/status remains supported.
  });
});

describe("cloud-only Session workload admission", () => {
  function gateFixture(handler: () => Promise<void>) {
    const session: Session = Object.create(Session.prototype);
    const gate = new CloudRuntimeAdmission(),
      emit = vi.fn();
    const delivery = vi.fn(async (_source: unknown, _message: unknown, body: () => Promise<void>) =>
      body(),
    );
    Object.assign(session, {
      cloudRuntimeAdmission: gate,
      delivery: { request: delivery },
      authorization: { deviceToggles: () => null, allowsInbound: () => true },
      handleRequest: handler,
      emitForSource: emit,
    });
    return { session, gate, emit, delivery };
  }
  test("drains admitted work before inspection and refuses new work while quiesced", async () => {
    let finish!: () => void;
    const work = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const handler = vi.fn(async () => work),
      f = gateFixture(handler);
    const pending = f.session.handleMessage(message);
    const inspect = vi.fn(async () => ({ activeTasks: 0, trustworthy: true }));
    const quiescing = f.gate.quiesce({
      allowActiveTasks: false,
      signal: new AbortController().signal,
      inspect,
      flush: async () => "flushed",
      stopActive: async () => undefined,
    });
    await Promise.resolve();
    expect(inspect).not.toHaveBeenCalled();
    finish();
    await pending;
    expect(await quiescing).toBe("flushed");
    await f.session.handleMessage(message);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(f.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "rpc_error",
        payload: expect.objectContaining({ code: "CLOUD_RUNTIME_QUIESCING" }),
      }),
      undefined,
    );
    await f.session.handleMessage({
      type: "cancel_agent_request",
      agentId: "agent",
      requestId: "cancel",
    });
    expect(handler).toHaveBeenCalledTimes(2);
    await f.session.handleMessage({
      type: "preview.access.revoke.request",
      requestId: "revoke",
      deviceId: "viewer",
    });
    expect(handler).toHaveBeenCalledTimes(3);
  });
  test("releases failed request admission and leaves unconfigured local hosts on their existing path", async () => {
    const f = gateFixture(
      vi.fn(async () => {
        throw new Error("handler failure");
      }),
    );
    await expect(f.session.handleMessage(message)).rejects.toThrow("handler failure");
    await expect(
      f.gate.quiesce({
        allowActiveTasks: false,
        signal: new AbortController().signal,
        inspect: async () => ({ activeTasks: 0, trustworthy: true }),
        flush: async () => "okay",
        stopActive: async () => undefined,
      }),
    ).resolves.toBe("okay");
    f.session.setCloudRuntimeAdmission(undefined);
    await expect(f.session.handleMessage(message)).rejects.toThrow("handler failure");
    expect(f.delivery).toHaveBeenCalledTimes(2);
  });
});
