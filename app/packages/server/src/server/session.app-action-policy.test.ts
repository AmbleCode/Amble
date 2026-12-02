import { expect, test, vi } from "vitest";
import { Session } from "./session.js";
import { SessionAuthorization } from "./authorization/index.js";
import type { HostRemoteAccess } from "@getpaseo/protocol/messages";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import { OWNER_PERMISSIONS } from "./authorization/index.js";

function fixture(remote = true) {
  let policy: HostRemoteAccess | undefined;
  const session = Object.assign(Object.create(Session.prototype) as Session, {
    isCleanedUp: false,
    isRemote: remote,
    viewerDesktop: false,
    daemonConfigStore: { get: () => ({ features: { remoteAccess: policy } }) },
    sessionLogger: { trace: () => {} },
    inflightRequests: 0,
    peakInflightRequests: 0,
    delivery: {
      currentSource: undefined,
      carryProof: () => {},
      request: (_source: unknown, _msg: unknown, work: () => Promise<void>) => work(),
    },
    emit: vi.fn(),
    dispatchInboundMessage: vi.fn(async () => {}),
  });
  const authorization = new SessionAuthorization(["access.manage", "publish.manage"], false);
  Object.assign(session, { authorization });
  return {
    session,
    authorization,
    setPolicy: (value: HostRemoteAccess) => {
      policy = value;
    },
  };
}

// Not carried: "actual Session denies default Developer publishing, invitations and permission
// editing". The Developer access level is not part of Amble, so there is no Developer
// session to deny; Owner and App-Only enforcement is covered by the tests below and by
// session.workspace-management-access.test.ts.

test("a saved host rule no longer blocks Owner share or publish, local or remote", () => {
  for (const remote of [false, true]) {
    const { session, setPolicy } = fixture(remote);
    expect(session.allowsAppAction("shareApp")).toBe(true);
    expect(session.allowsAppAction("publish")).toBe(true);
    setPolicy({
      shareApp: { enabled: false, minimumRole: "owner" },
      publish: { enabled: false, minimumRole: "owner" },
    });
    expect(session.allowsAppAction("shareApp")).toBe(true);
    expect(session.allowsAppAction("publish")).toBe(true);
  }
});

test("a saved publish script belongs only to a local or paired Owner, never a Hub", () => {
  const { session, authorization } = fixture(false);
  Object.assign(session, { principalId: undefined });
  authorization.replacePermissions(["daemon.manage", "publish.manage"]);
  expect(session.allowsPublishScriptOwnership()).toBe(true);

  Object.assign(session, {
    principalId: "hub:daemon:credential",
    isRemote: true,
    revalidatePrincipal: () => ({ permissions: ["daemon.manage", "workspace.write"] }),
  });
  expect(session.allowsPublishScriptOwnership()).toBe(false);

  Object.assign(session, { principalId: undefined, isRemote: false });
  authorization.replacePermissions(["publish.manage"]);
  expect(session.allowsPublishScriptOwnership()).toBe(false);
  authorization.replacePermissions(["daemon.manage"]);
  Object.assign(session, { viewerDesktop: true });
  expect(session.allowsPublishScriptOwnership()).toBe(false);
});

test("actual Session projects the new grant only to capable clients and keeps Owner invitations compatible", () => {
  const { session } = fixture();
  Object.assign(session, { clientCapabilities: new Set() });
  const message = {
    type: "status",
    payload: {
      status: "server_info",
      serverId: "host",
      permissions: ["workspace.write", "app.share"],
    },
  } as const;
  const input = {
    ...message,
    payload: { ...message.payload, permissions: [...message.payload.permissions] },
  };
  expect(session["messageForClient"](input)).toMatchObject({
    payload: { permissions: ["workspace.write"] },
  });
  Object.assign(session, { clientCapabilities: new Set([CLIENT_CAPS.appActionPolicy]) });
  expect(session["messageForClient"](input)).toMatchObject({
    payload: { permissions: ["workspace.write", "app.share"] },
  });
  expect(OWNER_PERMISSIONS).not.toContain("app.share");
  expect(OWNER_PERMISSIONS).toContain("access.manage");
});
