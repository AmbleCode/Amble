import { describe, expect, it, vi } from "vitest";
import {
  createWorkspaceBoardAuthority,
  type WorkspaceBoardAuthorityOptions,
} from "./board-authority.js";

type Project = NonNullable<Awaited<ReturnType<WorkspaceBoardAuthorityOptions["project"]>>>;
type Workspace = NonNullable<Awaited<ReturnType<WorkspaceBoardAuthorityOptions["workspace"]>>>;

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fixture() {
  const state = { developer: true };
  const projects = new Map<string, Project>([
    ["project-a", { rootPath: "/projects/a", archivedAt: null }],
    ["project-b", { rootPath: "/projects/b", archivedAt: null }],
  ]);
  const workspaces = new Map<string, Workspace>([
    ["workspace-a", { projectId: "project-a", cwd: "/projects/a/worktree", archivedAt: null }],
    ["workspace-b", { projectId: "project-b", cwd: "/projects/b/worktree", archivedAt: null }],
  ]);
  const projectEpochs = new Map<string, number>();
  const workspaceEpochs = new Map<string, number>();
  const allowedProjects = new Set(projects.keys());
  const allowedWorkspaces = new Set(workspaces.keys());
  const options = {
    callerId: "paired-developer-device",
    assertDeveloper: vi.fn(() => {
      if (!state.developer) throw new Error("WORKSPACE_BOARD_DENIED");
    }),
    project: vi.fn<WorkspaceBoardAuthorityOptions["project"]>(async (id) => {
      const project = projects.get(id);
      return project ? { ...project } : null;
    }),
    workspace: vi.fn<WorkspaceBoardAuthorityOptions["workspace"]>(async (id) => {
      const workspace = workspaces.get(id);
      return workspace ? { ...workspace } : null;
    }),
    projectEpoch: (id: string) => projectEpochs.get(id) ?? 0,
    workspaceEpoch: (id: string) => workspaceEpochs.get(id) ?? 0,
    allowsProject: vi.fn(async (id: string) => allowedProjects.has(id)),
    allowsWorkspace: vi.fn(async (id: string) => allowedWorkspaces.has(id)),
    allowsProjectNow: (id: string) => allowedProjects.has(id),
    rememberProject: vi.fn<(id: string, rootPath: string) => void>(),
    rememberWorkspace: vi.fn<(id: string, cwd: string) => void>(),
  } satisfies WorkspaceBoardAuthorityOptions;
  const authority = createWorkspaceBoardAuthority(options);
  const current = (projectId = "project-a", workspaceId?: string) => {
    if (!authority.assertCurrent) throw new Error("Missing production final fence");
    authority.assertCurrent(projectId, workspaceId);
  };
  return {
    state,
    projects,
    workspaces,
    projectEpochs,
    workspaceEpochs,
    allowedProjects,
    allowedWorkspaces,
    options,
    authority,
    current,
  };
}

type Fixture = ReturnType<typeof fixture>;

async function admitScope(f: Fixture) {
  await f.authority.assertProject("project-a");
  await f.authority.assertWorkspace("workspace-a", "project-a");
  f.current("project-a", "workspace-a");
}

function projectChange(f: Fixture, change: "archive" | "root" | "remove", id = "project-a") {
  const old = f.projects.get(id)!;
  if (change === "remove") f.projects.delete(id);
  else
    f.projects.set(id, {
      ...old,
      ...(change === "archive"
        ? { archivedAt: "2026-10-20T17:00:00.000Z" }
        : { rootPath: `${old.rootPath}-moved` }),
    });
  f.projectEpochs.set(id, (f.projectEpochs.get(id) ?? 0) + 1);
}

function workspaceChange(
  f: Fixture,
  change: "archive" | "move" | "root" | "remove",
  id = "workspace-a",
) {
  const old = f.workspaces.get(id)!;
  if (change === "remove") f.workspaces.delete(id);
  else if (change === "archive")
    f.workspaces.set(id, { ...old, archivedAt: "2026-10-20T17:00:00.000Z" });
  else if (change === "move") f.workspaces.set(id, { ...old, projectId: "project-b" });
  else f.workspaces.set(id, { ...old, cwd: `${old.cwd}-moved` });
  f.workspaceEpochs.set(id, (f.workspaceEpochs.get(id) ?? 0) + 1);
}

const projectAwaitCases = (["record", "policy"] as const).flatMap((stage) =>
  (["archive", "root", "remove"] as const).map((change) => ({ stage, change })),
);
const workspaceAwaitCases = (["record", "policy"] as const).flatMap((stage) =>
  (["archive", "move", "root", "remove"] as const).map((change) => ({ stage, change })),
);

describe("Session workspace board authority", () => {
  it("denies an unavailable developer before reading either registry", async () => {
    const f = fixture();
    f.state.developer = false;
    await expect(f.authority.assertProject("project-a")).rejects.toThrow("WORKSPACE_BOARD_DENIED");
    await expect(f.authority.assertWorkspace("workspace-a", "project-a")).rejects.toThrow(
      "WORKSPACE_BOARD_DENIED",
    );
    expect(() => f.current()).toThrow("WORKSPACE_BOARD_DENIED");
    expect(f.options.project).not.toHaveBeenCalled();
    expect(f.options.workspace).not.toHaveBeenCalled();
    expect(f.options.rememberProject).not.toHaveBeenCalled();
    expect(f.options.rememberWorkspace).not.toHaveBeenCalled();
  });

  it("requires admission for the exact project and workspace, including epoch zero", async () => {
    const f = fixture();
    expect(f.authority.callerId).toBe("paired-developer-device");
    expect(() => f.current()).toThrow("WORKSPACE_BOARD_DENIED");
    await admitScope(f);
    expect(f.options.rememberProject).toHaveBeenCalledWith("project-a", "/projects/a");
    expect(f.options.rememberWorkspace).toHaveBeenCalledWith("workspace-a", "/projects/a/worktree");
    expect(() => f.current("project-b")).toThrow("WORKSPACE_BOARD_DENIED");
    expect(() => f.current("project-a", "workspace-b")).toThrow("WORKSPACE_BOARD_DENIED");
    await f.authority.assertProject("project-b");
    expect(() => f.current("project-b", "workspace-a")).toThrow("WORKSPACE_BOARD_DENIED");
  });

  it.each(projectAwaitCases)(
    "cannot restore project admission after $change during $stage await",
    async ({ stage, change }) => {
      const f = fixture();
      const old = { ...f.projects.get("project-a")! };
      const entered = deferred<void>();
      const record = deferred<Project | null>();
      const policy = deferred<boolean>();
      if (stage === "record")
        f.options.project.mockImplementationOnce(() => {
          entered.resolve();
          return record.promise;
        });
      else
        f.options.allowsProject.mockImplementationOnce(() => {
          entered.resolve();
          return policy.promise;
        });
      const pending = f.authority.assertProject("project-a");
      await entered.promise;
      projectChange(f, change);
      record.resolve(old);
      policy.resolve(true);
      await expect(pending).rejects.toThrow("WORKSPACE_BOARD_DENIED");
      expect(f.options.rememberProject).not.toHaveBeenCalled();
      expect(() => f.current()).toThrow("WORKSPACE_BOARD_DENIED");
      if (stage === "record") expect(f.options.allowsProject).not.toHaveBeenCalled();
    },
  );

  it.each(workspaceAwaitCases)(
    "cannot restore workspace admission after $change during $stage await",
    async ({ stage, change }) => {
      const f = fixture();
      await f.authority.assertProject("project-a");
      const old = { ...f.workspaces.get("workspace-a")! };
      const entered = deferred<void>();
      const record = deferred<Workspace | null>();
      const policy = deferred<boolean>();
      if (stage === "record")
        f.options.workspace.mockImplementationOnce(() => {
          entered.resolve();
          return record.promise;
        });
      else
        f.options.allowsWorkspace.mockImplementationOnce(() => {
          entered.resolve();
          return policy.promise;
        });
      const pending = f.authority.assertWorkspace("workspace-a", "project-a");
      await entered.promise;
      workspaceChange(f, change);
      record.resolve(old);
      policy.resolve(true);
      await expect(pending).rejects.toThrow("WORKSPACE_BOARD_DENIED");
      expect(f.options.rememberWorkspace).not.toHaveBeenCalled();
      expect(() => f.current("project-a", "workspace-a")).toThrow("WORKSPACE_BOARD_DENIED");
      if (stage === "record") expect(f.options.allowsWorkspace).not.toHaveBeenCalled();
    },
  );
  it("rejects a project root change during workspace policy admission", async () => {
    const f = fixture();
    await f.authority.assertProject("project-a");
    const entered = deferred<void>();
    const policy = deferred<boolean>();
    f.options.allowsWorkspace.mockImplementationOnce(() => {
      entered.resolve();
      return policy.promise;
    });
    const pending = f.authority.assertWorkspace("workspace-a", "project-a");
    await entered.promise;
    projectChange(f, "root");
    policy.resolve(true);
    await expect(pending).rejects.toThrow("WORKSPACE_BOARD_DENIED");
    expect(f.options.rememberWorkspace).not.toHaveBeenCalled();
    expect(() => f.current("project-a", "workspace-a")).toThrow("WORKSPACE_BOARD_DENIED");
  });

  it.each(["project", "workspace"] as const)(
    "denies revoked developer admission during a %s policy await",
    async (scope) => {
      const f = fixture();
      const entered = deferred<void>();
      const policy = deferred<boolean>();
      if (scope === "workspace") await f.authority.assertProject("project-a");
      const readPolicy = scope === "project" ? f.options.allowsProject : f.options.allowsWorkspace;
      readPolicy.mockImplementationOnce(() => {
        entered.resolve();
        return policy.promise;
      });
      const pending =
        scope === "project"
          ? f.authority.assertProject("project-a")
          : f.authority.assertWorkspace("workspace-a", "project-a");
      await entered.promise;
      f.state.developer = false;
      policy.resolve(true);
      await expect(pending).rejects.toThrow("WORKSPACE_BOARD_DENIED");
      expect(
        scope === "project" ? f.options.rememberProject : f.options.rememberWorkspace,
      ).not.toHaveBeenCalled();
      expect(() => f.current()).toThrow("WORKSPACE_BOARD_DENIED");
    },
  );

  it("checks the current project grant after an older policy promise allows it", async () => {
    const f = fixture();
    const entered = deferred<void>();
    const policy = deferred<boolean>();
    f.options.allowsProject.mockImplementationOnce(() => {
      entered.resolve();
      return policy.promise;
    });
    const pending = f.authority.assertProject("project-a");
    await entered.promise;
    f.allowedProjects.delete("project-a");
    policy.resolve(true);
    await expect(pending).rejects.toThrow("WORKSPACE_BOARD_DENIED");
    expect(f.options.rememberProject).not.toHaveBeenCalled();
    expect(() => f.current()).toThrow("WORKSPACE_BOARD_DENIED");
  });

  it("does not treat unrelated registry mutations as revocation", async () => {
    const f = fixture();
    await f.authority.assertProject("project-a");
    const entered = deferred<void>();
    const policy = deferred<boolean>();
    f.options.allowsWorkspace.mockImplementationOnce(() => {
      entered.resolve();
      return policy.promise;
    });
    const pending = f.authority.assertWorkspace("workspace-a", "project-a");
    await entered.promise;
    projectChange(f, "archive", "project-b");
    workspaceChange(f, "remove", "workspace-b");
    policy.resolve(true);
    await pending;
    expect(() => f.current("project-a", "workspace-a")).not.toThrow();
    expect(f.options.rememberWorkspace).toHaveBeenCalledWith("workspace-a", "/projects/a/worktree");
  });

  it.each(["project", "workspace"] as const)(
    "blocks persistence and outgoing data after final %s invalidation",
    async (scope) => {
      const f = fixture();
      await admitScope(f);
      const save = vi.fn();
      const emit = vi.fn();
      // A successful awaited check is followed by a registry notification in the
      // caller's continuation. Neither write nor delivery may reuse that result.
      if (scope === "project") projectChange(f, "archive");
      else workspaceChange(f, "move");
      expect(() => {
        f.current("project-a", "workspace-a");
        save();
      }).toThrow("WORKSPACE_BOARD_DENIED");
      expect(() => {
        f.current("project-a", "workspace-a");
        emit();
      }).toThrow("WORKSPACE_BOARD_DENIED");
      expect(save).not.toHaveBeenCalled();
      expect(emit).not.toHaveBeenCalled();
    },
  );

  it.each(["developer", "project grant"] as const)(
    "checks live %s authority on final delivery",
    async (scope) => {
      const f = fixture();
      await admitScope(f);
      if (scope === "developer") f.state.developer = false;
      else f.allowedProjects.delete("project-a");
      const emit = vi.fn();
      expect(() => {
        f.current("project-a", "workspace-a");
        emit();
      }).toThrow("WORKSPACE_BOARD_DENIED");
      expect(emit).not.toHaveBeenCalled();
    },
  );

  it("requires workspace re-admission after a project root changes", async () => {
    const f = fixture();
    await admitScope(f);
    projectChange(f, "root");
    await f.authority.assertProject("project-a");
    expect(() => f.current()).not.toThrow();
    expect(() => f.current("project-a", "workspace-a")).toThrow("WORKSPACE_BOARD_DENIED");
    await f.authority.assertWorkspace("workspace-a", "project-a");
    expect(() => f.current("project-a", "workspace-a")).not.toThrow();
    expect(f.options.rememberProject).toHaveBeenLastCalledWith("project-a", "/projects/a-moved");
  });

  it("does not reuse a workspace admission under its new project", async () => {
    const f = fixture();
    await admitScope(f);
    workspaceChange(f, "move");
    await f.authority.assertProject("project-b");
    expect(() => f.current("project-a", "workspace-a")).toThrow("WORKSPACE_BOARD_DENIED");
    expect(() => f.current("project-b", "workspace-a")).toThrow("WORKSPACE_BOARD_DENIED");
    await expect(f.authority.assertWorkspace("workspace-a", "project-a")).rejects.toThrow(
      "WORKSPACE_BOARD_DENIED",
    );
    await f.authority.assertWorkspace("workspace-a", "project-b");
    expect(() => f.current("project-b", "workspace-a")).not.toThrow();
    expect(() => f.current("project-a", "workspace-a")).toThrow("WORKSPACE_BOARD_DENIED");
  });

  it("does not admit missing, archived or foreign records or denied async policies", async () => {
    const f = fixture();
    await expect(f.authority.assertProject("missing")).rejects.toThrow("WORKSPACE_BOARD_DENIED");
    projectChange(f, "archive", "project-b");
    await expect(f.authority.assertProject("project-b")).rejects.toThrow("WORKSPACE_BOARD_DENIED");
    f.options.allowsProject.mockResolvedValueOnce(false);
    await expect(f.authority.assertProject("project-a")).rejects.toThrow("WORKSPACE_BOARD_DENIED");
    expect(f.options.rememberProject).not.toHaveBeenCalled();
    await f.authority.assertProject("project-a");
    await expect(f.authority.assertWorkspace("missing", "project-a")).rejects.toThrow(
      "WORKSPACE_BOARD_DENIED",
    );
    await expect(f.authority.assertWorkspace("workspace-b", "project-a")).rejects.toThrow(
      "WORKSPACE_BOARD_DENIED",
    );
    f.options.allowsWorkspace.mockResolvedValueOnce(false);
    await expect(f.authority.assertWorkspace("workspace-a", "project-a")).rejects.toThrow(
      "WORKSPACE_BOARD_DENIED",
    );
    workspaceChange(f, "archive");
    await expect(f.authority.assertWorkspace("workspace-a", "project-a")).rejects.toThrow(
      "WORKSPACE_BOARD_DENIED",
    );
    expect(f.options.rememberWorkspace).not.toHaveBeenCalled();
    expect(() => f.current("project-a", "workspace-a")).toThrow("WORKSPACE_BOARD_DENIED");
  });
});
