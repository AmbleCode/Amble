import { expect, test, vi } from "vitest";
import type { HostRemoteAccess } from "@getpaseo/protocol/messages";
import { Session } from "./session.js";
import { SessionAuthorization } from "./authorization/index.js";

/** Same inert prototype harness as Session policy suites: no constructor/listeners/providers. */
function fixture() {
  let policy: HostRemoteAccess = {
    desktop: { enabled: true, minimumRole: "owner" },
    publish: { enabled: true, minimumRole: "owner" },
    shareApp: { enabled: true, minimumRole: "owner" },
  };
  let agent = {
    workspaceId: "workspace",
    config: { cwd: "C:/workflow-fixture/project" },
    owner: { kind: "device", principalId: "origin" } as
      | { kind: string; principalId?: string }
      | undefined,
    restartRecovery: undefined as { principalId: string } | undefined,
  };
  const ownerPermissions = [
    "workspace.read",
    "workspace.write",
    "publish.manage",
    "access.manage",
    "daemon.manage",
    "desktop.use",
  ];
  let principal: { permissions: string[] } | undefined = { permissions: ownerPermissions };
  const workspace = { projectId: "project", cwd: agent.config.cwd };
  const projectList = vi.fn(async () => [{ rootPath: workspace.cwd }]);
  const session = Object.assign(Object.create(Session.prototype) as Session, {
    sessionId: "original-session",
    principalId: "origin",
    isCleanedUp: false,
    viewerDesktop: false,
    isRemote: true,
    authorization: new SessionAuthorization(ownerPermissions),
    developerPolicy: undefined,
    agentManager: { getAgent: () => agent, getLocalWorkflowOrigin: () => undefined },
    revalidatePrincipal: vi.fn((id: string) => (id === "origin" ? principal : undefined)),
    workspaceRegistry: { get: async () => workspace, listAll: async () => [workspace] },
    projectRegistry: { get: async () => ({}), list: projectList },
    daemonConfigStore: { get: () => ({ features: { remoteAccess: policy } }) },
    lockedHost: { allowsRemoteDesktop: vi.fn(() => true) },
  });
  return {
    session,
    projectList,
    policy: (next: HostRemoteAccess) => {
      policy = next;
    },
    principal: (next: typeof principal) => {
      principal = next;
    },
    agent: (next: Partial<typeof agent>) => {
      agent = { ...agent, ...next };
    },
  };
}

test("actual Session keeps original desktop admission separate from receiving Owner controls", async () => {
  const original = fixture();
  const receiver = fixture();
  Object.assign(receiver.session, {
    principalId: "receiving-owner",
    developerPolicy: undefined,
    authorization: new SessionAuthorization([
      "workspace.read",
      "workspace.write",
      "daemon.manage",
      "desktop.use",
    ]),
  });
  expect(receiver.session["desktopViewingAllowed"]()).toBe(true);
  // Saved host rules are retained for older peers but no longer gate (COMPAT(hostRulesRetired)).
  original.policy({ desktop: { enabled: false, minimumRole: "owner" } });
  const access = await original.session.resolveAgentWorkflowAccess("agent");
  expect(access).not.toBeNull();
  expect(await access!.authorize("remote-desktop")).toBe(true);
  Object.assign(original.session, { viewerDesktop: true });
  expect(await access!.authorize("remote-desktop")).toBe(false);
  expect(receiver.session["desktopViewingAllowed"]()).toBe(true);
});

test("native extension access retains placement without changing ordinary workflow resolution", async () => {
  const original = fixture();
  let current = true;
  const assertCurrent = () => {
    if (!current) throw new Error("moved");
  };
  Object.assign(original.session, {
    developerPolicy: undefined,
    authorization: new SessionAuthorization(["workspace.read", "workspace.write", "daemon.manage"]),
    revalidatePrincipal: () => ({
      permissions: ["workspace.read", "workspace.write", "daemon.manage"],
    }),
    workspaceRegistry: {
      get: async () => ({ projectId: "project", cwd: "C:/workflow-fixture/project" }),
      capturePlacement: async () => ({ record: { projectId: "project" }, assertCurrent }),
    },
    projectRegistry: {
      get: async () => ({}),
      capturePlacement: async () => ({ record: {}, assertCurrent }),
    },
  });
  const ordinary = (await original.session.resolveAgentWorkflowAccess("agent"))!;
  expect(ordinary.current).toBeUndefined();
  const access = (await original.session.resolveAgentWorkflowAccess("agent", {
    retainPlacement: true,
  }))!;
  expect(await access.authorize("extension")).toBe(true);
  current = false;
  expect(access.current?.("extension")).toBe(false);
  expect(await access.authorize("extension")).toBe(false);
});

test("actual Session refuses missing/foreign and daemon provenance even with a restart principal", async () => {
  const original = fixture();
  original.agent({ owner: undefined });
  expect(await original.session.resolveAgentWorkflowAccess("agent")).toBeNull();
  original.agent({ owner: { kind: "device", principalId: "other" } });
  expect(await original.session.resolveAgentWorkflowAccess("agent")).toBeNull();
  original.agent({ owner: { kind: "daemon" }, restartRecovery: { principalId: "origin" } });
  expect(await original.session.resolveAgentWorkflowAccess("agent")).toBeNull();
  expect(original.projectList).not.toHaveBeenCalled();
});

test("actual Session rechecks Publish rules after original reauthorization and outgoing delivery", async () => {
  const original = fixture();
  const access = (await original.session.resolveAgentWorkflowAccess("agent"))!;
  expect(await access.authorize("publish")).toBe(true);
  // The retired host rule neither widens nor narrows Publish; the Session grant decides.
  original.policy({ publish: { enabled: false, minimumRole: "owner" } });
  expect(await access.authorize("publish")).toBe(true);
  Object.assign(original.session, {
    authorization: new SessionAuthorization(["workspace.read", "workspace.write"]),
  });
  expect(await access.authorize("publish")).toBe(false);
  Object.assign(original.session, {
    authorization: new SessionAuthorization([
      "workspace.read",
      "workspace.write",
      "publish.manage",
      "access.manage",
      "daemon.manage",
    ]),
  });
  expect(await access.authorize("publish")).toBe(true);
  original.principal(undefined);
  expect(await access.authorize("publish")).toBe(false);
  expect(await access.authorize("discover")).toBe(false);
});

test("actual Session retains registered roots, locked desktop and late principal fences", async () => {
  const original = fixture();
  const access = (await original.session.resolveAgentWorkflowAccess("agent"))!;
  original.projectList.mockResolvedValueOnce([]);
  Object.assign(original.session, {
    workspaceRegistry: {
      get: async () => ({ projectId: "project", cwd: "C:/workflow-fixture/project" }),
      listAll: async () => [],
    },
  });
  expect(await access.authorize("publish")).toBe(false);
  Object.assign(original.session, { lockedHost: { allowsRemoteDesktop: () => false } });
  expect(await access.authorize("remote-desktop")).toBe(false);
  original.principal(undefined);
  expect(await access.authorize("discover")).toBe(false);
  expect(await access.authorize("file-download")).toBe(false);
});

test("actual Session withdraws desktop access during the final awaited placement", async () => {
  const original = fixture();
  const access = (await original.session.resolveAgentWorkflowAccess("agent"))!;
  let reads = 0;
  Object.assign(original.session, {
    workspaceRegistry: {
      get: async () => {
        if (++reads === 2)
          Object.assign(original.session, { lockedHost: { allowsRemoteDesktop: () => false } });
        return { projectId: "project", cwd: "C:/workflow-fixture/project" };
      },
    },
  });
  expect(await access.authorize("remote-desktop")).toBe(false);
  expect(reads).toBe(2);
});
