import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createArtifactsService } from "../../agent-session/artifacts/index.js";
import { createWorktreeRelationshipsService } from "../worktree-relationships/index.js";
import type { EnvironmentScope } from "@getpaseo/protocol/workspace-environments";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  createEnvironmentCommandRunner,
  createWorkspaceEnvironmentsSession,
  FileEnvironmentStore,
  WorkspaceEnvironmentsService,
  type EnvironmentRepositoryPort,
} from "../workspace-environments/index.js";
import { createWorkspaceManagementSession, type WorkspaceManagementAuthority } from "./session.js";
import { recipeProcessEnvironment, type WorkspaceManagementHost } from "./host.js";
import { captureProcessIdentity } from "../../../test-utils/capture-process-identity.js";
import { waitForProcessExit } from "../../../test-utils/process-probe.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
const disposers: Array<() => Promise<void>> = [];
afterEach(async () => {
  try {
    for (const dispose of disposers.splice(0)) await dispose();
  } finally {
    for (const home of homes.splice(0)) await removeTempDir(home);
  }
});
async function fixture() {
  const home = await createTempDir("amble-workspace-management-", { cleanup: "manual" });
  homes.push(home);
  let allowed = true;
  let notifyScope: Parameters<WorkspaceManagementAuthority["subscribeScopes"]>[0] = () => undefined;
  const emit = vi.fn();
  const authority: WorkspaceManagementAuthority = {
    callerId: "paired-owner-device",
    sessionId: "session-one",
    allowed: () => allowed,
    allowsProject: (id) => id === "approved-project",
    projectExists: async (id) => id === "approved-project",
    scopeExists: async (scope) =>
      scope.projectId === "approved-project" && scope.workspaceId === "approved-workspace",
    subscribeScopes: (listener) => {
      notifyScope = listener;
      return () => {
        notifyScope = () => undefined;
      };
    },
  };
  const list = vi.fn(async () => ({ kind: "snapshot", contents: "private recipe" }));
  const host = {
    environments: {
      createSession: (
        options: Parameters<WorkspaceManagementHost["environments"]["createSession"]>[0],
      ) =>
        createWorkspaceEnvironmentsSession({
          ...options,
          service: { list, disposeSession: async () => undefined } as never,
        }),
    },
  } as WorkspaceManagementHost;
  const session = createWorkspaceManagementSession({ host, authority, emit });
  disposers.push(() => session.dispose());
  return {
    session,
    authority,
    list,
    emit,
    notify: (change: Parameters<typeof notifyScope>[0]) => notifyScope(change),
    deny: () => {
      allowed = false;
    },
  };
}

const firstScope = { projectId: "project-a", workspaceId: "workspace-a" };
const siblingScope = { projectId: "project-a", workspaceId: "workspace-b" };
const otherScope = { projectId: "project-b", workspaceId: "workspace-c" };
type ScopeChange = Parameters<Parameters<WorkspaceManagementAuthority["subscribeScopes"]>[0]>[0];

/** Registry notifications enter the production Session boundary, not a disposal spy. */
async function environmentFixture() {
  const home = await createTempDir("amble-workspace-management-", { cleanup: "manual" });
  homes.push(home);
  const projects = new Set(["project-a", "project-b"]);
  const workspaces = new Map(
    [firstScope, siblingScope, otherScope].map(
      (scope) => [scope.workspaceId, scope.projectId] as const,
    ),
  );
  const listeners = new Set<(change: ScopeChange) => void>();
  const script = join(home, "owned-recipe.cjs");
  await writeFile(
    script,
    `const fs = require('node:fs');
let input = ''; process.stdin.on('data', chunk => input += chunk);
process.stdin.on('end', () => {
  const context = JSON.parse(input);
  fs.writeFileSync('pid', String(process.pid));
  const timer = setInterval(() => {
    if (!fs.existsSync('finish')) return;
    clearInterval(timer);
    console.log(JSON.stringify({schemaVersion:1,resourceId:context.runtimeId,
      connection:{type:'lyre',connectionId:'fixture-saved-host',projectRoot:'/workspace'}}));
  }, 20);
});`,
  );
  for (const scope of [firstScope, siblingScope, otherScope])
    await mkdir(join(home, scope.workspaceId));
  const command = { file: process.execPath, args: [script], timeoutSeconds: 20 };
  const catalog = JSON.stringify({
    version: 1,
    recipes: [{ id: "fixture", name: "Fixture", create: command, destroy: command }],
  });
  const repository: EnvironmentRepositoryPort = {
    read: async () => catalog,
    compareAndWrite: async () => {
      throw new Error("Unexpected recipe write");
    },
    executionDirectory: async (scope) => join(home, scope.workspaceId),
  };
  const runner = createEnvironmentCommandRunner({
    environment: async () => ({ SystemRoot: process.env.SystemRoot, PATH: process.env.PATH }),
  });
  const run = vi.fn(runner.run);
  const store = new FileEnvironmentStore(join(home, "runtime"));
  const service = new WorkspaceEnvironmentsService({
    repository,
    store,
    runner: { run },
    connections: { validate: async () => undefined },
  });
  const host = {
    environments: {
      service,
      createSession: (
        options: Parameters<WorkspaceManagementHost["environments"]["createSession"]>[0],
      ) => createWorkspaceEnvironmentsSession({ ...options, service }),
    },
  } as WorkspaceManagementHost;
  function boundary(sessionId: string) {
    const emit = vi.fn<(message: SessionOutboundMessage) => void>();
    const session = createWorkspaceManagementSession({
      host,
      emit,
      authority: {
        sessionId,
        callerId: sessionId,
        allowed: () => true,
        allowsProject: (id) => projects.has(id),
        projectExists: async (id) => projects.has(id),
        scopeExists: async (scope) =>
          projects.has(scope.projectId) && workspaces.get(scope.workspaceId) === scope.projectId,
        subscribeScopes(listener) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
      },
    });
    return { session, emit };
  }
  const one = boundary("session-one");
  const two = boundary("session-two");
  disposers.push(async () => {
    await one.session.dispose();
    await two.session.dispose();
    await service.dispose();
  });
  let sequence = 0;
  function reply(target: typeof one, requestId: string) {
    const message = target.emit.mock.calls
      .map(([response]) => response)
      .find(
        (response) =>
          response.type === "workspace.environments.response" &&
          response.payload.requestId === requestId,
      );
    if (!message || message.type !== "workspace.environments.response" || !message.payload.ok)
      throw new Error("Expected successful environment response");
    return message.payload.data;
  }
  async function review(target: typeof one, scope: EnvironmentScope) {
    const requestId = `review-${++sequence}`;
    await target.session.dispatch({
      type: "workspace.environments.request",
      requestId,
      scope,
      command: { kind: "review", action: "create", recipeId: "fixture" },
    });
    const data = reply(target, requestId);
    if (data.kind !== "review") throw new Error("Expected recipe review");
    return data.review;
  }
  async function start(target: typeof one, scope: EnvironmentScope) {
    const prepared = await review(target, scope);
    const requestId = `execute-${++sequence}`;
    await target.session.dispatch({
      type: "workspace.environments.request",
      requestId,
      scope,
      command: { kind: "execute", reviewId: prepared.reviewId, operationId: requestId },
    });
    expect(reply(target, requestId).kind).toBe("runtime");
    let pid = 0;
    await vi.waitFor(
      async () => {
        pid = Number(await readFile(join(home, scope.workspaceId, "pid"), "utf8"));
        expect(pid).toBeGreaterThan(0);
      },
      { timeout: 14000 },
    );
    return pid;
  }
  return {
    one,
    two,
    service,
    store,
    repository,
    run,
    review,
    start,
    listeners,
    notify(change: ScopeChange) {
      for (const listener of listeners) listener(change);
    },
    archiveProject(projectId: string) {
      projects.delete(projectId);
      for (const listener of listeners) listener({ projectId, revoked: true });
    },
    removeWorkspace(scope: EnvironmentScope) {
      workspaces.delete(scope.workspaceId);
      for (const listener of listeners) listener({ ...scope, revoked: true });
    },
    finish: (scope: EnvironmentScope) => writeFile(join(home, scope.workspaceId, "finish"), "done"),
  };
}

test("a forged workspace/project pair never reaches environment storage", async () => {
  const f = await fixture();
  await f.session.dispatch({
    type: "workspace.environments.request",
    requestId: "wrong-scope",
    scope: { projectId: "approved-project", workspaceId: "another-project-workspace" },
    command: { kind: "list" },
  });
  expect(f.list).not.toHaveBeenCalled();
  expect(f.emit).toHaveBeenCalledWith(
    expect.objectContaining({
      payload: expect.objectContaining({
        ok: false,
        error: expect.objectContaining({ code: "ENVIRONMENT_DENIED" }),
      }),
    }),
  );
  await f.session.dispose();
});

test.each(["project", "workspace"] as const)(
  "an initial stale %s read cannot admit a scope after a registry update",
  async (kind) => {
    const f = await fixture();
    let finish!: (value: boolean) => void;
    let started!: () => void;
    const reading = new Promise<void>((resolve) => {
      started = resolve;
    });
    const held = () => {
      started();
      return new Promise<boolean>((resolve) => {
        finish = resolve;
      });
    };
    if (kind === "project") f.authority.projectExists = held;
    else f.authority.scopeExists = held;
    const pending = f.session.dispatch({
      type: "workspace.environments.request",
      requestId: `stale-${kind}`,
      scope: { projectId: "approved-project", workspaceId: "approved-workspace" },
      command: { kind: "list" },
    });
    await reading;
    f.notify({
      projectId: "approved-project",
      ...(kind === "workspace" ? { workspaceId: "approved-workspace" } : {}),
      revoked: false,
    });
    finish(true);
    await pending;
    expect(f.list).not.toHaveBeenCalled();
    expect(f.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          ok: false,
          error: expect.objectContaining({ code: "ENVIRONMENT_DENIED" }),
        }),
      }),
    );
  },
);

test("recipe commands retain tool paths without inheriting account or provider secrets", () => {
  expect(
    recipeProcessEnvironment({
      PATH: "tools",
      HOME: "profile",
      TEMP: "scratch",
      OPENAI_API_KEY: "private",
      AWS_SECRET_ACCESS_KEY: "private",
      LYRE_PASSWORD: "private",
      NODE_OPTIONS: "--require private",
      ELECTRON_RUN_AS_NODE: "1",
    }),
  ).toEqual({ PATH: "tools", HOME: "profile", TEMP: "scratch" });
});

test.each(["workspace removal", "project archive"] as const)(
  "%s aborts its actual in-flight recipe process through the registry listener",
  async (change) => {
    const f = await environmentFixture();
    const pid = await f.start(f.one, firstScope);
    expect(() => process.kill(pid, 0)).not.toThrow();
    const recipeProcess = await captureProcessIdentity(pid);
    if (change === "workspace removal") f.removeWorkspace(firstScope);
    else f.archiveProject(firstScope.projectId);
    await vi.waitFor(
      async () => {
        expect((await f.store.read(firstScope))?.runtime).toMatchObject({
          state: "unknown",
          diagnostic: "ENVIRONMENT_UNKNOWN",
        });
      },
      { timeout: 14000 },
    );
    await waitForProcessExit(recipeProcess, { timeoutMs: 14000 });
    expect(f.run).toHaveBeenCalledTimes(1);
    expect(f.run.mock.calls[0][0].signal.aborted).toBe(true);
  },
);

test("an unrelated registry upsert preserves a successful in-flight recipe result", async () => {
  const f = await environmentFixture();
  await f.start(f.one, firstScope);
  f.notify({ ...otherScope, revoked: false });
  f.notify({ projectId: otherScope.projectId, revoked: false });
  expect(f.run.mock.calls[0][0].signal.aborted).toBe(false);
  await f.finish(firstScope);
  await vi.waitFor(
    async () =>
      expect((await f.store.read(firstScope))?.runtime).toMatchObject({
        state: "running",
        diagnostic: null,
      }),
    { timeout: 14000 },
  );
  expect(f.run).toHaveBeenCalledTimes(1);
});

test("removing one scope leaves another workspace and another Session's recipe running", async () => {
  const f = await environmentFixture();
  const removedPid = await f.start(f.one, firstScope);
  const siblingPid = await f.start(f.one, siblingScope);
  const otherPid = await f.start(f.two, otherScope);
  const removedProcess = await captureProcessIdentity(removedPid);
  f.removeWorkspace(firstScope);
  await vi.waitFor(
    async () => {
      expect((await f.store.read(firstScope))?.runtime.state).toBe("unknown");
    },
    { timeout: 14000 },
  );
  await waitForProcessExit(removedProcess, { timeoutMs: 14000 });
  expect(() => process.kill(siblingPid, 0)).not.toThrow();
  expect(() => process.kill(otherPid, 0)).not.toThrow();
  for (const [input] of f.run.mock.calls.filter(
    ([request]) => request.context.scope.workspaceId !== firstScope.workspaceId,
  ))
    expect(input.signal.aborted).toBe(false);
  await f.finish(siblingScope);
  await f.finish(otherScope);
  await vi.waitFor(
    async () => {
      expect((await f.store.read(siblingScope))?.runtime.state).toBe("running");
      expect((await f.store.read(otherScope))?.runtime.state).toBe("running");
    },
    { timeout: 14000 },
  );
  expect(f.run).toHaveBeenCalledTimes(3);
});

test("disposing a Session during delayed execution-directory resolution prevents runner dispatch", async () => {
  const f = await environmentFixture();
  const review = await f.review(f.one, firstScope);
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const waiting = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const resolveDirectory = f.repository.executionDirectory;
  vi.spyOn(f.repository, "executionDirectory").mockImplementation(async (scope) => {
    entered();
    await gate;
    return resolveDirectory(scope);
  });
  const pending = f.one.session.dispatch({
    type: "workspace.environments.request",
    requestId: "delayed-execute",
    scope: firstScope,
    command: { kind: "execute", reviewId: review.reviewId, operationId: "delayed-operation" },
  });
  try {
    await waiting;
    await f.one.session.dispose();
  } finally {
    release();
  }
  await pending;
  expect(f.run).not.toHaveBeenCalled();
  expect(await f.store.read(firstScope)).toBeNull();
  expect(
    f.one.emit.mock.calls.some(
      ([message]) =>
        message.type === "workspace.environments.response" &&
        message.payload.requestId === "delayed-execute",
    ),
  ).toBe(false);
  expect(f.listeners.size).toBe(1);
});

async function managementFixture(options: {
  artifacts?: boolean;
  relationships?: boolean;
  allowed: () => boolean;
}) {
  const home = await createTempDir("amble-management-route-", { cleanup: "manual" });
  homes.push(home);
  const emit = vi.fn<(message: SessionOutboundMessage) => void>();
  const workspaces = [
    { workspaceId: "w1", projectId: "p1", archivedAt: null },
    { workspaceId: "w2", projectId: "p1", archivedAt: null },
  ];
  const host = {
    ...(options.artifacts ? { artifacts: createArtifactsService({ hostHome: home }) } : {}),
    ...(options.relationships
      ? {
          relationships: createWorktreeRelationshipsService({
            hostHome: home,
            workspaces: {
              listProject: async (projectId: string) =>
                workspaces.filter((workspace) => workspace.projectId === projectId),
              get: async (workspaceId: string) =>
                workspaces.find((workspace) => workspace.workspaceId === workspaceId) ?? null,
            },
          }),
        }
      : {}),
  } as unknown as WorkspaceManagementHost;
  const session = createWorkspaceManagementSession({
    host,
    emit,
    authority: {
      sessionId: "management-route",
      callerId: "device",
      allowed: options.allowed,
      allowsProject: () => true,
      projectExists: async () => true,
      scopeExists: async () => true,
      subscribeScopes: () => () => undefined,
    },
  });
  disposers.push(() => session.dispose());
  return { emit, session };
}

test("artifacts: a developer publishes and lists through the session route", async () => {
  const f = await managementFixture({ artifacts: true, allowed: () => true });
  await f.session.dispatch({
    type: "artifacts.request",
    requestId: "publish-1",
    action: { op: "publish", kind: "markdown", title: "Plan", content: "# Plan" },
  });
  expect(f.emit.mock.calls[0]?.[0]).toMatchObject({
    type: "artifacts.response",
    payload: { requestId: "publish-1", result: { kind: "published", deduped: false } },
  });
  await f.session.dispatch({
    type: "artifacts.request",
    requestId: "list-1",
    action: { op: "list" },
  });
  const listed = f.emit.mock.calls[1]?.[0];
  expect(listed?.type === "artifacts.response" && listed.payload.result).toMatchObject({
    kind: "list",
    artifacts: [{ title: "Plan" }],
  });
});

test("artifacts: a non-developer caller is denied before the request is parsed", async () => {
  const f = await managementFixture({ artifacts: true, allowed: () => false });
  await f.session.dispatch({
    type: "artifacts.request",
    requestId: "denied-1",
    action: { op: "publish" } as never,
  });
  expect(f.emit.mock.calls[0]?.[0]).toMatchObject({
    type: "artifacts.response",
    payload: { result: { kind: "error", code: "ARTIFACTS_DENIED" } },
  });
});

test("relationships: a developer snapshots and adds an edge through the session route", async () => {
  const f = await managementFixture({ relationships: true, allowed: () => true });
  await f.session.dispatch({
    type: "worktree_relationships_request",
    requestId: "snapshot-1",
    action: { op: "snapshot", projectId: "p1" },
  });
  expect(f.emit.mock.calls[0]?.[0]).toMatchObject({
    type: "worktree_relationships_response",
    payload: { kind: "snapshot", requestId: "snapshot-1", snapshot: { projectId: "p1" } },
  });

  await f.session.dispatch({
    type: "worktree_relationships_request",
    requestId: "add-1",
    action: {
      op: "add",
      projectId: "p1",
      expectedRevision: "0",
      kind: "blocks",
      fromWorkspaceId: "w1",
      toWorkspaceId: "w2",
    },
  });
  const added = f.emit.mock.calls[1]?.[0];
  expect(added?.type === "worktree_relationships_response" && added.payload).toMatchObject({
    kind: "updated",
    requestId: "add-1",
    changed: true,
  });
});

test("relationships: a non-developer caller is denied before the request is parsed", async () => {
  const f = await managementFixture({ relationships: true, allowed: () => false });
  await f.session.dispatch({
    type: "worktree_relationships_request",
    requestId: "denied-1",
    action: { op: "add" } as never,
  });
  expect(f.emit.mock.calls[0]?.[0]).toMatchObject({
    type: "worktree_relationships_response",
    payload: { kind: "error", code: "WORKTREE_RELATIONSHIPS_DENIED" },
  });
});

test("a host without the service ignores artifacts and relationship requests", async () => {
  const f = await managementFixture({ allowed: () => true });
  expect(
    f.session.dispatch({
      type: "worktree_relationships_request",
      requestId: "ignored-1",
      action: { op: "snapshot", projectId: "p1" },
    }),
  ).toBeUndefined();
  expect(
    f.session.dispatch({
      type: "artifacts.request",
      requestId: "ignored-2",
      action: { op: "list" },
    }),
  ).toBeUndefined();
  expect(f.emit).not.toHaveBeenCalled();
});
