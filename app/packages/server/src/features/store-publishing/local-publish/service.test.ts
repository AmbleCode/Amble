import { afterEach, describe, expect, test } from "vitest";
import { mkdir, writeFile, readFile, readdir, rm, symlink, utimes } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import type {
  LocalPublishConfiguration,
  LocalPublishSnapshot,
} from "@getpaseo/protocol/local-publish";
import {
  createLocalPublishManager,
  LocalPublishError,
  LOCAL_PUBLISH_CODES,
  localPublishTarget,
} from "./index.js";
import type { LocalPublishManager, LocalPublishStorage, StoredState } from "./types.js";
import type {
  PersistedWorkspaceRecord,
  PersistedProjectRecord,
  WorkspaceMutation,
  ProjectMutation,
} from "../../../server/workspace-registry.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const managers: LocalPublishManager[] = [];
const directories: string[] = [];
afterEach(async () => {
  await Promise.all(managers.splice(0).map((manager) => manager.dispose()));
  await Promise.all(directories.splice(0).map((directory) => removeTempDir(directory)));
});
async function fixture(
  extra: {
    storage?: LocalPublishStorage;
    now?: () => number;
    schedule?: (callback: () => void, delay: number) => () => void;
    limits?: Parameters<typeof createLocalPublishManager>[0]["limits"];
  } = {},
) {
  const directory = await createTempDir("amble-local-publish-", { cleanup: "manual" });
  directories.push(directory);
  const cwd = path.join(directory, "project");
  await mkdir(cwd);
  const home = path.join(directory, "home");
  const timestamp = new Date().toISOString();
  let workspace: PersistedWorkspaceRecord | null = {
    workspaceId: "workspace",
    projectId: "project",
    cwd,
    kind: "directory",
    displayName: "Test project",
    title: null,
    branch: null,
    worktreeRoot: null,
    baseBranch: null,
    isPaseoOwnedWorktree: false,
    mainRepoRoot: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
    autoArchivedChangeRequestUrl: null,
    pinnedAt: null,
  };
  let project: PersistedProjectRecord | null = {
    projectId: "project",
    rootPath: cwd,
    kind: "non_git",
    displayName: "Test project",
    projectKey: null,
    customName: null,
    customIconRevision: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  };
  let workspaceListener: ((event: WorkspaceMutation) => void | Promise<void>) | undefined;
  let projectListener: ((event: ProjectMutation) => void | Promise<void>) | undefined;
  let blocked = false;
  const options = {
    paseoHome: home,
    workspaces: {
      get: async () => workspace,
      list: async () => (workspace ? [workspace] : []),
      subscribeToMutations: (listener: typeof workspaceListener) => {
        workspaceListener = listener;
        return () => {
          workspaceListener = undefined;
        };
      },
    },
    projects: {
      get: async () => project,
      subscribeToMutations: (listener: typeof projectListener) => {
        projectListener = listener;
        return () => {
          projectListener = undefined;
        };
      },
    },
    assertAutomationAllowed: async () => {
      if (blocked) throw new Error("blocked private details");
    },
    logger: { info() {}, warn() {}, error() {} } as Parameters<
      typeof createLocalPublishManager
    >[0]["logger"],
    ...extra,
    limits: {
      readinessTimeoutMs: 1200,
      probeTimeoutMs: 100,
      stopGraceMs: 100,
      stopForceMs: 1000,
      ...extra.limits,
    },
  };
  const create = () => {
    const manager = createLocalPublishManager(options);
    managers.push(manager);
    return manager;
  };
  const manager = create();
  await manager.initialize();
  await writeFile(
    path.join(cwd, "build.cjs"),
    "const fs=require('fs'); fs.mkdirSync('dist',{recursive:true}); fs.writeFileSync('dist/index.html',fs.readFileSync('content.txt')); fs.writeFileSync('dist/app.12345678.js','window.built=true');",
  );
  await writeFile(path.join(cwd, "content.txt"), "first release");
  const config: LocalPublishConfiguration = {
    appId: "app",
    name: "My app",
    mode: "static",
    outputDirectory: "dist",
    buildCommand: { command: process.execPath, args: ["build.cjs"] },
    cadence: { kind: "manual" },
    spaFallback: true,
  };
  const inspect = async () =>
    (await manager.manage({ operation: "inspect", workspaceId: "workspace" })).snapshot;
  const configure = async (settings = config) =>
    manager.manage({
      operation: "configure",
      workspaceId: "workspace",
      expectedRevision: (await inspect()).revision,
      config: settings,
    });
  return {
    directory,
    home,
    cwd,
    manager,
    create,
    config,
    inspect,
    configure,
    target: localPublishTarget("workspace", "app"),
    setBlocked(value: boolean) {
      blocked = value;
    },
    async removeWorkspace() {
      // The registry reports the removed record, not null, and it is not archived.
      const removed = workspace;
      workspace = null;
      await workspaceListener?.({ kind: "remove", workspaceId: "workspace", workspace: removed });
    },
    async retarget(newCwd: string) {
      workspace = { ...workspace!, cwd: newCwd };
      await workspaceListener?.({ kind: "upsert", workspaceId: "workspace", workspace });
    },
    async removeProject() {
      project = null;
      await projectListener?.({ kind: "remove", projectId: "project", project: null });
    },
  };
}
async function settled(manager: LocalPublishManager, appId = "app"): Promise<LocalPublishSnapshot> {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const snapshot = (await manager.manage({ operation: "inspect", workspaceId: "workspace" }))
      .snapshot;
    const app = snapshot.apps.find((item) => item.config.appId === appId);
    if (app?.lastBuild && app.lastBuild.status !== "building") return snapshot;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("Build did not settle");
}
async function build(manager: LocalPublishManager, appId = "app") {
  const result = await manager.manage({ operation: "build", workspaceId: "workspace", appId });
  await settled(manager, appId);
  return result;
}
const url = (port: number, pathname = "/") => `http://127.0.0.1:${port}${pathname}`;
function pausedStorage() {
  let value: StoredState | null = null;
  let select: ((state: StoredState) => boolean) | null = null;
  let resume: (() => void) | null = null;
  let entered: (() => void) | null = null;
  const storage: LocalPublishStorage = {
    async read() {
      return value;
    },
    async write(input) {
      const state = structuredClone(input) as StoredState;
      if (select?.(state)) {
        select = null;
        await new Promise<void>((resolve) => {
          resume = resolve;
          entered?.();
        });
      }
      value = state;
    },
  };
  return {
    storage,
    read: () => value!,
    pause(predicate: (state: StoredState) => boolean) {
      select = predicate;
      return new Promise<void>((resolve) => {
        entered = resolve;
      });
    },
    resume() {
      resume?.();
      resume = null;
    },
  };
}

describe("local build publishing with real disk/process/HTTP", () => {
  test("saved viewer builds stay exact across promotion, history pruning, restart and Stop", async () => {
    let pinned: string | undefined;
    const f = await fixture({
      limits: { historyPerApp: 1 },
      isReleasePinned: (_workspaceId, _appId, releaseId) => releaseId === pinned,
    });
    await f.configure();
    await build(f.manager);
    pinned = f.manager.resolvePreviewRuntime(f.target)!.releaseId;
    const target = localPublishTarget("workspace", "app", pinned);
    const choices = await f.manager.listPreviewTargets(true);
    expect(choices).toContainEqual(
      expect.objectContaining({
        ...target,
        buildVersion: expect.objectContaining({ releaseId: pinned }),
      }),
    );
    expect(await f.manager.interactivePreviewAvailable(target)).toBe(true);
    await f.manager.ensureServing(target);
    const first = f.manager.resolvePreviewRuntime(target)!;
    await writeFile(path.join(f.cwd, "content.txt"), "second release");
    await build(f.manager);
    expect(await (await fetch(url(first.port))).text()).toBe("first release");
    expect(await (await fetch(url(f.manager.resolvePreviewRuntime(f.target)!.port))).text()).toBe(
      "second release",
    );
    expect(f.manager.resolvePreviewRuntime(target)?.releaseId).toBe(pinned);
    await writeFile(path.join(f.cwd, "build.cjs"), "process.exit(1)");
    await build(f.manager);
    expect((await f.inspect()).apps[0]?.lastBuild?.status).toBe("failed");
    expect(await (await fetch(url(first.port))).text()).toBe("first release");
    expect(await (await fetch(url(f.manager.resolvePreviewRuntime(f.target)!.port))).text()).toBe(
      "second release",
    );
    // Configuration cleanup sees the durable pin after it overflows ordinary history.
    await f.configure();
    await f.manager.dispose();
    const restarted = f.create();
    await restarted.initialize();
    await restarted.ensureServing(target);
    expect(await (await fetch(url(restarted.resolvePreviewRuntime(target)!.port))).text()).toBe(
      "first release",
    );
    expect(restarted.resolvePreviewRuntime(f.target)?.releaseId).not.toBe(pinned);
    await expect(
      restarted.ensureServing(localPublishTarget("workspace", "missing", pinned)),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.INVALID_CONFIG });
    await expect(
      restarted.ensureServing(localPublishTarget("workspace", "app", "missing")),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.RELEASE_MISSING });
    await restarted.manage({ workspaceId: "workspace", appId: "app", operation: "stop" });
    expect(restarted.resolvePreviewRuntime(target)).toBeNull();
    expect(await restarted.interactivePreviewAvailable(target)).toBe(false);
    await expect(restarted.ensureServing(target)).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.STOPPED,
    });
  });

  test("fixed build admission rechecks authority and scope, excludes files and bounds listeners", async () => {
    const f = await fixture({ limits: { fixedRuntimes: 1 } });
    await f.configure();
    await build(f.manager);
    const first = localPublishTarget(
      "workspace",
      "app",
      f.manager.resolvePreviewRuntime(f.target)!.releaseId,
    );
    let checks = 0;
    await expect(
      f.manager.ensureServing(first, async () => {
        if (++checks >= 3) throw new Error("PREVIEW_ACCESS_DENIED");
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(f.manager.resolvePreviewRuntime(first)).toBeNull();
    await f.manager.ensureServing(first);
    await build(f.manager);
    const second = localPublishTarget(
      "workspace",
      "app",
      f.manager.resolvePreviewRuntime(f.target)!.releaseId,
    );
    await expect(f.manager.ensureServing(second)).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.CAPACITY,
    });
    await f.removeProject();
    expect(f.manager.resolvePreviewRuntime(first)).toBeNull();
    await expect(f.manager.ensureServing(first)).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.SCOPE_DENIED,
    });
    const files = await fixture();
    await mkdir(path.join(files.cwd, "packages"));
    await writeFile(path.join(files.cwd, "packages", "app.zip"), "package bytes");
    await files.configure({
      appId: "app",
      name: "Package",
      mode: "files",
      outputDirectory: "packages",
      cadence: { kind: "manual" },
    });
    await build(files.manager);
    const packageTarget = localPublishTarget(
      "workspace",
      "app",
      files.manager.resolvePreviewRuntime(files.target)!.releaseId,
    );
    expect(await files.manager.interactivePreviewAvailable(packageTarget)).toBe(false);
    expect(
      (await files.manager.listPreviewTargets(true)).some(
        (target) => target.scriptName === packageTarget.scriptName,
      ),
    ).toBe(false);
    await expect(files.manager.ensureServing(packageTarget)).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.INVALID_CONFIG,
    });
  });

  test("builds immutable static output, caches assets, supports safe SPA navigation and preserves last good after failure", async () => {
    const f = await fixture();
    await f.configure();
    expect(await f.manager.interactivePreviewAvailable(f.target)).toBe(false);
    await build(f.manager);
    expect(await f.manager.interactivePreviewAvailable(f.target)).toBe(true);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    expect((await f.inspect()).apps[0]!.config).toMatchObject({ spaFallback: true });
    expect(runtime.releaseId).toBe((await f.inspect()).apps[0]!.currentReleaseId);
    const response = await fetch(url(runtime.port));
    expect(await response.text()).toBe("first release");
    expect((await fetch(url(runtime.port), { method: "HEAD" })).headers.get("content-length")).toBe(
      "13",
    );
    expect(
      (
        await fetch(url(runtime.port), {
          headers: { "If-None-Match": response.headers.get("etag")! },
        })
      ).status,
    ).toBe(304);
    expect(
      (await fetch(url(runtime.port, "/app.12345678.js"))).headers.get("cache-control"),
    ).toContain("immutable");
    expect(
      await (
        await fetch(url(runtime.port, "/settings"), { headers: { Accept: "text/html" } })
      ).text(),
    ).toBe("first release");
    expect(
      (await fetch(url(runtime.port, "/missing.js"), { headers: { Accept: "text/html" } })).status,
    ).toBe(404);
    expect((await fetch(url(runtime.port, "/%2e%2e%2fsecret"))).status).toBe(404);
    await writeFile(path.join(f.cwd, "dist", "index.html"), "developer output changed");
    expect(await (await fetch(url(runtime.port))).text()).toBe("first release");
    await writeFile(
      path.join(f.cwd, "build.cjs"),
      "console.error('never return this secret');process.exit(1)",
    );
    await build(f.manager);
    expect((await f.inspect()).apps[0]!.lastBuild!.code).toBe(LOCAL_PUBLISH_CODES.BUILD_FAILED);
    expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(runtime);
    expect(await (await fetch(url(runtime.port))).text()).toBe("first release");
    await f.manager.manage({ operation: "stop", workspaceId: "workspace", appId: "app" });
    expect(f.manager.resolvePreviewRuntime(f.target)).toBeNull();
    await expect(f.manager.ensureServing(f.target)).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.STOPPED,
    });
    await expect(fetch(url(runtime.port))).rejects.toThrow();
  });

  test("promotes checked releases, rolls back using original recipe, preserves warm runtime during configuration edits and restores on restart", async () => {
    const f = await fixture();
    await f.configure();
    await build(f.manager);
    const first = f.manager.resolvePreviewRuntime(f.target)!;
    await f.configure({ ...f.config, name: "Renamed" });
    expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(first);
    await writeFile(path.join(f.cwd, "content.txt"), "second release");
    await build(f.manager);
    const second = f.manager.resolvePreviewRuntime(f.target)!;
    expect(second.runtimeId).not.toBe(first.runtimeId);
    await f.manager.manage({
      operation: "rollback",
      workspaceId: "workspace",
      appId: "app",
      releaseId: first.releaseId,
    });
    expect(await (await fetch(url(f.manager.resolvePreviewRuntime(f.target)!.port))).text()).toBe(
      "first release",
    );
    await f.manager.dispose();
    const restarted = f.create();
    await restarted.initialize();
    const restored = restarted.resolvePreviewRuntime(f.target)!;
    expect(restored.releaseId).toBe(first.releaseId);
    expect(restored.runtimeId).not.toBe(first.runtimeId);
    expect(await (await fetch(url(restored.port))).text()).toBe("first release");
  });

  test("CAS, tombstones and lifetime capacity survive restart; revoked authority cannot configure", async () => {
    const f = await fixture({ limits: { lifetimeIdsPerWorkspace: 1 } });
    await f.configure();
    await expect(
      f.manager.manage({
        operation: "configure",
        workspaceId: "workspace",
        expectedRevision: 0,
        config: f.config,
      }),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.STALE_CONFIG });
    await expect(
      f.manager.manage(
        { operation: "configure", workspaceId: "workspace", expectedRevision: 1, config: f.config },
        {
          assertAuthorized() {
            throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
          },
        },
      ),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.SCOPE_DENIED });
    await f.manager.manage({
      operation: "remove",
      workspaceId: "workspace",
      appId: "app",
      expectedRevision: (await f.inspect()).revision,
    });
    await expect(f.configure()).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.INVALID_CONFIG });
    await expect(f.configure({ ...f.config, appId: "another" })).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.CAPACITY,
    });
    await f.manager.dispose();
    const restarted = f.create();
    await restarted.initialize();
    await expect(
      restarted.manage({
        operation: "configure",
        workspaceId: "workspace",
        expectedRevision: 2,
        config: f.config,
      }),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.INVALID_CONFIG });
  });

  test("untrusted/removed/retargeted workspace and project are denied and active listeners retire", async () => {
    const f = await fixture();
    await f.configure();
    f.setBlocked(true);
    await expect(build(f.manager)).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.AUTOMATION_DENIED,
    });
    f.setBlocked(false);
    await build(f.manager);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    const changed = path.join(f.directory, "another-project");
    await mkdir(changed);
    await f.retarget(changed);
    expect(f.manager.resolvePreviewRuntime(f.target)).toBeNull();
    await expect(f.manager.ensureServing(f.target)).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.SCOPE_DENIED,
    });
    await expect(fetch(url(runtime.port))).rejects.toThrow();
    await f.removeProject();
    expect(await f.manager.isConfiguredTarget(f.target)).toBe(false);
  });

  test("a removed workspace retires its published app even though the event carries the removed record", async () => {
    const f = await fixture();
    await f.configure();
    await build(f.manager);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    await f.removeWorkspace();
    expect(f.manager.resolvePreviewRuntime(f.target)).toBeNull();
    await expect(f.manager.ensureServing(f.target)).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.SCOPE_DENIED,
    });
    await expect(fetch(url(runtime.port))).rejects.toThrow();
  });

  test("safe package manifest/chunks only: information HTML never streams binaries and modified output is denied", async () => {
    const f = await fixture();
    await mkdir(path.join(f.cwd, "packages"));
    const bytes = Buffer.alloc(70_000, 7);
    await writeFile(path.join(f.cwd, "packages", "app.zip"), bytes);
    await writeFile(path.join(f.cwd, "packages", "source.js"), "source must never be downloadable");
    await f.configure({
      appId: "app",
      name: "Packages",
      mode: "files",
      outputDirectory: "packages",
      cadence: { kind: "manual" },
    });
    await build(f.manager);
    expect(await f.manager.interactivePreviewAvailable(f.target)).toBe(false);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    const files = await f.manager.listDownloadFiles(f.target);
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe("app.zip");
    expect(files[0]!.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(await (await fetch(url(runtime.port))).text()).toContain("app.zip");
    expect((await fetch(url(runtime.port, "/app.zip"))).status).toBe(404);
    const chunk = await f.manager.readDownloadChunk(
      f.target,
      runtime.releaseId,
      files[0]!.fileId,
      32760,
      32768,
    );
    expect(Buffer.from(chunk.dataBase64, "base64")).toEqual(bytes.subarray(32760, 65528));
    expect(
      (await f.manager.readDownloadChunk(f.target, runtime.releaseId, files[0]!.fileId, 70_000, 1))
        .dataBase64,
    ).toBe("");
    await expect(
      f.manager.readDownloadChunk(f.target, runtime.releaseId, "a".repeat(64), 0, 1),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.OUTPUT_DENIED });
    await expect(
      f.manager.readDownloadChunk(f.target, runtime.releaseId, files[0]!.fileId, 0, 32769),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.OUTPUT_DENIED });
    const artifact = path.join(
      f.home,
      "local-publish-v1",
      "releases",
      createHash("sha256").update("workspace").digest("hex"),
      runtime.releaseId,
      "app.zip",
    );
    await writeFile(artifact, Buffer.alloc(70_000, 9));
    await expect(
      f.manager.readDownloadChunk(f.target, runtime.releaseId, files[0]!.fileId, 0, 10),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.OUTPUT_CHANGED });
  });

  test("cloud reader exports checked server bytes without runtime data or local paths", async () => {
    const f = await fixture();
    await mkdir(path.join(f.cwd, "bundle"));
    const script =
      "const fs=require('fs');fs.writeFileSync('runtime-data.txt','private data');require('http').createServer((req,res)=>res.end('ready')).listen(Number(process.env.PORT),process.env.HOST);";
    await writeFile(path.join(f.cwd, "bundle", "server.cjs"), script);
    await f.configure({
      appId: "app",
      name: "Server",
      mode: "server",
      outputDirectory: "bundle",
      startCommand: { command: process.execPath, args: ["server.cjs"] },
      cadence: { kind: "manual" },
    });
    await build(f.manager);
    const releaseId = f.manager.resolvePreviewRuntime(f.target)!.releaseId;
    const controller = new AbortController();
    let savedReader: (() => Promise<Uint8Array>) | undefined;
    const metadata = await f.manager.withBuildRelease(
      f.target,
      releaseId,
      () => {},
      async (source) => {
        expect(source.release.mode).toBe("server");
        expect(source.release.files).toMatchObject([{ name: "server.cjs" }]);
        expect(JSON.stringify(source.release)).not.toContain(f.cwd);
        savedReader = () => source.readFile("server.cjs", controller.signal);
        expect(Buffer.from(await savedReader()).toString()).toBe(script);
        await expect(source.readFile("runtime-data.txt", controller.signal)).rejects.toMatchObject({
          code: LOCAL_PUBLISH_CODES.OUTPUT_DENIED,
        });
        return source.release;
      },
    );
    expect(metadata.releaseId).toBe(releaseId);
    await expect(savedReader!()).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.OUTPUT_DENIED });
  });

  test("cloud reader denies grant withdrawal and altered checked output", async () => {
    const f = await fixture();
    await f.configure();
    await build(f.manager);
    const releaseId = f.manager.resolvePreviewRuntime(f.target)!.releaseId;
    let allowed = true;
    const assertAuthorized = () => {
      if (!allowed) throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
    };
    await expect(
      f.manager.withBuildRelease(f.target, releaseId, assertAuthorized, async (source) => {
        allowed = false;
        return source.readFile("index.html", new AbortController().signal);
      }),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.SCOPE_DENIED });
    allowed = true;
    const directory = path.join(
      f.home,
      "local-publish-v1",
      "releases",
      createHash("sha256").update("workspace").digest("hex"),
      releaseId,
    );
    await writeFile(path.join(directory, "index.html"), "tampered");
    await expect(
      f.manager.withBuildRelease(f.target, releaseId, assertAuthorized, async (source) =>
        source.readFile("index.html", new AbortController().signal),
      ),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.OUTPUT_CHANGED });
  });

  test("cloud reader pins a checked release while newer builds are retained and cleaned", async () => {
    const f = await fixture({ limits: { historyPerApp: 1 } });
    await f.configure();
    await build(f.manager);
    const releaseId = f.manager.resolvePreviewRuntime(f.target)!.releaseId;
    await f.manager.withBuildRelease(
      f.target,
      releaseId,
      () => {},
      async (source) => {
        await writeFile(path.join(f.cwd, "content.txt"), "second release");
        await build(f.manager);
        await writeFile(path.join(f.cwd, "content.txt"), "third release");
        await build(f.manager);
        expect(
          Buffer.from(await source.readFile("index.html", new AbortController().signal)).toString(),
        ).toBe("first release");
      },
    );
  });

  test("production server runs snapshot cwd, health-gates replacement and retains runtime-written data", async () => {
    const f = await fixture();
    await mkdir(path.join(f.cwd, "bundle"));
    const script =
      "const http=require('http'),fs=require('fs');fs.writeFileSync('runtime-data.txt','keep me');http.createServer((req,res)=>{res.end(process.cwd())}).listen(Number(process.env.PORT),process.env.HOST);";
    await writeFile(path.join(f.cwd, "bundle", "server.cjs"), script);
    await f.configure({
      appId: "app",
      name: "Server",
      mode: "server",
      outputDirectory: "bundle",
      startCommand: { command: process.execPath, args: ["server.cjs"] },
      cadence: { kind: "manual" },
    });
    await build(f.manager);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    const servedCwd = await (await fetch(url(runtime.port))).text();
    expect(servedCwd).toContain(runtime.releaseId);
    expect(servedCwd).not.toBe(f.cwd);
    await writeFile(
      path.join(f.cwd, "bundle", "server.cjs"),
      "require('http').createServer((req,res)=>{res.statusCode=503;res.end()}).listen(Number(process.env.PORT),process.env.HOST)",
    );
    await build(f.manager);
    expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(runtime);
    expect((await f.inspect()).apps[0]!.lastBuild!.code).toBe(LOCAL_PUBLISH_CODES.HEALTH_FAILED);
    await f.manager.manage({
      operation: "remove",
      workspaceId: "workspace",
      appId: "app",
      expectedRevision: (await f.inspect()).revision,
    });
    expect(await readFile(path.join(servedCwd, "runtime-data.txt"), "utf8")).toBe("keep me");
  });

  test("duplicate build receipts, busy admission, timeout and disposal leave no active listener", async () => {
    const f = await fixture({ limits: { commandTimeoutMs: 250 } });
    await writeFile(path.join(f.cwd, "hang.cjs"), "setInterval(()=>{},1000)");
    await f.configure({
      ...f.config,
      buildCommand: { command: process.execPath, args: ["hang.cjs"] },
    });
    await f.configure({ ...f.config, appId: "other" });
    const first = await f.manager.manage({
      operation: "build",
      workspaceId: "workspace",
      appId: "app",
    });
    const second = await f.manager.manage({
      operation: "build",
      workspaceId: "workspace",
      appId: "app",
    });
    expect(second.acceptedRunId).toBe(first.acceptedRunId);
    await expect(
      f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "other" }),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.BUSY });
    await settled(f.manager);
    expect(
      (await f.inspect()).apps.find((app) => app.config.appId === "app")!.lastBuild!.code,
    ).toBe(LOCAL_PUBLISH_CODES.BUILD_TIMEOUT);
    await f.manager.dispose();
    expect(f.manager.resolvePreviewRuntime(f.target)).toBeNull();
  });

  test("save failure cannot replace working release or publish failed configuration", async () => {
    let value: unknown = null;
    let failing = false;
    const storage = {
      async read() {
        return value;
      },
      async write(state: unknown) {
        if (failing) throw new Error("private storage path");
        value = structuredClone(state);
      },
    };
    const f = await fixture({ storage });
    await f.configure();
    await build(f.manager);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    // Fail promotion after the build has been durably admitted.
    await writeFile(
      path.join(f.cwd, "build.cjs"),
      "setTimeout(()=>{const fs=require('fs');fs.writeFileSync('dist/index.html','candidate')},100)",
    );
    await f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "app" });
    failing = true;
    await settled(f.manager);
    expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(runtime);
    expect(await (await fetch(url(runtime.port))).text()).toBe("first release");
    expect((await f.inspect()).apps[0]!.lastBuild!.code).toBe(LOCAL_PUBLISH_CODES.SAVE_FAILED);
    await expect(f.configure({ ...f.config, name: "Never saved" })).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.SAVE_FAILED,
    });
    expect((await f.inspect()).apps[0]!.config.name).toBe("My app");
  });

  test("scope invalidation during delayed promotion retains durable output and restores the last good selection", async () => {
    const controlled = pausedStorage();
    const f = await fixture({ storage: controlled.storage });
    await f.configure();
    await build(f.manager);
    const first = f.manager.resolvePreviewRuntime(f.target)!;
    await writeFile(path.join(f.cwd, "content.txt"), "second release");
    const entered = controlled.pause(
      (state) => state.workspaces.workspace!.apps.app!.releases.length === 2,
    );
    await f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "app" });
    await entered;
    const other = path.join(f.directory, "other");
    await mkdir(other);
    await f.retarget(other);
    controlled.resume();
    await f.manager.dispose();
    const stored = controlled.read().workspaces.workspace!.apps.app!;
    expect(stored.currentReleaseId).toBe(first.releaseId);
    expect(stored.releases).toHaveLength(2);
    for (const release of stored.releases) {
      const artifact = path.join(
        f.home,
        "local-publish-v1",
        "releases",
        createHash("sha256").update("workspace").digest("hex"),
        release.releaseId,
        "index.html",
      );
      expect(await readFile(artifact, "utf8")).toBe(
        release.releaseId === first.releaseId ? "first release" : "second release",
      );
    }
    await f.retarget(f.cwd);
    const restarted = f.create();
    await restarted.initialize();
    expect(restarted.resolvePreviewRuntime(f.target)!.releaseId).toBe(first.releaseId);
  });

  test("shared Start waiters recheck authority and selected release; Stop during a delayed start stays stopped", async () => {
    const controlled = pausedStorage();
    const f = await fixture({ storage: controlled.storage });
    await f.configure();
    await build(f.manager);
    const first = f.manager.resolvePreviewRuntime(f.target)!;
    await writeFile(path.join(f.cwd, "content.txt"), "second release");
    await build(f.manager);
    const second = f.manager.resolvePreviewRuntime(f.target)!;
    await f.manager.manage({ operation: "stop", workspaceId: "workspace", appId: "app" });
    const entered = controlled.pause(
      (state) => state.workspaces.workspace!.apps.app!.currentReleaseId === first.releaseId,
    );
    const startingFirst = f.manager.manage({
      operation: "rollback",
      workspaceId: "workspace",
      appId: "app",
      releaseId: first.releaseId,
    });
    await entered;
    let authorized = true;
    const denied = f.manager
      .manage(
        {
          operation: "rollback",
          workspaceId: "workspace",
          appId: "app",
          releaseId: second.releaseId,
        },
        {
          assertAuthorized() {
            if (!authorized) throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
          },
        },
      )
      .catch((error) => error);
    await new Promise((resolve) => setTimeout(resolve, 20));
    authorized = false;
    controlled.resume();
    await startingFirst;
    expect(await denied).toMatchObject({ code: LOCAL_PUBLISH_CODES.SCOPE_DENIED });
    expect(f.manager.resolvePreviewRuntime(f.target)!.releaseId).toBe(first.releaseId);

    await f.manager.manage({ operation: "stop", workspaceId: "workspace", appId: "app" });
    const sharedEntered = controlled.pause(
      (state) => state.workspaces.workspace!.apps.app!.currentReleaseId === first.releaseId,
    );
    const sharedFirst = f.manager.manage({
      operation: "rollback",
      workspaceId: "workspace",
      appId: "app",
      releaseId: first.releaseId,
    });
    await sharedEntered;
    const sharedSecond = f.manager.manage({
      operation: "rollback",
      workspaceId: "workspace",
      appId: "app",
      releaseId: second.releaseId,
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    controlled.resume();
    await sharedFirst;
    await sharedSecond;
    expect(f.manager.resolvePreviewRuntime(f.target)!.releaseId).toBe(second.releaseId);

    const enteredAgain = controlled.pause(
      (state) => state.workspaces.workspace!.apps.app!.currentReleaseId === first.releaseId,
    );
    const selectingFirst = f.manager
      .manage({
        operation: "rollback",
        workspaceId: "workspace",
        appId: "app",
        releaseId: first.releaseId,
      })
      .catch((error) => error);
    await enteredAgain;
    const stop = f.manager.manage({ operation: "stop", workspaceId: "workspace", appId: "app" });
    controlled.resume();
    await selectingFirst;
    await stop;
    expect(f.manager.resolvePreviewRuntime(f.target)).toBeNull();
    await expect(f.manager.ensureServing(f.target)).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.STOPPED,
    });
    expect(controlled.read().workspaces.workspace!.apps.app!.servingEnabled).toBe(false);
  });

  test("full-history compensation keeps the rolled-back current selectable and repairs earlier saved state", async () => {
    const controlled = pausedStorage();
    const f = await fixture({ storage: controlled.storage });
    await f.configure();
    const releaseIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      await writeFile(path.join(f.cwd, "content.txt"), `release ${i}`);
      await build(f.manager);
      releaseIds.push(f.manager.resolvePreviewRuntime(f.target)!.releaseId);
    }
    await f.manager.manage({
      operation: "rollback",
      workspaceId: "workspace",
      appId: "app",
      releaseId: releaseIds[0]!,
    });
    const entered = controlled.pause(
      (state) =>
        state.workspaces.workspace!.apps.app!.lastBuild?.status === "succeeded" &&
        state.workspaces.workspace!.apps.app!.currentReleaseId !== releaseIds[0],
    );
    await writeFile(path.join(f.cwd, "content.txt"), "candidate");
    await f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "app" });
    await entered;
    const other = path.join(f.directory, "other");
    await mkdir(other);
    await f.retarget(other);
    controlled.resume();
    await f.manager.dispose();
    const stored = controlled.read().workspaces.workspace!.apps.app!;
    expect(stored.currentReleaseId).toBe(releaseIds[0]);
    expect(stored.releases).toHaveLength(5);
    expect(stored.releases.some((release) => release.releaseId === stored.currentReleaseId)).toBe(
      true,
    );

    // Recover stores written by the earlier compensation implementation too.
    const currentIndex = stored.releases.findIndex(
      (release) => release.releaseId === stored.currentReleaseId,
    );
    stored.retained.push(...stored.releases.splice(currentIndex, 1));
    stored.releases.unshift(...stored.retained.splice(0, 1));
    expect(stored.releases.some((release) => release.releaseId === stored.currentReleaseId)).toBe(
      false,
    );
    await f.retarget(f.cwd);
    const restarted = f.create();
    await restarted.initialize();
    const snapshot = (await restarted.manage({ operation: "inspect", workspaceId: "workspace" }))
      .snapshot;
    expect(snapshot.apps[0]!.history).toHaveLength(5);
    expect(snapshot.apps[0]!.history.some((release) => release.releaseId === releaseIds[0])).toBe(
      true,
    );
    expect(restarted.resolvePreviewRuntime(f.target)!.releaseId).toBe(releaseIds[0]);
    expect(await (await fetch(url(restarted.resolvePreviewRuntime(f.target)!.port))).text()).toBe(
      "release 0",
    );
  });

  test("measures runtime-written retained data before admitting another build, including removed apps", async () => {
    const f = await fixture({ limits: { storedBytes: 1024 } });
    await mkdir(path.join(f.cwd, "bundle"));
    await writeFile(
      path.join(f.cwd, "bundle", "server.cjs"),
      "require('http').createServer((q,s)=>s.end('ok')).listen(+process.env.PORT,process.env.HOST)",
    );
    await f.configure({
      appId: "app",
      name: "Server",
      mode: "server",
      outputDirectory: "bundle",
      startCommand: { command: process.execPath, args: ["server.cjs"] },
      cadence: { kind: "manual" },
    });
    await build(f.manager);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    const releaseRoot = path.join(
      f.home,
      "local-publish-v1",
      "releases",
      createHash("sha256").update("workspace").digest("hex"),
      runtime.releaseId,
    );
    await mkdir(path.join(releaseRoot, "data"));
    const data = path.join(releaseRoot, "data", "database.bin");
    await writeFile(data, Buffer.alloc(2048, 3));
    await expect(
      f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "app" }),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.CAPACITY });
    expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(runtime);
    expect(await (await fetch(url(runtime.port))).text()).toBe("ok");
    await f.manager.manage({
      operation: "remove",
      workspaceId: "workspace",
      appId: "app",
      expectedRevision: (await f.inspect()).revision,
    });
    await f.configure({ ...f.config, appId: "another" });
    await expect(
      f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "another" }),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.CAPACITY });
    expect(await readFile(data)).toEqual(Buffer.alloc(2048, 3));
  });

  test("startup storage growth rejects replacement and preserves failed server candidate data", async () => {
    const f = await fixture({ limits: { storedBytes: 1024 } });
    await mkdir(path.join(f.cwd, "bundle"));
    const entry = path.join(f.cwd, "bundle", "server.cjs");
    await writeFile(
      entry,
      "require('http').createServer((q,s)=>s.end('first')).listen(+process.env.PORT,process.env.HOST)",
    );
    await f.configure({
      appId: "app",
      name: "Server",
      mode: "server",
      outputDirectory: "bundle",
      startCommand: { command: process.execPath, args: ["server.cjs"] },
      cadence: { kind: "manual" },
    });
    await build(f.manager);
    const first = f.manager.resolvePreviewRuntime(f.target)!;
    await writeFile(
      entry,
      "require('fs').writeFileSync('runtime-data.bin',Buffer.alloc(2048,4));require('http').createServer((q,s)=>s.end('candidate')).listen(+process.env.PORT,process.env.HOST)",
    );
    await build(f.manager);
    expect((await f.inspect()).apps[0]!.lastBuild!.code).toBe(LOCAL_PUBLISH_CODES.CAPACITY);
    expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(first);
    expect(await (await fetch(url(first.port))).text()).toBe("first");
    const workspaceRoot = path.join(
      f.home,
      "local-publish-v1",
      "releases",
      createHash("sha256").update("workspace").digest("hex"),
    );
    const failed = (await readdir(workspaceRoot)).find((id) => id !== first.releaseId)!;
    expect(await readFile(path.join(workspaceRoot, failed, "runtime-data.bin"))).toEqual(
      Buffer.alloc(2048, 4),
    );
    await expect(
      f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "app" }),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.CAPACITY });
  });

  test("checked storage measurement denies links in interrupted output without reading outside files", async () => {
    const f = await fixture();
    await f.configure();
    await build(f.manager);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    const orphan = path.join(
      f.home,
      "local-publish-v1",
      "releases",
      createHash("sha256").update("workspace").digest("hex"),
      "11111111-1111-4111-8111-111111111111",
    );
    await mkdir(orphan);
    const outside = path.join(f.directory, "outside-storage");
    await mkdir(outside);
    await writeFile(path.join(outside, "private.txt"), "private");
    await symlink(
      outside,
      path.join(orphan, "escape"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(
      f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "app" }),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.OUTPUT_DENIED });
    expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(runtime);
    expect(await readFile(path.join(outside, "private.txt"), "utf8")).toBe("private");
  });

  test("authority withdrawn during durable admission never enqueues project execution and releases its slot", async () => {
    const controlled = pausedStorage();
    const f = await fixture({ storage: controlled.storage });
    await f.configure();
    let allowed = true;
    const authority = {
      assertAuthorized() {
        if (!allowed) throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
      },
    };
    const entered = controlled.pause(
      (state) => state.workspaces.workspace!.apps.app!.lastBuild?.status === "building",
    );
    const result = f.manager
      .manage({ operation: "build", workspaceId: "workspace", appId: "app" }, authority)
      .catch((error) => error);
    await entered;
    allowed = false;
    controlled.resume();
    expect(await result).toMatchObject({ code: LOCAL_PUBLISH_CODES.SCOPE_DENIED });
    expect((await f.inspect()).apps[0]!.lastBuild).toMatchObject({
      status: "failed",
      code: LOCAL_PUBLISH_CODES.SCOPE_DENIED,
    });
    expect(controlled.read().workspaces.workspace!.apps.app!.lastBuild).toMatchObject({
      status: "failed",
      code: LOCAL_PUBLISH_CODES.SCOPE_DENIED,
    });
    await expect(readFile(path.join(f.cwd, "dist", "index.html"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(f.manager.resolvePreviewRuntime(f.target)).toBeNull();
    allowed = true;
    await f.manager.manage(
      { operation: "build", workspaceId: "workspace", appId: "app" },
      authority,
    );
    await settled(f.manager);
    expect((await f.inspect()).apps[0]!.lastBuild!.status).toBe("succeeded");
  });

  test("an already accepted build keeps running after its caller withdraws", async () => {
    const f = await fixture();
    await writeFile(
      path.join(f.cwd, "build.cjs"),
      "setTimeout(()=>{const fs=require('fs');fs.mkdirSync('dist');fs.writeFileSync('dist/index.html','accepted')},100)",
    );
    await f.configure();
    let allowed = true;
    const result = await f.manager.manage(
      { operation: "build", workspaceId: "workspace", appId: "app" },
      {
        assertAuthorized() {
          if (!allowed) throw new LocalPublishError(LOCAL_PUBLISH_CODES.SCOPE_DENIED);
        },
      },
    );
    expect(result.acceptedRunId).toBeTruthy();
    allowed = false;
    await settled(f.manager);
    expect((await f.inspect()).apps[0]!.lastBuild!.status).toBe("succeeded");
    expect(await (await fetch(url(f.manager.resolvePreviewRuntime(f.target)!.port))).text()).toBe(
      "accepted",
    );
  });

  test.each(["static", "files"] as const)(
    "prunes proven unchanged %s overflow before routine rebuilds hit capacity",
    async (mode) => {
      const f = await fixture({ limits: { storedBytes: 600 } });
      if (mode === "files") {
        await mkdir(path.join(f.cwd, "packages"));
        await f.configure({
          appId: "app",
          name: "Packages",
          mode,
          outputDirectory: "packages",
          cadence: { kind: "manual" },
        });
      } else await f.configure();
      let firstReleaseId = "";
      for (let i = 0; i < 8; i++) {
        if (mode === "files")
          await writeFile(path.join(f.cwd, "packages", "app.zip"), Buffer.alloc(64, i));
        else await writeFile(path.join(f.cwd, "content.txt"), `release ${i}`.padEnd(64, " "));
        await build(f.manager);
        expect((await f.inspect()).apps[0]!.lastBuild!.status).toBe("succeeded");
        if (i === 0) firstReleaseId = f.manager.resolvePreviewRuntime(f.target)!.releaseId;
      }
      const app = (await f.inspect()).apps[0]!;
      expect(app.history).toHaveLength(5);
      expect(app.history.some((release) => release.releaseId === app.currentReleaseId)).toBe(true);
      const workspaceRoot = path.join(
        f.home,
        "local-publish-v1",
        "releases",
        createHash("sha256").update("workspace").digest("hex"),
      );
      expect(await readdir(workspaceRoot)).not.toContain(firstReleaseId);
      expect(await readdir(workspaceRoot)).toHaveLength(6);
      expect(await readdir(path.join(workspaceRoot, app.currentReleaseId!))).toContain(
        mode === "files" ? "app.zip" : "index.html",
      );
    },
  );

  test("pruning preserves modified static data and empty runtime-created directories", async () => {
    const controlled = pausedStorage();
    const f = await fixture({ storage: controlled.storage, limits: { historyPerApp: 1 } });
    await f.configure();
    await build(f.manager);
    const first = f.manager.resolvePreviewRuntime(f.target)!;
    const root = path.join(
      f.home,
      "local-publish-v1",
      "releases",
      createHash("sha256").update("workspace").digest("hex"),
    );
    await writeFile(path.join(f.cwd, "content.txt"), "second");
    await build(f.manager);
    const second = f.manager.resolvePreviewRuntime(f.target)!;
    const changed = path.join(root, first.releaseId, "index.html");
    await writeFile(changed, "user-written data");
    await mkdir(path.join(root, second.releaseId, "runtime-folder"));
    for (const content of ["third", "fourth"]) {
      await writeFile(path.join(f.cwd, "content.txt"), content);
      await build(f.manager);
    }
    expect(await readFile(changed, "utf8")).toBe("user-written data");
    expect(await readdir(path.join(root, second.releaseId))).toContain("runtime-folder");
    const retained = controlled.read().workspaces.workspace!.apps.app!.retained;
    expect(retained.some((release) => release.releaseId === first.releaseId)).toBe(true);
    expect(retained.some((release) => release.releaseId === second.releaseId)).toBe(true);
  });

  test("prototype names are never preexisting apps and cannot bypass capacity", async () => {
    const f = await fixture({ limits: { appsPerWorkspace: 1 } });
    const constructor = localPublishTarget("workspace", "constructor");
    expect(await f.manager.isConfiguredTarget(constructor)).toBe(false);
    await f.configure();
    expect(await f.manager.isConfiguredTarget(constructor)).toBe(false);
    await expect(f.configure({ ...f.config, appId: "constructor" })).rejects.toMatchObject({
      code: LOCAL_PUBLISH_CODES.CAPACITY,
    });
    await expect(
      f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "constructor" }),
    ).rejects.toMatchObject({ code: LOCAL_PUBLISH_CODES.INVALID_CONFIG });
  });

  test("symlink/private/oversized output denial preserves prior checked release", async () => {
    const f = await fixture({ limits: { fileBytes: 128 } });
    await f.configure();
    await build(f.manager);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    await writeFile(path.join(f.cwd, "dist", ".env"), "private");
    await build(f.manager);
    expect((await f.inspect()).apps[0]!.lastBuild!.code).toBe(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
    await rm(path.join(f.cwd, "dist", ".env"));
    await writeFile(path.join(f.cwd, "dist", "large.txt"), "x".repeat(129));
    await build(f.manager);
    expect((await f.inspect()).apps[0]!.lastBuild!.code).toBe(LOCAL_PUBLISH_CODES.CAPACITY);
    await rm(path.join(f.cwd, "dist", "large.txt"));
    const outside = path.join(f.directory, "outside");
    await mkdir(outside);
    await writeFile(path.join(outside, "secret.txt"), "secret");
    await symlink(
      outside,
      path.join(f.cwd, "dist", "escape"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await build(f.manager);
    expect((await f.inspect()).apps[0]!.lastBuild!.code).toBe(LOCAL_PUBLISH_CODES.OUTPUT_DENIED);
    expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(runtime);
  });

  test("a build requested while a failed run is still being saved builds again", async () => {
    const paused = pausedStorage();
    const f = await fixture({ storage: paused.storage, limits: { fileBytes: 128 } });
    await f.configure();
    await writeFile(path.join(f.cwd, "content.txt"), "x".repeat(129));
    const saving = paused.pause(
      (state) => state.workspaces.workspace?.apps.app?.lastBuild?.status === "failed",
    );
    const request = { operation: "build", workspaceId: "workspace", appId: "app" } as const;
    const first = await f.manager.manage(request);
    await saving;
    await writeFile(path.join(f.cwd, "content.txt"), "fixed");
    const second = f.manager.manage(request);
    // Let the second request reach the finished run before its save completes.
    await new Promise((resolve) => setTimeout(resolve, 100));
    paused.resume();
    expect((await second).acceptedRunId).not.toBe(first.acceptedRunId);
    await settled(f.manager);
    expect((await f.inspect()).apps[0]!.lastBuild!.status).toBe("succeeded");
  });

  test("interval is explicitly saved, nearest-due and Stop-paused; restart marks interrupted work failed", async () => {
    let clock = Date.now();
    let scheduled: (() => void) | null = null;
    let delay = -1;
    const f = await fixture({
      now: () => clock,
      schedule(callback, milliseconds) {
        scheduled = callback;
        delay = milliseconds;
        return () => {
          scheduled = null;
        };
      },
    });
    await f.configure();
    expect(scheduled).toBeNull();
    await f.configure({ ...f.config, cadence: { kind: "interval", minutes: 5 } });
    expect(delay).toBe(300_000);
    clock += 300_000;
    const tick = scheduled!;
    tick();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await settled(f.manager);
    expect((await f.inspect()).apps[0]!.serving.state).toBe("running");
    await f.manager.manage({ operation: "stop", workspaceId: "workspace", appId: "app" });
    expect(scheduled).toBeNull();
    expect((await f.inspect()).apps[0]!.automaticBuildsPaused).toBe(true);
    await f.manager.manage({ operation: "start", workspaceId: "workspace", appId: "app" });
    expect(scheduled).toBeNull();
    await f.manager.dispose();
    const filename = path.join(f.home, "local-publish-v1", "state.json");
    const stored = JSON.parse(await readFile(filename, "utf8"));
    stored.workspaces.workspace.apps.app.lastBuild.status = "building";
    await writeFile(filename, JSON.stringify(stored));
    const restarted = f.create();
    await restarted.initialize();
    expect(
      (await restarted.manage({ operation: "inspect", workspaceId: "workspace" })).snapshot.apps[0]!
        .lastBuild!.code,
    ).toBe(LOCAL_PUBLISH_CODES.INTERRUPTED);
  });

  test("Stop cancels an owned build and its real child process tree", async () => {
    const f = await fixture();
    await writeFile(
      path.join(f.cwd, "tree.cjs"),
      "const fs=require('fs'),cp=require('child_process');const child=cp.spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});fs.writeFileSync('child-pid.txt',String(child.pid));setInterval(()=>{},1000)",
    );
    await f.configure({
      ...f.config,
      buildCommand: { command: process.execPath, args: ["tree.cjs"] },
    });
    await f.manager.manage({ operation: "build", workspaceId: "workspace", appId: "app" });
    let childPid = 0;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        childPid = Number(await readFile(path.join(f.cwd, "child-pid.txt"), "utf8"));
        if (childPid) break;
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(childPid).toBeGreaterThan(0);
    try {
      await f.manager.manage({ operation: "stop", workspaceId: "workspace", appId: "app" });
      await settled(f.manager);
      expect((await f.inspect()).apps[0]!.lastBuild!.code).toBe(LOCAL_PUBLISH_CODES.BUILD_CANCELED);
      let alive = true;
      for (let attempt = 0; attempt < 100 && alive; attempt++) {
        try {
          process.kill(childPid, 0);
        } catch {
          alive = false;
        }
        if (alive) await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(alive).toBe(false);
    } finally {
      try {
        process.kill(childPid);
      } catch {}
    }
  });

  test("changing output during checked copying fails without touching current output", async () => {
    const f = await fixture();
    await f.configure();
    await build(f.manager);
    const runtime = f.manager.resolvePreviewRuntime(f.target)!;
    const moving = path.join(f.cwd, "dist", "moving.txt");
    await writeFile(moving, Buffer.alloc(4 * 1024 * 1024, 112));
    await f.configure({ ...f.config, buildCommand: undefined });
    const modification = new AbortController();
    let sequence = 0;
    const modify = async () => {
      while (!modification.signal.aborted) {
        const timestamp = new Date(Date.now() + ++sequence);
        await utimes(moving, timestamp, timestamp);
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
    };
    const changing = modify();
    try {
      await build(f.manager);
      expect((await f.inspect()).apps[0]!.lastBuild!.code).toBe(LOCAL_PUBLISH_CODES.OUTPUT_CHANGED);
      expect(f.manager.resolvePreviewRuntime(f.target)).toEqual(runtime);
    } finally {
      modification.abort();
      await changing;
    }
  });
});
