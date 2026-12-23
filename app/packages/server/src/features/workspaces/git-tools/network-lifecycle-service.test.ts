import path from "node:path";
import os from "node:os";
import { realpath, mkdir, readFile, writeFile } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";
import type { GitToolsOperation, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import {
  GitToolsService,
  createWorktreeLifecycle,
  createGitToolsSessionHandler,
  runGitRepositoryMutation,
  type GitToolsPorts,
} from "./index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { Session } from "../../../server/session.js";
import { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
} from "../../../server/workspace-registry.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});
function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
}
function effectCommand(args: string[]) {
  let offset = 0;
  while (args[offset] === "-c") offset += 2;
  return (
    args[offset] === "fetch" ||
    (args[offset] === "remote" && ["add", "set-url", "remove"].includes(args[offset + 1]!))
  );
}

async function fixture(registered = true) {
  const temporaryRoot = await realpath(os.tmpdir());
  const root = await realpath(
    await createTempDir("amble-network-lifecycle-", { cleanup: "manual" }),
  );
  const relative = path.relative(temporaryRoot, root);
  if (!relative || path.isAbsolute(relative) || relative.startsWith(".."))
    throw new Error("NETWORK_FIXTURE_OUTSIDE_PRIVATE_TEMP");
  const cwd = path.join(root, "repo"),
    bare = path.join(root, "bare");
  await mkdir(cwd);
  await mkdir(bare);
  const overlay: Record<string, string | undefined> = Object.fromEntries(
    Object.keys(process.env)
      .filter((key) => /^GIT_/i.test(key))
      .map((key) => [key, undefined]),
  );
  Object.assign(overlay, {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: path.join(root, "unused-global"),
  });
  const gitAt = (directory: string, args: string[]) =>
    runGitCommand(["-c", `core.hooksPath=${path.join(root, "unused-hooks")}`, ...args], {
      cwd: directory,
      envOverlay: overlay,
    });
  const git = async (...args: string[]) => (await gitAt(cwd, args)).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Fixture");
  await git("config", "user.email", "fixture@example.invalid");
  await git("config", "core.autocrlf", "false");
  await writeFile(path.join(cwd, "safe.txt"), "committed\n");
  await git("add", "--", "safe.txt");
  await git("commit", "-m", "fixture");
  await gitAt(bare, ["init", "--bare", "-b", "main"]);
  await git("remote", "add", "origin", bare);
  await git("push", "origin", "HEAD:refs/heads/main");
  await writeFile(path.join(cwd, "safe.txt"), "authored working draft\n");
  await writeFile(path.join(cwd, "untracked.txt"), "retained untracked\n");

  const project = createPersistedProjectRecord({
    projectId: "project",
    rootPath: cwd,
    kind: "git",
    displayName: "Fixture",
    createdAt: "2026-10-10T00:00:00Z",
    updatedAt: "2026-10-10T00:00:00Z",
  });
  const workspace = createPersistedWorkspaceRecord({
    workspaceId: "workspace",
    projectId: "project",
    cwd,
    kind: "local_checkout",
    displayName: "Fixture",
    createdAt: "2026-10-10T00:00:00Z",
    updatedAt: "2026-10-10T00:00:00Z",
  });
  const projects = new FileBackedProjectRegistry(
    path.join(root, "projects.json"),
    createTestLogger(),
  );
  const workspaces = new FileBackedWorkspaceRegistry(
    path.join(root, "workspaces.json"),
    createTestLogger(),
  );
  await projects.upsert(project);
  await workspaces.upsert(workspace);
  const newLifecycle = () => createWorktreeLifecycle({ projects, workspaces, active: () => true })!;
  const lifecycle = registered ? newLifecycle() : undefined;
  let owner = true,
    allowed = true,
    resolves = 0,
    nativeStarts = 0;
  let beforeEffect: (options: { beforeSpawn?: () => void }) => Promise<void> = async () => {};
  let afterEffect = async () => {};
  const ports: GitToolsPorts = {
    worktreeLifecycle: lifecycle,
    authorize: async (id) => allowed && id === "workspace",
    resolveWorkspace: async (id) => {
      resolves++;
      return id === "workspace" ? { cwd, repositoryRoot: cwd } : null;
    },
    canManageNetwork: async () => owner,
    invalidate: async () => {},
    runGit: async (args, options) => {
      const effect = effectCommand(args);
      if (effect) await beforeEffect(options);
      let admitted = false;
      const result = await runGitCommand(args, {
        ...options,
        beforeSpawn: () => {
          options.beforeSpawn?.();
          // The owned runner may recheck admission before its final worker launch.
          if (effect && !admitted) {
            admitted = true;
            nativeStarts++;
          }
        },
        envOverlay: { ...overlay, ...options.envOverlay },
      });
      if (effect) await afterEffect();
      return result;
    },
  };
  const service = new GitToolsService(ports);
  const snapshot = async () =>
    (await service.read("workspace", { kind: "snapshot" })) as GitToolsSnapshot;
  cleanups.push(async () => {
    await service.dispose();
    await removeTempDir(root);
  });
  return {
    cwd,
    root,
    ports,
    service,
    snapshot,
    newLifecycle,
    resolves: () => resolves,
    nativeStarts: () => nativeStarts,
    owner: (value: boolean) => {
      owner = value;
    },
    allowed: (value: boolean) => {
      allowed = value;
    },
    beforeEffect: (callback: typeof beforeEffect) => {
      beforeEffect = callback;
    },
    afterEffect: (callback: typeof afterEffect) => {
      afterEffect = callback;
    },
    cycle: async (kind: "project" | "workspace") => {
      if (kind === "project") {
        await projects.upsert({ ...project, archivedAt: "retired" });
        await projects.upsert(project);
      } else {
        await workspaces.upsert({ ...workspace, archivedAt: "retired" });
        await workspaces.upsert(workspace);
      }
    },
    execute: async (operation: GitToolsOperation, guard?: GitToolsSnapshot) => {
      const current = guard ?? (await snapshot());
      return service.execute("workspace", operation, current.head, current.stateToken);
    },
    index: () => readFile(path.join(cwd, ".git", "index")),
  };
}
const fetch: GitToolsOperation = { kind: "fetch", remote: "origin", prune: true };
const operations: GitToolsOperation[] = [
  fetch,
  { kind: "remoteAdd", name: "upstream", url: "https://example.invalid/repo.git" },
  { kind: "remoteSet", name: "origin", url: "https://example.invalid/other.git" },
  { kind: "remoteRemove", name: "origin", confirm: true },
];

test("registered project archive/restore before queued Fetch refuses the original source", async () => {
  const f = await fixture(),
    guard = await f.snapshot();
  const entered = deferred(),
    release = deferred();
  const lease = runGitRepositoryMutation(await realpath(path.join(f.cwd, ".git")), async () => {
    entered.resolve();
    await release.promise;
  });
  await entered.promise;
  const resolves = f.resolves();
  const execution = f.execute(fetch, guard).then(
    (result) => ({ result, error: undefined }),
    (error: unknown) => ({ result: undefined, error }),
  );
  try {
    await vi.waitFor(() => expect(f.resolves()).toBeGreaterThan(resolves), { timeout: 30000 });
    await f.cycle("project");
  } finally {
    release.resolve();
    await lease;
  }
  const completed = await execution;
  expect(completed.error).toMatchObject({ code: "GIT_TOOLS_WORKSPACE_CHANGED" });
  expect(f.nativeStarts()).toBe(0);
  expect((await f.execute(fetch)).outcome).toBe("completed");
}, 180000);

test.each(operations)(
  "queued $kind rejects restored workspace while retaining a fresh operation",
  async (operation) => {
    const f = await fixture(),
      guard = await f.snapshot();
    const entered = deferred(),
      release = deferred();
    const lease = runGitRepositoryMutation(await realpath(path.join(f.cwd, ".git")), async () => {
      entered.resolve();
      await release.promise;
    });
    await entered.promise;
    const resolves = f.resolves();
    const execution = f.execute(operation, guard).then(
      (result) => ({ result, error: undefined }),
      (error: unknown) => ({ result: undefined, error }),
    );
    try {
      await vi.waitFor(() => expect(f.resolves()).toBeGreaterThan(resolves), { timeout: 30000 });
      await f.cycle("workspace");
    } finally {
      release.resolve();
      await lease;
    }
    expect((await execution).error).toMatchObject({ code: "GIT_TOOLS_WORKSPACE_CHANGED" });
    expect(f.nativeStarts()).toBe(0);
    expect((await f.execute(operation)).outcome).toBe("completed");
  },
  180000,
);

test("Fetch native launch rejects retirement after dispatch and retains authored bytes", async () => {
  const f = await fixture(),
    index = await f.index();
  f.beforeEffect(async (options) => {
    expect(options.beforeSpawn).toBeTypeOf("function");
    await f.cycle("project");
  });
  await expect(f.execute(fetch)).rejects.toMatchObject({ code: "GIT_TOOLS_WORKSPACE_CHANGED" });
  expect(f.nativeStarts()).toBe(0);
  expect(await f.index()).toEqual(index);
  expect(await readFile(path.join(f.cwd, "safe.txt"), "utf8")).toBe("authored working draft\n");
  expect(await readFile(path.join(f.cwd, "untracked.txt"), "utf8")).toBe("retained untracked\n");
}, 180000);

test("effected Fetch source retirement is UNKNOWN and never retried", async () => {
  const f = await fixture();
  f.afterEffect(() => f.cycle("workspace"));
  await expect(f.execute(fetch)).rejects.toMatchObject({
    code: "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED",
  });
  expect(f.nativeStarts()).toBe(1);
  expect((await readFile(path.join(f.cwd, ".git", "FETCH_HEAD"), "utf8")).length).toBeGreaterThan(
    0,
  );
}, 180000);

test("Owner withdrawal during deferred Fetch refuses before launch without an UNKNOWN effect", async () => {
  const f = await fixture();
  f.beforeEffect(async () => {
    f.owner(false);
    f.service.revokeNetwork();
  });
  await expect(f.execute(fetch)).rejects.toMatchObject({ code: "GIT_TOOLS_OWNER_REQUIRED" });
  expect(f.nativeStarts()).toBe(0);
}, 180000);

test("Developer/project denials and standalone Owner compatibility keep their existing owners", async () => {
  const f = await fixture(false);
  f.owner(false);
  await expect(f.execute(fetch)).rejects.toMatchObject({ code: "GIT_TOOLS_OWNER_REQUIRED" });
  f.owner(true);
  f.allowed(false);
  await expect(f.execute(fetch)).rejects.toMatchObject({ code: "GIT_TOOLS_DENIED" });
  f.allowed(true);
  expect((await f.execute(fetch)).outcome).toBe("completed");
  expect(f.nativeStarts()).toBe(1);
}, 180000);

test.each(["modern", "legacy"] as const)(
  "retained %s Owner Fetch result rejects its original epoch at actual Session projection",
  async (transport) => {
    const f = await fixture(),
      sent: SessionOutboundMessage[] = [],
      captured: SessionOutboundMessage[] = [],
      source = {};
    const session = Object.create(Session.prototype) as {
      messageForClient(message: SessionOutboundMessage, source?: object): SessionOutboundMessage;
      legacySend(socket: object, message: SessionOutboundMessage): void;
    };
    const handler = createGitToolsSessionHandler({
      ...f.ports,
      worktreeLifecycle: f.newLifecycle(),
      emit: (message) => captured.push(message),
    });
    const delivery = new SessionDelivery(
      (_socket, message) => sent.push(message),
      undefined,
      (socket, message) => session.messageForClient(message, socket),
    );
    delivery.attach(source, transport === "modern");
    Object.assign(session, {
      gitToolsSession: handler,
      authorization: { allowsOutbound: () => true },
      isCleanedUp: false,
      developerPolicy: undefined,
      // COMPAT(botsWireNames): the outbound projection reads the per-source capability registry
      // before it confirms the retained result, exactly as a real Session does.
      delivery,
      clientCapabilities: new Set(),
      clientSources: new Map([[source, { capabilities: new Set() }]]),
      onMessageToSource: (_socket: object, message: SessionOutboundMessage) => sent.push(message),
      // The production wrapper projects every legacy message through messageForClient at send.
      legacySend(socket: object, message: SessionOutboundMessage) {
        sent.push(
          (
            session as unknown as {
              messageForClient(m: SessionOutboundMessage, s?: object): SessionOutboundMessage;
            }
          ).messageForClient(message, socket),
        );
      },
    });
    cleanups.push(async () => {
      await delivery.close();
      await handler.dispose();
    });
    const readGuard = async () => {
      captured.length = 0;
      await handler({
        type: "git.tools.read.request",
        requestId: "fetch-guard",
        workspaceId: "workspace",
        query: { kind: "snapshot" },
      });
      const response = captured[0]!;
      expect(response.type).toBe("git.tools.read.response");
      if (response.type !== "git.tools.read.response") throw new Error("MISSING_FETCH_GUARD");
      captured.length = 0;
      return response.payload.result as GitToolsSnapshot;
    };
    const guard = await readGuard();
    const request: SessionInboundMessage = {
      type: "git.tools.execute.request",
      requestId: "original-fetch",
      workspaceId: "workspace",
      operation: fetch,
      expectedHead: guard.head,
      expectedState: guard.stateToken,
    };
    await handler(request);
    expect(captured).toHaveLength(1);
    expect(captured[0]!.type).toBe("git.tools.execute.response");
    await f.cycle("project");
    if (transport === "modern")
      await delivery.request(source, request, async () => {
        expect(delivery.reply(captured[0]!)).toBe(true);
      });
    else session.legacySend(source, captured[0]!);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "rpc_error",
      payload: { requestId: "original-fetch", code: "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" },
    });
    const fresh = await readGuard(),
      freshRequest = {
        ...request,
        requestId: "fresh-fetch",
        expectedHead: fresh.head,
        expectedState: fresh.stateToken,
      };
    captured.length = 0;
    sent.length = 0;
    await handler(freshRequest);
    if (transport === "modern")
      await delivery.request(source, freshRequest, async () => {
        expect(delivery.reply(captured[0]!)).toBe(true);
      });
    else session.legacySend(source, captured[0]!);
    expect(sent[0]).toMatchObject({
      type: "git.tools.execute.response",
      payload: { requestId: "fresh-fetch", outcome: "completed" },
    });
    expect(handler.confirmDelivery(structuredClone(captured[0]!))).toMatchObject({
      type: "rpc_error",
      payload: { code: "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" },
    });
  },
  180000,
);
