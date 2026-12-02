import { expect, test, vi } from "vitest";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import { createWorkspaceManagementAuthority } from "./authority.js";

function project(projectId: string, rootPath: string, archivedAt: string | null = null) {
  return { projectId, rootPath, archivedAt } as Awaited<ReturnType<ProjectRegistry["get"]>>;
}

function workspace(workspaceId: string, projectId: string, cwd: string) {
  return { workspaceId, projectId, cwd, archivedAt: null } as Awaited<
    ReturnType<WorkspaceRegistry["get"]>
  >;
}

function registries() {
  let projectMutation: ((mutation: unknown) => void) | undefined;
  let workspaceMutation: ((mutation: unknown) => void) | undefined;
  const projects = {
    get: vi.fn(async (id: string) => (id === "missing" ? null : project(id, "/p"))),
    subscribeToMutations: vi.fn((listener: (mutation: unknown) => void) => {
      projectMutation = listener;
      return () => undefined;
    }),
  } as unknown as ProjectRegistry;
  const workspaces = {
    get: vi.fn(async (id: string) =>
      id === "missing" ? null : workspace(id, id === "other-project" ? "other" : "p", "/w"),
    ),
    subscribeToMutations: vi.fn((listener: (mutation: unknown) => void) => {
      workspaceMutation = listener;
      return () => undefined;
    }),
  } as unknown as WorkspaceRegistry;
  return {
    projects,
    workspaces,
    emitProjectMutation: (mutation: unknown) => projectMutation?.(mutation),
    emitWorkspaceMutation: (mutation: unknown) => workspaceMutation?.(mutation),
  };
}

function setup(overrides: { allowed?: boolean; allowsBoard?: boolean; allowsProject?: boolean } = {}) {
  const ports = registries();
  const result = createWorkspaceManagementAuthority({
    sessionId: "session-1",
    callerId: "caller-1",
    allowed: () => overrides.allowed !== false,
    allowsBoard: () => overrides.allowsBoard !== false,
    allowsProject: () => overrides.allowsProject !== false,
    projects: ports.projects,
    workspaces: ports.workspaces,
  });
  return { ...result, ...ports };
}

test("delegates live authority and identity", () => {
  const denied = setup({ allowed: false, allowsProject: false });
  expect(denied.authority.sessionId).toBe("session-1");
  expect(denied.authority.callerId).toBe("caller-1");
  expect(denied.authority.allowed()).toBe(false);
  expect(denied.authority.allowsProject("p")).toBe(false);
});

test("project and scope existence require an active record and matching project", async () => {
  const { authority } = setup();
  expect(await authority.projectExists("p")).toBe(true);
  expect(await authority.projectExists("missing")).toBe(false);
  expect(await authority.scopeExists({ projectId: "p", workspaceId: "w" })).toBe(
    true,
  );
  expect(
    await authority.scopeExists({ projectId: "p", workspaceId: "other-project" }),
  ).toBe(false);
  expect(await authority.scopeExists({ projectId: "p", workspaceId: "missing" })).toBe(
    false,
  );
});

test("a changed project root revokes scopes recorded earlier", async () => {
  const { authority, emitProjectMutation } = setup();
  const changes: Array<{ projectId?: string; revoked: boolean }> = [];
  authority.subscribeScopes((change) => changes.push(change));
  await authority.projectExists("p");
  emitProjectMutation({ kind: "upsert", projectId: "p", project: project("p", "/moved") });
  emitProjectMutation({ kind: "remove", projectId: "p" });
  expect(changes[0]).toMatchObject({ projectId: "p", revoked: true });
  expect(changes[1]).toMatchObject({ projectId: "p", revoked: true });
});

test("a workspace upsert at the recorded path stays current", async () => {
  const { authority, emitWorkspaceMutation } = setup();
  const changes: Array<{ workspaceId?: string; revoked: boolean }> = [];
  authority.subscribeScopes((change) => changes.push(change));
  await authority.scopeExists({ projectId: "p", workspaceId: "w" });
  emitWorkspaceMutation({
    kind: "upsert",
    workspaceId: "w",
    workspace: workspace("w", "p", "/w"),
  });
  expect(changes[0]).toMatchObject({ workspaceId: "w", revoked: false });
});

test("board authority is denied when the session is not a developer", () => {
  const { boardAuthority } = setup({ allowsBoard: false });
  expect(() => boardAuthority.assertDeveloper()).toThrow("WORKSPACE_BOARD_DENIED");
});
