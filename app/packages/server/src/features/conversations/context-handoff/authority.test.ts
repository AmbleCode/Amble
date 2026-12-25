import { mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { ManagedAgent } from "../../../server/agent/agent-manager.js";
import type { WorkspaceRegistry, ProjectRegistry } from "../../../server/workspace-registry.js";
import { ContextHandoffAuthority } from "./authority.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});
async function fixture() {
  const root = await createTempDir("amble-handoff-authority-", { cleanup: "manual" });
  roots.push(root);
  const cwd = join(root, "workspace");
  const outside = join(root, "outside");
  await mkdir(cwd);
  await mkdir(outside);
  const workspace = { workspaceId: "workspace", projectId: "project", cwd, archivedAt: null };
  const project = { projectId: "project", archivedAt: null };
  let current = { permissions: ["workspace.write"] };
  let revoked = false;
  const getWorkspace = vi.fn(
    async () => workspace as Awaited<ReturnType<WorkspaceRegistry["get"]>>,
  );
  const getProject = vi.fn(async () => project as Awaited<ReturnType<ProjectRegistry["get"]>>);
  const authority = new ContextHandoffAuthority({
    workspaces: { get: getWorkspace },
    projects: { get: getProject },
    requirePrincipal: () => {
      if (revoked) throw new Error("private grant error");
      return current;
    },
    isRemoteModelProvider: (provider) => provider.startsWith("remote:"),
  });
  const agent = {
    id: "agent",
    provider: "codex",
    workspaceId: "workspace",
    cwd,
    owner: { kind: "device", principalId: "creator" },
  } as ManagedAgent;
  return {
    root,
    cwd,
    outside,
    workspace,
    project,
    authority,
    agent,
    getWorkspace,
    getProject,
    revoke: () => {
      revoked = true;
    },
    viewer: () => {
      current = { permissions: ["workspace.read"] };
    },
  };
}
test("retains current Owner and host-local authority", async () => {
  const f = await fixture();
  await expect(f.authority.authorize(f.agent)).resolves.toBeUndefined();
  expect(f.authority.runOptions(f.agent)).toEqual({});
  f.agent.owner = undefined;
  await expect(f.authority.authorize(f.agent)).resolves.toBeUndefined();
  f.revoke(); // Host-local Owner does not acquire a device/cloud dependency.
  expect(() => f.authority.assert(f.agent)).not.toThrow();
});
test.each([
  "viewer",
  "revoked",
  "missing workspace",
  "archived workspace",
  "missing project",
  "archived project",
  "outside",
  "daemon",
  "untrusted",
])("denies %s", async (scenario) => {
  const f = await fixture();
  if (scenario === "viewer") f.viewer();
  if (scenario === "revoked") f.revoke();
  if (scenario === "missing workspace") f.getWorkspace.mockResolvedValue(null);
  if (scenario === "archived workspace") Object.assign(f.workspace, { archivedAt: "today" });
  if (scenario === "missing project") f.getProject.mockResolvedValue(null);
  if (scenario === "archived project") Object.assign(f.project, { archivedAt: "today" });
  if (scenario === "outside") f.agent.cwd = f.outside;
  if (scenario === "daemon")
    f.agent.owner = { kind: "daemon", daemonId: "host", executionId: "job" };
  if (scenario === "untrusted")
    Object.assign(f.workspace, {
      untrustedSource: {
        kind: "change_request",
        forge: "github",
        number: 5,
        headRepository: "outside",
      },
    });
  await expect(f.authority.authorize(f.agent)).rejects.toThrow("CONTEXT_HANDOFF_DENIED");
  expect(() => f.authority.assert(f.agent)).toThrow("CONTEXT_HANDOFF_DENIED");
});
test("resolves filesystem links rather than admitting a lexical path escape", async () => {
  const f = await fixture();
  const link = join(f.cwd, "linked");
  await symlink(f.outside, link, process.platform === "win32" ? "junction" : "dir");
  f.agent.cwd = link;
  await expect(f.authority.authorize(f.agent)).rejects.toThrow("CONTEXT_HANDOFF_DENIED");
  expect(() => f.authority.assert(f.agent)).toThrow("CONTEXT_HANDOFF_DENIED");
});

test.each(["Owner outside", "Owner symlink", "Developer outside", "Developer symlink"])(
  "ACH-01 %s: a warm workspace cannot admit a rejected agent",
  async (scenario) => {
    const f = await fixture();
    if (scenario.startsWith("Owner")) f.agent.owner = undefined;
    await f.authority.authorize(f.agent);
    expect(() => f.authority.assert(f.agent)).not.toThrow();
    const another = { ...f.agent, id: "another" };
    await f.authority.authorize(another); // A distinct valid agent warms this same workspace.
    const badCwd = scenario.endsWith("symlink") ? join(f.cwd, "escape") : f.outside;
    if (scenario.endsWith("symlink"))
      await symlink(f.outside, badCwd, process.platform === "win32" ? "junction" : "dir");
    f.agent.cwd = badCwd;
    await expect(f.authority.authorize(f.agent)).rejects.toThrow("CONTEXT_HANDOFF_DENIED");
    expect(() => f.authority.assert(f.agent)).toThrow("CONTEXT_HANDOFF_DENIED");
    expect(() => f.authority.assert(another)).not.toThrow(); // Unrelated valid approval is retained.
  },
);
test("a late rejected attempt cannot erase a newer valid per-agent approval", async () => {
  const f = await fixture();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.getProject.mockImplementationOnce(async () => {
    await gate;
    return f.project as Awaited<ReturnType<ProjectRegistry["get"]>>;
  });
  const outside = { ...f.agent, cwd: f.outside };
  const rejected = f.authority.authorize(outside).catch((error: unknown) => error);
  await vi.waitFor(() => expect(f.getProject).toHaveBeenCalledOnce());
  await f.authority.authorize(f.agent);
  release();
  expect(await rejected).toEqual(expect.objectContaining({ message: "CONTEXT_HANDOFF_DENIED" }));
  expect(() => f.authority.assert(outside)).toThrow("CONTEXT_HANDOFF_DENIED");
  expect(() => f.authority.assert(f.agent)).not.toThrow();
});
test.each(["workspace", "project"])(
  "%s mutation invalidates the provider dispatch boundary",
  async (scope) => {
    const f = await fixture();
    f.agent.owner = undefined;
    await f.authority.authorize(f.agent);
    if (scope === "workspace") f.authority.invalidateWorkspace("workspace");
    else f.authority.invalidateProject("project");
    expect(() => f.authority.assert(f.agent)).toThrow("CONTEXT_HANDOFF_DENIED");
  },
);
test("a mutation while registry lookup yields cannot warm stale authority", async () => {
  const f = await fixture();
  f.getProject.mockImplementationOnce(async () => {
    f.authority.invalidateWorkspace("workspace");
    return f.project as Awaited<ReturnType<ProjectRegistry["get"]>>;
  });
  await expect(f.authority.authorize(f.agent)).rejects.toThrow("CONTEXT_HANDOFF_DENIED");
  expect(() => f.authority.assert(f.agent)).toThrow("CONTEXT_HANDOFF_DENIED");
});
test("remote execution runs as the Owner and rechecks revocation", async () => {
  const f = await fixture();
  f.agent.provider = "remote:paired-host";
  await f.authority.authorize(f.agent);
  const options = f.authority.runOptions(f.agent);
  expect(options.remoteExecutionActor).toEqual({ kind: "owner" });
  f.revoke();
  await expect(options.assertRemoteExecutionAuthority?.()).rejects.toThrow(
    "CONTEXT_HANDOFF_DENIED",
  );
});
