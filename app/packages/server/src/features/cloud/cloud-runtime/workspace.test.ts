import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createRunGitCommand, type RunGitCommand } from "../../../utils/run-git-command.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import {
  CloudWorkspaceCheckpointService,
  createFileCheckpointStore,
  createProjectCheckpointFilesystem,
  type CheckpointBundle,
  type CheckpointScope,
} from "../cloud-workspace-checkpoints/index.js";
import {
  CloudRuntimeAdmission,
  createCloudRuntimeWorkspace,
  createCloudRuntimeHttp,
} from "./index.js";
import * as runtimeState from "./private-state.js";
import { CloudRuntimeBootstrapSchema } from "@getpaseo/protocol/cloud-runtime";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const directories: string[] = [];
const owners: Array<{ close(): Promise<void> }> = [];
const scope: CheckpointScope = {
  principalId: "account",
  projectId: "project",
  workspaceId: "transfer-stable",
  cloudComputerId: "computer",
};
const git = createRunGitCommand("cloud-runtime-test");
afterEach(async () => {
  await Promise.all(owners.splice(0).map((item) => item.close()));
  for (const directory of directories.splice(0)) {
    if (
      path.dirname(directory) !== path.resolve(os.tmpdir()) ||
      !path.basename(directory).startsWith("amble-cloud-runtime-")
    )
      throw new Error("cleanup denied");
    await removeTempDir(directory);
  }
});
async function fixture() {
  const home = await createTempDir("amble-cloud-runtime-", { cleanup: "manual" });
  directories.push(home);
  const source = path.join(home, "source");
  const root = path.join(home, "cloud-project");
  await mkdir(source);
  const run = async (args: string[], cwd = source) => {
    const result = await git(args, { cwd, timeout: 15000, maxOutputBytes: 65536 });
    if (result.exitCode !== 0) throw new Error(result.stderr);
    return result;
  };
  await run(["init", "--initial-branch=main"]);
  await run(["config", "user.email", "fixture@example.invalid"]);
  await run(["config", "user.name", "Fixture"]);
  await writeFile(path.join(source, "app.ts"), "export const value = 1;\n");
  await run(["add", "app.ts"]);
  await run(["commit", "-m", "baseline"]);
  await run(["-c", "core.autocrlf=false", "clone", "--no-hardlinks", source, root], home);
  await writeFile(path.join(source, "app.ts"), "export const value = 2;\n");
  const store = createFileCheckpointStore({ directory: path.join(home, "source-store") });
  const service = new CloudWorkspaceCheckpointService({
    filesystem: createProjectCheckpointFilesystem({ resolveRoot: async () => source }),
    store,
    authorize: async () => true,
  });
  owners.push(service);
  const review = await service.prepareCheckpoint(scope, { paths: ["app.ts"] });
  await service.commitCheckpoint(scope, { reviewId: review.reviewId });
  const bundle = (await store.get(review.revision))!;
  const commitSource = async (parentRevision: string, content: string) => {
    await writeFile(path.join(source, "app.ts"), content);
    const next = await service.prepareCheckpoint(scope, { paths: ["app.ts"], parentRevision });
    await service.commitCheckpoint(scope, { reviewId: next.reviewId });
    const value = await store.get(next.revision);
    if (!value) throw new Error("missing source bundle");
    return value;
  };
  const projectsMap = new Map<string, Parameters<ProjectRegistry["upsert"]>[0]>();
  const workspacesMap = new Map<string, Parameters<WorkspaceRegistry["upsert"]>[0]>();
  const projectObservers = new Set<(id: string) => void>();
  const workspaceObservers = new Set<(id: string) => void>();
  const projects = {
    get: async (id: string) => projectsMap.get(id) ?? null,
    upsert: vi.fn(async (record: Parameters<ProjectRegistry["upsert"]>[0]) => {
      projectsMap.set(record.projectId, record);
      for (const observer of projectObservers) observer(record.projectId);
    }),
  };
  const workspaces = {
    get: async (id: string) => workspacesMap.get(id) ?? null,
    upsert: vi.fn(async (record: Parameters<WorkspaceRegistry["upsert"]>[0]) => {
      workspacesMap.set(record.workspaceId, record);
      for (const observer of workspaceObservers) observer(record.workspaceId);
    }),
  };
  let now = Date.parse("2026-10-22T12:00:00Z");
  let active = false;
  let denied = false;
  let deadline: string | null = null;
  const gates: CloudRuntimeAdmission[] = [];
  const uploaded: CheckpointBundle[] = [];
  const bootstrap = () => ({
    computerId: "computer",
    projectId: "project",
    name: "Project",
    limits: { runDeadlineAt: deadline, newWorkAllowed: true },
  });
  const request = vi.fn(
    async (route: Parameters<ReturnType<typeof createCloudRuntimeHttp>>[0], body: unknown) => {
      if (route === "bootstrap") return bootstrap();
      if (route === "checkpoints/context")
        return {
          scope,
          paths: ["app.ts"],
          latest: { revision: bundle.revision, syncedAt: new Date(now).toISOString() },
        };
      if (route === "checkpoints/get") return bundle;
      if (route === "checkpoints/put") {
        const value = body as CheckpointBundle;
        uploaded.push(value);
        return { revision: value.revision, syncedAt: new Date(now).toISOString() };
      }
      throw new Error("unexpected route");
    },
  );
  const configuration = {
    computerId: "computer",
    endpoint: "https://control.example/v1/cloud-runtime/computer/heartbeat",
    token: "a".repeat(43),
    stateFile: path.join(home, "reporter.json"),
  };
  const create = async (
    options: {
      request?: ReturnType<typeof createCloudRuntimeHttp>;
      git?: RunGitCommand;
      readGit?: Parameters<typeof createCloudRuntimeWorkspace>[0]["readGit"];
      withoutIssuer?: boolean;
      authorize?: () => Promise<boolean>;
    } = {},
  ) => {
    const gate = new CloudRuntimeAdmission(() => now);
    gates.push(gate);
    const acquire: NonNullable<
      Parameters<typeof createCloudRuntimeWorkspace>[0]["acquireMaterializationAuthority"]
    > = async (target, lifetime) => {
      if (
        target.computerId !== configuration.computerId ||
        target.scope.cloudComputerId !== target.computerId ||
        target.scope.projectId !== target.projectId ||
        target.workspaceId !== "cloud-computer" ||
        target.root !== root
      )
        return null;
      const admission = gate.acquireMaterializationAuthority();
      const signal = AbortSignal.any([admission.signal, lifetime]);
      let disposed = false;
      const projectChanged = (id: string) => {
        if (id === target.projectId) admission.dispose();
      };
      const workspaceChanged = (id: string) => {
        if (id === target.workspaceId) admission.dispose();
      };
      const dispose = () => {
        if (disposed) return;
        disposed = true;
        signal.removeEventListener("abort", dispose);
        projectObservers.delete(projectChanged);
        workspaceObservers.delete(workspaceChanged);
        admission.dispose();
      };
      projectObservers.add(projectChanged);
      workspaceObservers.add(workspaceChanged);
      signal.addEventListener("abort", dispose, { once: true });
      try {
        const project = await projects.get(target.projectId);
        const workspace = await workspaces.get(target.workspaceId);
        const current = () =>
          !disposed &&
          !signal.aborted &&
          !denied &&
          admission.current() &&
          project?.projectId === target.projectId &&
          !project.archivedAt &&
          project.rootPath === root &&
          workspace?.workspaceId === target.workspaceId &&
          !workspace.archivedAt &&
          workspace.projectId === target.projectId &&
          workspace.cwd === root;
        if (!current()) {
          dispose();
          return null;
        }
        return { signal, current, dispose };
      } catch (error) {
        dispose();
        throw error;
      }
    };
    const workspace = await createCloudRuntimeWorkspace({
      home,
      configuration,
      projects,
      workspaces,
      authorize: options.authorize ?? (async () => !denied),
      activeWork: async () => active,
      request: options.request ?? request,
      now: () => now,
      git: options.git,
      readGit: options.readGit,
      acquireMaterializationAuthority: options.withoutIssuer ? undefined : acquire,
      onLimits: (limits) => {
        gate.setNewWorkAllowed(limits.newWorkAllowed);
        gate.setRunDeadline(limits.runDeadlineAt);
      },
    });
    owners.push({
      close: async () => {
        gate.close();
        await workspace.close();
      },
    });
    return workspace;
  };
  return {
    home,
    source,
    root,
    projects,
    projectsMap,
    workspaces,
    bundle,
    commitSource,
    request,
    create,
    uploaded,
    bootstrap,
    run,
    configuration,
    gates,
    observerCount: () => projectObservers.size + workspaceObservers.size,
    active: (value: boolean) => {
      active = value;
    },
    deny: () => {
      denied = true;
      for (const gate of gates) gate.setNewWorkAllowed(false);
    },
    allow: () => {
      denied = false;
      for (const gate of gates) gate.setNewWorkAllowed(true);
    },
    advance: (ms: number) => {
      now += ms;
    },
    deadline: (value: string | null) => {
      deadline = value;
    },
  };
}
function movingSourceRequest(
  f: Awaited<ReturnType<typeof fixture>>,
  latest: () => CheckpointBundle,
): ReturnType<typeof createCloudRuntimeHttp> {
  return (async (
    route: Parameters<ReturnType<typeof createCloudRuntimeHttp>>[0],
    body: unknown,
  ) => {
    if (route === "bootstrap") return f.bootstrap();
    if (route === "checkpoints/context")
      return {
        scope,
        paths: ["app.ts"],
        latest: { revision: latest().revision, syncedAt: "2026-10-22T12:00:00.000Z" },
      };
    if (route === "checkpoints/get") return latest();
    if (route === "checkpoints/put") {
      const value = body as CheckpointBundle;
      f.uploaded.push(value);
      return { revision: value.revision, syncedAt: "2026-10-22T12:00:00.000Z" };
    }
    throw new Error("unexpected route");
  }) as ReturnType<typeof createCloudRuntimeHttp>;
}
describe("cloud runtime selected-file mirror", () => {
  test("reports the materialized source revision separately from the transfer receipt", async () => {
    const f = await fixture();
    const workspace = await f.create();
    expect(workspace.status().importedRevision).toBeNull();
    expect(workspace.status().importedAt).toBeNull();
    await workspace.tick();
    expect(workspace.status().healthy).toBe(true);
    expect(workspace.status().importedRevision).toBe(f.bundle.revision);
    expect(workspace.status().importedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
  test("accepts the actual shared bootstrap limits and applies reviewed dirty source over a pristine matching HEAD", async () => {
    const f = await fixture();
    expect(CloudRuntimeBootstrapSchema.parse(f.bootstrap()).limits).toEqual({
      runDeadlineAt: null,
      newWorkAllowed: true,
    });
    const workspace = await f.create();
    await workspace.tick();
    expect(workspace.status().healthy).toBe(true);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toContain("= 2;");
    expect(f.uploaded).toHaveLength(0);
    f.advance(31000);
    await workspace.tick();
    expect(f.uploaded).toHaveLength(0);
    await writeFile(path.join(f.root, "app.ts"), "export const value = 3;\n");
    await workspace.flush();
    expect(f.uploaded).toHaveLength(1);
    expect(f.uploaded[0]!.manifest.parentRevision).toBe(f.bundle.revision);
    expect(Buffer.from(f.uploaded[0]!.contents["app.ts"]!, "base64").toString()).toContain("= 3;");
  });
  test("independent cloud edits conflict and remain byte-exact", async () => {
    const f = await fixture();
    await writeFile(path.join(f.root, "app.ts"), "independent cloud edit\n");
    const workspace = await f.create();
    await workspace.tick();
    expect(workspace.status().healthy).toBe(false);
    expect(f.uploaded).toHaveLength(0);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("independent cloud edit\n");
  });
  test("direct cloud edit between pristine Git observation and first baseline read is preserved", async () => {
    const f = await fixture();
    const filesystem = createProjectCheckpointFilesystem({ resolveRoot: async () => f.root });
    let first = true;
    const workspace = await f.create({
      readGit: async (projectScope) => {
        const observed = await filesystem.git(projectScope);
        if (first) {
          first = false;
          expect(observed.dirty).toBe(false);
          await writeFile(path.join(f.root, "app.ts"), "direct cloud edit\n");
        }
        return observed;
      },
    });
    await workspace.tick();
    expect(workspace.status().healthy).toBe(false);
    expect(f.uploaded).toHaveLength(0);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("direct cloud edit\n");
  });
  test("assume-unchanged cannot hide independent cloud bytes behind a clean status", async () => {
    const f = await fixture();
    await f.run(["update-index", "--assume-unchanged", "--", "app.ts"], f.root);
    await writeFile(path.join(f.root, "app.ts"), "hidden independent edit\n");
    const filesystem = createProjectCheckpointFilesystem({ resolveRoot: async () => f.root });
    expect((await filesystem.git(scope)).dirty).toBe(false);
    const workspace = await f.create();
    await workspace.tick();
    expect(workspace.status().healthy).toBe(false);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("hidden independent edit\n");
  });
  test("recovers a completed clone after failed project registration without cloning over it", async () => {
    const f = await fixture();
    if (
      path.resolve(f.root) !== path.join(path.resolve(f.home), "cloud-project") ||
      path.dirname(path.resolve(f.root)) !== path.resolve(f.home)
    )
      throw new Error("clone fixture cleanup denied");
    await removeTempDir(f.root);
    let clones = 0;
    const url = "https://github.com/example/fixture.git";
    const injected: RunGitCommand = async (args, options) => {
      if (args.includes("clone")) {
        clones++;
        const result = await git(
          ["-c", "core.autocrlf=false", "clone", "--no-hardlinks", f.source, f.root],
          { ...options, cwd: f.home },
        );
        await f.run(["remote", "set-url", "origin", url], f.root);
        return result;
      }
      return git(args, options);
    };
    f.projects.upsert.mockImplementationOnce(async () => {
      throw new Error("interrupted registry write");
    });
    const workspace = await f.create({
      git: injected,
      request: async (route, body) =>
        route === "bootstrap"
          ? { ...f.bootstrap(), repository: { url, ref: "main" } }
          : f.request(route, body),
    });
    await workspace.tick();
    expect(workspace.status().healthy).toBe(false);
    await workspace.tick();
    expect(workspace.status().healthy).toBe(true);
    expect(clones).toBe(1);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toContain("= 2;");
  });
  test("refreshes trusted deadline during active work and fails closed on lost authority", async () => {
    const f = await fixture();
    const workspace = await f.create();
    await workspace.tick();
    f.active(true);
    f.advance(16000);
    f.deadline("2026-10-22T12:00:17.000Z");
    await workspace.tick();
    expect(workspace.status().limits?.runDeadlineAt).toBe("2026-10-22T12:00:17.000Z");
    f.deny();
    await workspace.tick();
    expect(workspace.status().healthy).toBe(false);
  });
  test("newer source files withdraw admission while existing work drains, then recover after import", async () => {
    const f = await fixture();
    const workspace = await f.create();
    await workspace.tick();
    expect(workspace.status().readyForWork).toBe(true);
    const next = await f.commitSource(f.bundle.revision, "export const value = 3;\n");
    f.request.mockImplementation(async (route) => {
      if (route === "bootstrap") return f.bootstrap();
      if (route === "checkpoints/context")
        return {
          scope,
          paths: ["app.ts"],
          latest: { revision: next.revision, syncedAt: new Date().toISOString() },
        };
      if (route === "checkpoints/get") return next;
      throw new Error("unexpected route");
    });
    f.active(true);
    await workspace.tick();
    expect(workspace.status().readyForWork).toBe(false);
    expect(workspace.status().importedRevision).toBe(f.bundle.revision);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toContain("= 2;");
    f.active(false);
    await workspace.tick();
    expect(workspace.status().readyForWork).toBe(true);
    expect(workspace.status().importedRevision).toBe(next.revision);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toContain("= 3;");
  });
  test("durable import baseline recovers already applied files and rejects later independent changes", async () => {
    for (const independent of [false, true]) {
      const f = await fixture();
      await mkdir(path.join(f.home, "cloud-runtime"));
      const baseline = createHash("sha256").update("export const value = 1;\n").digest("hex");
      await writeFile(
        path.join(f.home, "cloud-runtime", "import.json"),
        JSON.stringify({ revision: f.bundle.revision, scope, baseline: { "app.ts": baseline } }),
      );
      await writeFile(
        path.join(f.root, "app.ts"),
        independent ? "independent\n" : "export const value = 2;\n",
      );
      const workspace = await f.create();
      await workspace.tick();
      expect(workspace.status().healthy).toBe(!independent);
      if (independent)
        expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("independent\n");
    }
  });
  test("first import without an authority issuer is unavailable and leaves cloned bytes intact", async () => {
    const f = await fixture();
    const workspace = await f.create({ withoutIssuer: true });
    await workspace.tick();
    expect(workspace.status()).toMatchObject({
      prepared: true,
      healthy: false,
      diagnosticCode: "CLOUD_RUNTIME_WORKSPACE_SETUP_REQUIRED",
    });
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("export const value = 1;\n");
    expect(f.uploaded).toHaveLength(0);
    expect(f.observerCount()).toBe(0);
  });
  test.each(["policy-ABA", "root-ABA", "deadline", "close"] as const)(
    "held Git proof cannot import after %s retirement",
    async (reason) => {
      const f = await fixture();
      if (reason === "deadline") f.deadline("2026-10-22T12:00:01.000Z");
      const filesystem = createProjectCheckpointFilesystem({ resolveRoot: async () => f.root });
      let entered!: () => void;
      let resume!: () => void;
      const held = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const released = new Promise<void>((resolve) => {
        resume = resolve;
      });
      let first = true;
      const workspace = await f.create({
        readGit: async (selected) => {
          const observed = await filesystem.git(selected);
          if (first) {
            first = false;
            entered();
            await released;
          }
          return observed;
        },
      });
      const tick = workspace.tick();
      await held;
      expect(f.observerCount()).toBe(2);
      let closing: Promise<void> | undefined;
      try {
        if (reason === "policy-ABA") {
          f.deny();
          f.allow();
        } else if (reason === "root-ABA") {
          const project = f.projectsMap.get("project")!;
          await f.projects.upsert({ ...project, rootPath: path.join(f.home, "other") });
          await f.projects.upsert(project);
        } else if (reason === "deadline") f.advance(1001);
        else closing = workspace.close();
      } finally {
        resume();
      }
      await tick;
      await closing;
      expect(workspace.status().healthy).toBe(false);
      expect(f.uploaded).toHaveLength(0);
      expect(f.observerCount()).toBe(0);
      expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("export const value = 1;\n");
    },
  );
  test("a held identity result cannot authorize writes after revoke and regrant", async () => {
    const f = await fixture();
    const filesystem = createProjectCheckpointFilesystem({ resolveRoot: async () => f.root });
    let arm = false,
      once = true;
    let entered!: () => void;
    let resume!: () => void;
    const held = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const released = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const workspace = await f.create({
      readGit: async (selected) => {
        const value = await filesystem.git(selected);
        arm = true;
        return value;
      },
      authorize: async () => {
        if (arm && once) {
          once = false;
          entered();
          await released;
        }
        return true;
      },
    });
    const tick = workspace.tick();
    await held;
    try {
      f.deny();
      f.allow();
    } finally {
      resume();
    }
    await tick;
    expect(f.uploaded).toHaveLength(0);
    expect(f.observerCount()).toBe(0);
    expect(workspace.status().healthy).toBe(false);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("export const value = 1;\n");
  });
  test("only the authenticated no-family 404 is treated as an empty usable workspace", async () => {
    const configuration = {
      computerId: "computer",
      endpoint: "https://control.example/v1/cloud-runtime/computer/heartbeat",
      token: "a".repeat(43),
      stateFile: "unused",
    };
    for (const [status, code, expected] of [
      [404, "CLOUD_RUNTIME_NOT_FOUND", "CLOUD_RUNTIME_NOT_FOUND"],
      [403, "CLOUD_RUNTIME_NOT_FOUND", "TRANSFER_UNAVAILABLE"],
      [404, "OTHER", "TRANSFER_UNAVAILABLE"],
    ] as const) {
      const http = createCloudRuntimeHttp(
        configuration,
        vi.fn(async () =>
          Response.json({ error: { code } }, { status }),
        ) as unknown as typeof fetch,
      );
      await expect(http("checkpoints/context", {})).rejects.toThrow(expected);
    }
  });
  test("re-imports a newer source revision and publishes cloud edits against it", async () => {
    const f = await fixture();
    let latest = f.bundle;
    const workspace = await f.create({ request: movingSourceRequest(f, () => latest) });
    await workspace.tick();
    expect(workspace.status().healthy).toBe(true);
    expect(f.uploaded).toHaveLength(0);
    latest = await f.commitSource(f.bundle.revision, "export const value = 3;\n");
    f.advance(31000);
    await workspace.tick();
    expect(workspace.status().healthy).toBe(true);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toContain("= 3;");
    expect(f.uploaded).toHaveLength(0);
    await writeFile(path.join(f.root, "app.ts"), "export const value = 4;\n");
    await workspace.flush();
    expect(f.uploaded).toHaveLength(1);
    expect(f.uploaded[0]!.manifest.parentRevision).toBe(latest.revision);
  });
  test("keeps independent cloud edits instead of replacing them with a newer source revision", async () => {
    const f = await fixture();
    let latest = f.bundle;
    const workspace = await f.create({ request: movingSourceRequest(f, () => latest) });
    await workspace.tick();
    expect(workspace.status().healthy).toBe(true);
    await writeFile(path.join(f.root, "app.ts"), "independent cloud edit\n");
    latest = await f.commitSource(f.bundle.revision, "export const value = 3;\n");
    f.advance(31000);
    await workspace.tick();
    expect(workspace.status().healthy).toBe(false);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("independent cloud edit\n");
    expect(f.uploaded).toHaveLength(0);
  });
  test("resumes mirroring from a state file without importedRevision", async () => {
    const f = await fixture();
    const first = await f.create();
    await first.tick();
    expect(first.status().healthy).toBe(true);
    const statePath = path.join(f.home, "cloud-runtime", "workspace.json");
    const saved = JSON.parse(await readFile(statePath, "utf8")) as Record<string, unknown>;
    delete saved.importedRevision;
    await writeFile(statePath, JSON.stringify(saved));
    const second = await f.create();
    await second.tick();
    expect(second.status().healthy).toBe(true);
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toContain("= 2;");
    expect(f.uploaded).toHaveLength(0);
  });
});

async function expectStartupRedaction(
  pending: Promise<unknown>,
  message: string,
  privatePath: string,
): Promise<void> {
  let failure: unknown;
  try {
    await pending;
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(Error);
  expect((failure as Error).message).toBe(message);
  expect(failure).not.toHaveProperty("cause");
  expect(failure).not.toHaveProperty("path");
  expect(failure).not.toHaveProperty("code");
  expect(String(failure)).toBe(`Error: ${message}`);
  expect((failure as Error).stack).not.toContain(privatePath);
  expect((failure as Error).stack).not.toContain("secret-read-cause");
}

async function startupStateFixture() {
  const home = await createTempDir("amble-cloud-runtime-", { cleanup: "manual" });
  directories.push(home);
  await mkdir(path.join(home, "cloud-runtime"));
  const stateFile = path.join(home, "cloud-runtime", "workspace.json");
  const projects = { get: vi.fn(async () => null), upsert: vi.fn(async () => undefined) };
  const workspaces = { get: vi.fn(async () => null), upsert: vi.fn(async () => undefined) };
  const request = vi.fn(async () => {
    throw new Error("unexpected startup request");
  });
  const gitCommand = vi.fn(async () => {
    throw new Error("unexpected startup git command");
  });
  const create = async () => {
    const owner = await createCloudRuntimeWorkspace({
      configuration: {
        computerId: "computer",
        endpoint: "https://control.example/v1/cloud-runtime/computer/heartbeat",
        token: "a".repeat(43),
        stateFile: path.join(home, "reporter.json"),
      },
      home,
      projects,
      workspaces,
      authorize: async () => true,
      activeWork: async () => false,
      request,
      git: gitCommand,
    });
    owners.push(owner);
    return owner;
  };
  return { home, stateFile, projects, workspaces, request, gitCommand, create };
}

function expectNoStartupEffects(startup: Awaited<ReturnType<typeof startupStateFixture>>): void {
  expect(startup.projects.get).not.toHaveBeenCalled();
  expect(startup.projects.upsert).not.toHaveBeenCalled();
  expect(startup.workspaces.get).not.toHaveBeenCalled();
  expect(startup.workspaces.upsert).not.toHaveBeenCalled();
  expect(startup.request).not.toHaveBeenCalled();
  expect(startup.gitCommand).not.toHaveBeenCalled();
}

describe("workspace startup state redaction", () => {
  test("absent state retains a lazy workspace with no checkpoint or startup effects", async () => {
    const f = await startupStateFixture();
    const owner = await f.create();
    expect(owner.status()).toMatchObject({
      prepared: false,
      healthy: false,
      diagnosticCode: null,
      checkpoint: null,
      limits: null,
    });
    expectNoStartupEffects(f);
  });

  test.each(["malformed", "schema"] as const)(
    "%s workspace state exposes only the fixed startup message",
    async (kind) => {
      const f = await startupStateFixture();
      const privatePath = path.join(f.home, "private-source-key");
      const contents =
        kind === "malformed"
          ? `${JSON.stringify({ privatePath })}trailing-secret`
          : JSON.stringify({
              departureRevision: privatePath,
              scope,
              paths: [],
              lastPublished: null,
            });
      await writeFile(f.stateFile, contents);
      await expectStartupRedaction(
        f.create(),
        "CLOUD_RUNTIME_WORKSPACE_STATE_INVALID",
        privatePath,
      );
      expectNoStartupEffects(f);
    },
  );

  test.each(["EACCES", "EIO"] as const)(
    "%s with a private path and nested cause is redacted without absence recovery",
    async (code) => {
      const f = await startupStateFixture();
      const privatePath = path.join(f.home, "private-source-key");
      const raw = Object.assign(
        new Error(`${code}: ${privatePath}`, {
          cause: new Error(`secret-read-cause: ${privatePath}`),
        }),
        { code, path: privatePath },
      );
      const reader = vi.spyOn(runtimeState, "readRuntimeState").mockRejectedValueOnce(raw);
      try {
        await expectStartupRedaction(
          f.create(),
          "CLOUD_RUNTIME_WORKSPACE_STATE_INVALID",
          privatePath,
        );
        expect(reader).toHaveBeenCalledWith(f.stateFile, 1024 * 1024);
        expectNoStartupEffects(f);
      } finally {
        reader.mockRestore();
      }
    },
  );

  test("a different computer's valid state still fails before workspace startup", async () => {
    const f = await startupStateFixture();
    const privatePath = path.join(f.home, "private-source-key");
    await writeFile(
      f.stateFile,
      JSON.stringify({
        departureRevision: "a".repeat(64),
        scope: { ...scope, cloudComputerId: "different-computer" },
        paths: [],
        lastPublished: null,
      }),
    );
    await expectStartupRedaction(f.create(), "CLOUD_RUNTIME_WORKSPACE_STATE_INVALID", privatePath);
    expectNoStartupEffects(f);
  });
});
