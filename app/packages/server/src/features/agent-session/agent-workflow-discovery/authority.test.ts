import { describe, expect, it, vi } from "vitest";
import { createAgentWorkflowAccess, type AgentWorkflowAuthorityOptions } from "./authority.js";

function fixture() {
  let current = true;
  let agent: ReturnType<AgentWorkflowAuthorityOptions["readAgent"]> = {
    agentId: "a",
    workspaceId: "w",
    cwd: "C:/project",
    originId: "device",
    originKey: "device:1",
  };
  let projectId = "p";
  let allowed = true;
  const publishAllowed = vi.fn(async () => allowed);
  const options: AgentWorkflowAuthorityOptions = {
    agentId: "a",
    sessionId: "session",
    principalId: "device",
    developer: true,
    current: () => current,
    readAgent: () => agent,
    principal: () =>
      allowed
        ? { permissions: ["workspace.read", "workspace.write"], developer: { projectIds: ["p"] } }
        : undefined,
    workspace: async () => ({ projectId, cwd: "C:/project" }),
    project: async () => ({}),
    resourcesAllowed: async () => allowed,
    publishAllowed,
    shareAllowed: () => allowed,
    publishCurrent: () => allowed,
    desktopAllowed: () => allowed,
  };
  return {
    options,
    publishAllowed,
    setCurrent: (value: boolean) => {
      current = value;
    },
    setAllowed: (value: boolean) => {
      allowed = value;
    },
    setProject: (value: string) => {
      projectId = value;
    },
    setAgent: (value: typeof agent) => {
      agent = value;
    },
  };
}
describe("original agent workflow authority", () => {
  it("keeps native extension calls owner-only and fences later management revocation", async () => {
    const test = fixture();
    test.options.capturePlacement = async () => () => {};
    const developer = (await createAgentWorkflowAccess(test.options))!;
    expect(await developer.authorize("extension")).toBe(false);
    expect(developer.current?.("extension")).toBe(false);
    test.options.developer = false;
    test.options.extensionAllowed = () => true;
    let manage = true;
    test.options.principal = () => ({
      permissions: ["workspace.read", "workspace.write", ...(manage ? ["daemon.manage"] : [])],
    });
    const owner = (await createAgentWorkflowAccess(test.options))!;
    expect(await owner.authorize("extension")).toBe(true);
    expect(owner.current?.("extension")).toBe(true);
    manage = false;
    expect(owner.current?.("extension")).toBe(false);
    expect(await owner.authorize("extension")).toBe(false);
    expect(await owner.authorize("discover")).toBe(true);
    manage = true;
    test.options.extensionAllowed = () => false;
    expect(await owner.authorize("extension")).toBe(false);
  });
  it("retains the registry placement fence for delayed build-status output", async () => {
    const test = fixture();
    let placementCurrent = true;
    test.options.capturePlacement = async () => () => {
      if (!placementCurrent) throw new Error("placement changed");
    };
    const access = await createAgentWorkflowAccess(test.options);
    expect(access?.current?.()).toBe(true);
    placementCurrent = false;
    expect(access?.current?.()).toBe(false);
    expect(await access?.authorize("native-preview")).toBe(false);
  });

  it("does not offer a retained-output fence without registry support", async () => {
    const test = fixture();
    const access = await createAgentWorkflowAccess(test.options);
    expect(access?.current).toBeUndefined();
    expect(await access?.authorize("discover")).toBe(true);
  });

  it("refuses missing/foreign provenance rather than inferring an Owner", async () => {
    const test = fixture();
    test.setAgent({ agentId: "a", workspaceId: "w", cwd: "C:/project", originKey: "unknown" });
    expect(await createAgentWorkflowAccess(test.options)).toBeNull();
    test.setAgent({
      agentId: "a",
      workspaceId: "w",
      cwd: "C:/project",
      originId: "foreign",
      originKey: "foreign",
    });
    expect(await createAgentWorkflowAccess(test.options)).toBeNull();
    expect(test.publishAllowed).not.toHaveBeenCalled();
  });
  it("rechecks original grants, immutable placement and session retirement", async () => {
    const test = fixture();
    const access = (await createAgentWorkflowAccess(test.options))!;
    expect(await access.authorize("publish")).toBe(true);
    expect(await access.authorize("file-download")).toBe(false);
    test.setAllowed(false);
    expect(await access.authorize("publish")).toBe(false);
    test.setAllowed(true);
    test.setProject("other");
    expect(await access.authorize("discover")).toBe(false);
    test.setProject("p");
    test.setCurrent(false);
    expect(await access.authorize("discover")).toBe(false);
  });
  it("refuses original identity changes during an awaited Publish check", async () => {
    const test = fixture();
    test.publishAllowed.mockImplementation(async () => {
      test.setAgent({
        agentId: "a",
        workspaceId: "w",
        cwd: "C:/project",
        originId: "device",
        originKey: "replaced",
      });
      return true;
    });
    const access = (await createAgentWorkflowAccess(test.options))!;
    expect(await access.authorize("publish")).toBe(false);
  });
  it("does not let a receiving Owner chooser bypass original desktop policy or proxy provenance", async () => {
    const test = fixture();
    test.options.desktopAllowed = () => false;
    const access = (await createAgentWorkflowAccess(test.options))!;
    expect(await access.authorize("discover")).toBe(true);
    expect(await access.authorize("remote-desktop")).toBe(false);
    test.setAgent({
      agentId: "a",
      workspaceId: "w",
      cwd: "C:/project",
      originId: "device",
      originKey: "proxy",
      daemonOwned: true,
    });
    expect(await createAgentWorkflowAccess(test.options)).toBeNull();
  });
});
