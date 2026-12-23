import { realpath } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { createCodeIntelligenceAccessResolver } from "./authority.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test("authority re-resolves actor, grants and project/workspace/root identities after awaits", async () => {
  const root = await createTempDir("amble-code-authority-", { cleanup: "manual" });
  try {
    let session = {};
    let actor = {
      cwd: root,
      workspaceId: "workspace-a",
      provider: "codex",
      owner: { kind: "device" as const, principalId: "developer" },
    };
    let workspace = { cwd: root, projectId: "project-a" };
    let project = { rootPath: root, archivedAt: null as string | null };
    let allowed = true;
    let internal = false;
    let mutateDuringRead = false;
    const resolve = createCodeIntelligenceAccessResolver({
      getAgent: () => ({ ...actor, session, internal }),
      getWorkspace: async () => workspace,
      getProject: async () => {
        if (mutateDuringRead) workspace = { ...workspace, projectId: "foreign" };
        return project;
      },
      isRemoteModelProvider: () => false,
      requirePrincipal: () => {
        if (!allowed) throw new Error("PRIVATE_PATH");
        return {
          permissions: ["workspace.read", "workspace.write", "hub.execute"],
          developer: { projectIds: ["project-a"] },
        };
      },
      sourceReadPolicy: () => ({ authorizeRead: async () => true }),
    });
    expect(await resolve(undefined)).toBeNull();
    const access = await resolve("caller");
    expect(access).not.toBeNull();
    internal = true;
    expect(await resolve("caller")).toBeNull();
    internal = false;
    const localResolve = createCodeIntelligenceAccessResolver({
      getAgent: () => ({ ...actor, owner: undefined }),
      getWorkspace: async () => workspace,
      getProject: async () => project,
      isRemoteModelProvider: () => false,
      requirePrincipal: () => {
        throw new Error("Local Owner must not fabricate a principal");
      },
    });
    expect(await localResolve("local-owner")).not.toBeNull();
    allowed = false;
    expect(await access!.authorize()).toBe(false);
    allowed = true;
    const previousSession = session;
    session = {};
    expect(await access!.authorize()).toBe(false);
    session = previousSession;
    actor = { ...actor, owner: { kind: "device", principalId: "other" } };
    expect(await access!.authorize()).toBe(false);
    actor = { ...actor, owner: { kind: "device", principalId: "developer" } };
    project = { ...project, archivedAt: "now" };
    expect(await access!.authorize()).toBe(false);
    project = { ...project, archivedAt: null };
    mutateDuringRead = true;
    expect(await access!.authorize()).toBe(false);
    mutateDuringRead = false;
    workspace = { cwd: root, projectId: "project-a" };
    actor = { ...actor, cwd: path.dirname(root) };
    expect(await resolve("caller")).toBeNull();
  } finally {
    await removeTempDir(root);
  }
});

test("a record refresh keeps access, and a change of placement ends it", async () => {
  const root = await realpath(process.cwd());
  let workspace = { cwd: root, projectId: "project-a", worktreeRoot: root, updatedAt: "1" };
  const resolve = createCodeIntelligenceAccessResolver({
    getAgent: () => ({ cwd: root, provider: "codex", workspaceId: "workspace-a" }),
    getWorkspace: async () => workspace,
    getProject: async () => ({ rootPath: root, updatedAt: workspace.updatedAt }),
    isRemoteModelProvider: () => false,
    requirePrincipal: () => ({ permissions: [] }),
  });
  const access = (await resolve("agent-a"))!;

  workspace = { ...workspace, worktreeRoot: root.replaceAll("\\", "/"), updatedAt: "2" };
  await expect(access.authorize()).resolves.toBe(true);

  workspace = { ...workspace, cwd: path.dirname(root) };
  await expect(access.authorize()).resolves.toBe(false);
});
