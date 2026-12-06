import { expect, test, vi } from "vitest";
import { Session } from "../../../server/session.js";
import { mirrorCheckpointContext } from "./test-session-context.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import type { CloudCheckpointHostPort } from "./index.js";

function fixture() {
  const session: Session = Object.create(Session.prototype);
  const request = vi.fn<CloudCheckpointHostPort["request"]>(async () => ({
    action: "status",
    data: {
      continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
      lastSuccessfulSync: null,
    },
  }));
  const emit = vi.fn();
  const revalidatePrincipal = vi.fn(() => ({ permissions: ["workspace.write"] }));
  Object.assign(session, {
    authorization: new SessionAuthorization(["workspace.write"]),
    cloudCheckpoints: { request, close: async () => {} },
    isRemote: true,
    principalId: "paired-device",
    isCleanedUp: false,
    viewerDesktop: false,
    revalidatePrincipal,
    harnessLifetime: new AbortController(),
    delivery: { requestSignal: new AbortController().signal },
    emit,
    workspaceRegistry: {
      get: async () => ({ workspaceId: "workspace", projectId: "project", cwd: "root" }),
      subscribeToMutations: () => () => {},
    },
    projectRegistry: {
      get: async () => ({ projectId: "project", rootPath: "root" }),
      subscribeToMutations: () => () => {},
    },
  });
  mirrorCheckpointContext(session);
  const dispatch = () =>
    (
      session as unknown as { dispatchCloudCheckpointMessage(message: unknown): Promise<void> }
    ).dispatchCloudCheckpointMessage({
      type: "cloud.checkpoint.request",
      requestId: "authorization-test",
      request: { action: "status", workspaceId: "workspace", cloudComputerId: "cloud" },
    });
  return { session, request, emit, revalidatePrincipal, dispatch };
}

test.each(["revoked", "throws", "desktop-viewer", "remote-without-principal"])(
  "%s cannot enter checkpoints",
  async (kind) => {
    const f = fixture();
    if (kind === "revoked") f.revalidatePrincipal.mockReturnValue({ permissions: [] });
    if (kind === "throws")
      f.revalidatePrincipal.mockImplementation(() => {
        throw new Error("offline");
      });
    if (kind === "desktop-viewer") Object.assign(f.session, { viewerDesktop: true });
    if (kind === "remote-without-principal") Object.assign(f.session, { principalId: undefined });
    expect(f.session.allowsCloudCheckpoints()).toBe(false);
    await f.dispatch();
    expect(f.request).not.toHaveBeenCalled();
    expect(f.emit).toHaveBeenCalledWith(expect.objectContaining({ type: "rpc_error" }));
  },
);

test("checkpoint scope retains the paired principal rather than local-owner", async () => {
  const f = fixture();
  await f.dispatch();
  expect(f.request.mock.calls[0]?.[0].principalId).toBe("paired-device");
  expect(f.revalidatePrincipal).toHaveBeenCalledWith("paired-device");
  expect(f.emit).toHaveBeenCalledWith(
    expect.objectContaining({ type: "cloud.checkpoint.response" }),
  );
});

test("local owner checkpoints need no paired-device resolver", async () => {
  const f = fixture();
  Object.assign(f.session, {
    isRemote: false,
    principalId: undefined,
    revalidatePrincipal: undefined,
  });
  await f.dispatch();
  expect(f.request.mock.calls[0]?.[0].principalId).toBe("local-owner");
});

test("revocation during a checkpoint prevents outgoing success and retires restore authority", async () => {
  const f = fixture();
  f.request.mockImplementationOnce(async (context, _input) => {
    const authority = await context.acquireRestoreAuthority!();
    expect(authority?.current()).toBe(true);
    f.revalidatePrincipal.mockReturnValue({ permissions: [] });
    expect(await context.authorize()).toBe(false);
    expect(authority?.current()).toBe(false);
    return {
      action: "status",
      data: {
        continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
        lastSuccessfulSync: null,
      },
    };
  });
  await f.dispatch();
  expect(f.emit).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: "cloud.checkpoint.response" }),
  );
  expect(f.emit).toHaveBeenCalledWith(expect.objectContaining({ type: "rpc_error" }));
});

test.each([true, false])(
  "a replacement host-grant lifetime never revives old restore proof (abort=%s)",
  async (abort) => {
    const f = fixture();
    f.request.mockImplementationOnce(async (context) => {
      const authority = await context.acquireRestoreAuthority!();
      expect(authority?.current()).toBe(true);
      const internal = f.session as unknown as { harnessLifetime: AbortController };
      if (abort) internal.harnessLifetime.abort();
      internal.harnessLifetime = new AbortController();
      expect(authority?.current()).toBe(false);
      expect(authority?.signal.aborted).toBe(true);
      return {
        action: "status",
        data: {
          continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
          lastSuccessfulSync: null,
        },
      };
    });
    await f.dispatch();
  },
);
