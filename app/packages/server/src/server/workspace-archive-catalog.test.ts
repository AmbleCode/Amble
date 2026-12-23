import { expect, test, vi } from "vitest";
import path from "node:path";
import os from "node:os";
import { WorkspaceDirectory } from "./workspace-directory.js";
import { Session } from "./session.js";
import { SessionDelivery } from "./session/owned-subscriptions/index.js";
import { SessionAuthorization } from "./authorization/index.js";
import { createTestLogger } from "../test-utils/test-logger.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "./workspace-registry.js";
import {
  freezeGitToolsQualification,
  createWorktreeLifecycle,
} from "../features/workspaces/git-tools/index.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const now = "2026-10-10T12:00:00.000Z";
const project = (id: string, archivedAt: string | null = null) => ({
  ...createPersistedProjectRecord({
    projectId: id,
    rootPath: "/private/" + id,
    kind: "git",
    displayName: id,
    createdAt: now,
    updatedAt: now,
  }),
  archivedAt,
});
const workspace = (id: string, projectId = "p", archivedAt: string | null = now) => ({
  ...createPersistedWorkspaceRecord({
    workspaceId: id,
    projectId,
    cwd: "/private/" + id,
    kind: "worktree",
    displayName: id,
    branch: "topic/" + id,
    createdAt: now,
    updatedAt: now,
  }),
  archivedAt,
});
function directoryFixture() {
  const records = [
    workspace("source", "p", null),
    workspace("a"),
    workspace("b"),
    workspace("c"),
    workspace("foreign", "other"),
    workspace("archived-project", "hidden"),
    workspace("orphan", "absent", null),
  ];
  const forbidden = vi.fn(async (): Promise<never> => {
    throw new Error("Catalogue hydrated a filesystem/provider/active descriptor");
  });
  const directory = new WorkspaceDirectory({
    logger: createTestLogger(),
    projectRegistry: { list: async () => [project("p"), project("other"), project("hidden", now)] },
    workspaceRegistry: { listAll: async () => records },
    listAgentPayloads: forbidden,
    listProviderSubagentActivity: forbidden,
    listTerminalActivityContributions: forbidden,
    buildWorkspaceDescriptor: forbidden,
    isProviderVisibleToClient: () => true,
  });
  return { directory, records, forbidden };
}
test("archive catalogue pages registered same-project metadata without hydrating active work", async () => {
  const f = directoryFixture();
  const first = await f.directory.listArchivedEntries("source", { limit: 2 });
  expect(first.entries).toEqual([]);
  expect(first.emptyProjects).toEqual([]);
  expect(first.archivedEntries.map((entry) => entry.id)).toEqual(["a", "b"]);
  expect(first.pageInfo.hasMore).toBe(true);
  const second = await f.directory.listArchivedEntries("source", {
    limit: 2,
    cursor: first.pageInfo.nextCursor!,
  });
  expect(second.archivedEntries.map((entry) => entry.id)).toEqual(["c"]);
  expect(second.pageInfo).toEqual({ hasMore: false, nextCursor: null, prevCursor: null });
  expect(JSON.stringify(first.archivedEntries)).not.toContain("/private/");
  expect(f.forbidden).not.toHaveBeenCalled();
  f.records[1].archivedAt = null;
  expect(
    (await f.directory.listArchivedEntries("source")).archivedEntries.map((entry) => entry.id),
  ).toEqual(["b", "c"]);
});
test("archive catalogue denies missing, archived and archived-project sources and invalid cursors", async () => {
  const f = directoryFixture();
  for (const id of ["missing", "a", "archived-project", "orphan"])
    await expect(f.directory.listArchivedEntries(id)).rejects.toThrow(
      "GIT_TOOLS_WORKSPACE_UNAVAILABLE",
    );
  await expect(
    f.directory.listArchivedEntries("source", { limit: 2, cursor: "invalid" }),
  ).rejects.toThrow("cursor");
});

function sessionFixture(qualified = true) {
  const session: Session = Object.create(Session.prototype);
  const source = workspace("source", "p", null);
  const authorization = new SessionAuthorization([
    "workspace.write",
    "workspace.read",
    "daemon.manage",
  ]);
  const list = vi.fn(async () => ({
    entries: [],
    emptyProjects: [],
    archivedEntries: [
      {
        id: "a",
        projectId: "p",
        name: "Archived",
        workspaceKind: "worktree" as const,
        branch: "topic",
        archivedAt: now,
      },
    ],
    pageInfo: { hasMore: false, nextCursor: null, prevCursor: null },
  }));
  const emit = vi.fn();
  let retired = false;
  const proof = {
    assertCurrent: vi.fn(() => {
      if (retired) throw new Error("GIT_TOOLS_STALE_WORKTREES");
    }),
  };
  Object.assign(session, {
    isRemote: false,
    principalId: undefined,
    viewerDesktop: false,
    developerPolicy: undefined,
    isCleanedUp: false,
    // COMPAT(botsWireNames): the outbound projection resolves a capability from the delivery
    // source, then the session's own set, exactly as a Session built by its constructor does.
    delivery: new SessionDelivery(() => {}),
    clientCapabilities: new Set(),
    clientSources: new Map(),
    gitToolsGeneration: 1,
    authorization,
    gitToolsQualification: freezeGitToolsQualification({ worktreeArchiveManagement: qualified }),
    workspaceRegistry: { get: vi.fn(async () => source) },
    gitToolsSession: { captureWorktreeSource: vi.fn(async () => proof) },
    archiveReadProofs: new WeakMap(),
    workspaceDirectory: { listArchivedEntries: list },
    emit,
  });
  const internal = session as unknown as {
    gitAuthorityFingerprint(): string;
    gitToolsAuthority: string;
    handleFetchWorkspacesRequest(request: object): Promise<void>;
    gitToolsGeneration: number;
    viewerDesktop: boolean;
    isCleanedUp: boolean;
    messageForClient(message: object): { type: string; payload: { code?: string } };
  };
  internal.gitToolsAuthority = internal.gitAuthorityFingerprint();
  const request = (extra: object = {}) =>
    internal.handleFetchWorkspacesRequest({
      type: "fetch_workspaces_request",
      requestId: "r",
      filter: { archivedForWorkspaceId: "source" },
      ...extra,
    });
  return {
    session,
    internal,
    source,
    authorization,
    list,
    emit,
    request,
    proof,
    retire: () => {
      retired = true;
    },
  };
}
test("Session archive default-OFF and revoked/viewer authority deny before catalog reads", async () => {
  for (const mode of ["off", "revoked", "viewer", "cleaned", "developer"]) {
    const f = sessionFixture(mode !== "off");
    if (mode === "revoked") f.authorization.replacePermissions([]);
    if (mode === "viewer") f.internal.viewerDesktop = true;
    if (mode === "cleaned") f.internal.isCleanedUp = true;
    if (mode === "developer")
      f.authorization.replacePermissions(["workspace.read", "workspace.write"]);
    await f.request();
    expect(f.list).not.toHaveBeenCalled();
    expect(f.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "rpc_error",
        payload: expect.objectContaining({ code: "GIT_TOOLS_DENIED" }),
      }),
    );
  }
});
test("qualified Owner archive read remains bounded and rejects active-directory subscription/sync options", async () => {
  const f = sessionFixture();
  expect(f.session.gitToolsWorktreeArchiveManagementAvailable()).toBe(true);
  await f.request({ page: { limit: 2 } });
  expect(f.list).toHaveBeenCalledWith("source", { limit: 2 });
  expect(f.emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "fetch_workspaces_response",
      payload: expect.objectContaining({ archivedEntries: expect.any(Array), entries: [] }),
    }),
  );
  f.list.mockClear();
  for (const extra of [
    { subscribe: {} },
    { sync: {} },
    { sort: [] },
    { filter: { archivedForWorkspaceId: "source", projectId: "other" } },
  ]) {
    await f.request(extra);
    expect(f.emit.mock.lastCall?.[0].payload.code).toBe("GIT_TOOLS_INVALID_REQUEST");
  }
  expect(f.list).not.toHaveBeenCalled();
});
test.each(["authority", "source", "foreign-result", "cwd", "project", "retired-project"])(
  "Session archive read refuses %s changes during metadata await",
  async (mode) => {
    const f = sessionFixture();
    const original = await f.list();
    f.list.mockImplementationOnce(async () => {
      if (mode === "authority") f.internal.gitToolsGeneration++;
      if (mode === "source") f.source.archivedAt = now;
      if (mode === "cwd") f.source.cwd = "/private/moved";
      if (mode === "project") f.source.projectId = "moved";
      if (mode === "retired-project") f.retire();
      return mode === "foreign-result"
        ? { ...original, archivedEntries: [{ ...original.archivedEntries[0], projectId: "other" }] }
        : original;
    });
    await f.request();
    expect(f.emit.mock.lastCall?.[0].type).toBe("rpc_error");
  },
);

test.each(["project-retired", "authority", "copied-page"])(
  "final Session archive projection refuses original proof %s",
  async (mode) => {
    const f = sessionFixture();
    await f.request();
    const message = f.emit.mock.lastCall![0];
    expect(f.internal.messageForClient(message).type).toBe("fetch_workspaces_response");
    if (mode === "project-retired") f.retire();
    if (mode === "authority") f.authorization.replacePermissions([]);
    if (mode === "copied-page")
      message.payload.archivedEntries = [...message.payload.archivedEntries];
    expect(f.internal.messageForClient(message).type).toBe("rpc_error");
  },
);

test.each(["during-read", "queued-delivery"])(
  "actual registry project archive and restore retires the original catalogue %s",
  async (mode) => {
    const root = await createTempDir("amble-archive-proof-", { cleanup: "manual" });
    const resolved = path.resolve(root);
    const temp = path.resolve(os.tmpdir());
    if (
      !resolved.startsWith(temp + path.sep) ||
      !path.basename(resolved).startsWith("amble-archive-proof-")
    )
      throw new Error("Fixture cleanup escaped owned temp");
    const projects = new FileBackedProjectRegistry(
      path.join(root, "projects.json"),
      createTestLogger(),
    );
    const workspaces = new FileBackedWorkspaceRegistry(
      path.join(root, "workspaces.json"),
      createTestLogger(),
    );
    const record = { ...project("p"), rootPath: root };
    await projects.upsert(record);
    await workspaces.upsert({ ...workspace("source", "p", null), cwd: root });
    const lifecycle = createWorktreeLifecycle({ projects, workspaces, active: () => true })!;
    const f = sessionFixture();
    Object.assign(f.session, {
      workspaceRegistry: workspaces,
      gitToolsSession: { captureWorktreeSource: lifecycle.capture },
    });
    const retire = async () => {
      await projects.upsert({ ...record, archivedAt: now });
      await projects.upsert(record);
    };
    try {
      if (mode === "during-read") {
        const payload = await f.list();
        f.list.mockImplementationOnce(async () => {
          await retire();
          return payload;
        });
        await f.request();
        expect(f.emit.mock.lastCall?.[0].type).toBe("rpc_error");
      } else {
        await f.request();
        const message = f.emit.mock.lastCall![0];
        expect(f.internal.messageForClient(message).type).toBe("fetch_workspaces_response");
        await retire();
        expect(f.internal.messageForClient(message).type).toBe("rpc_error");
      }
    } finally {
      lifecycle.dispose();
      await removeTempDir(resolved);
    }
  },
);
