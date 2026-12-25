import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  CloudRuntimeAdmission,
  createCloudRuntimeAssembly,
  guardCloudTerminalCreation,
  type CloudRuntimeAssemblyHost,
} from "./index.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";
import type { CloudRuntimeCommand, CloudRuntimeHeartbeat } from "@getpaseo/protocol/cloud-runtime";
import {
  CloudWorkspaceCheckpointService,
  createFileCheckpointStore,
  createProjectCheckpointFilesystem,
  type CheckpointBundle,
  type CheckpointRestoreAuthority,
} from "../cloud-workspace-checkpoints/index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const directories: string[] = [];
const owners: Array<{ close(): Promise<void> }> = [];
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
  let now = Date.parse("2026-10-22T12:00:00Z");
  let commands: CloudRuntimeCommand[] = [];
  let deadline: string | null = null;
  const root = path.join(home, "cloud-project");
  const bootId = "11111111-1111-4111-8111-111111111111";
  const scope = {
    principalId: "account",
    projectId: "project",
    workspaceId: "transfer-stable",
    cloudComputerId: "computer",
  };
  let departure: CheckpointBundle | null = null;
  const uploaded: CheckpointBundle[] = [];
  let downloads = 0;
  const projectMap = new Map<string, Parameters<ProjectRegistry["upsert"]>[0]>();
  const workspaceMap = new Map<string, Parameters<WorkspaceRegistry["upsert"]>[0]>();
  const projectObservers = new Set<(id: string) => void>();
  const workspaceObservers = new Set<(id: string) => void>();
  const projects = {
    get: vi.fn(async (id: string) => projectMap.get(id) ?? null),
    upsert: async (record: Parameters<ProjectRegistry["upsert"]>[0]) => {
      projectMap.set(record.projectId, record);
      for (const observer of projectObservers) observer(record.projectId);
    },
  };
  const workspaces = {
    get: vi.fn(async (id: string) => workspaceMap.get(id) ?? null),
    upsert: async (record: Parameters<WorkspaceRegistry["upsert"]>[0]) => {
      workspaceMap.set(record.workspaceId, record);
      for (const observer of workspaceObservers) observer(record.workspaceId);
    },
  };
  const offer = {
    serverId: "host",
    daemonPublicKeyB64: Buffer.alloc(32, 2).toString("base64"),
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  };
  const host: CloudRuntimeAssemblyHost = {
    workload: async () => ({
      activeAgents: 0,
      activeTerminals: 0,
      activeScripts: 0,
      activePreviews: 0,
      lastActivityAt: new Date(now).toISOString(),
      trustworthy: true,
    }),
    stopActive: vi.fn(async () => {}),
    flush: vi.fn(async () => {}),
    connectionOffer: () => offer,
    createInvitation: vi.fn(async () => ({
      kind: "amble-owner-v1",
      code: "123456",
      permissions: ["workspace.write"],
      offer,
    })),
  };
  const admissionLeases: CheckpointRestoreAuthority[] = [];
  const targets: Array<
    Parameters<NonNullable<CloudRuntimeAssemblyHost["acquireMaterializationScope"]>>[0]
  > = [];
  host.acquireMaterializationScope = async (target, admission) => {
    targets.push(target);
    admissionLeases.push(admission);
    if (
      target.bootId !== bootId ||
      target.computerId !== "computer" ||
      JSON.stringify(target.scope) !== JSON.stringify(scope) ||
      target.projectId !== "project" ||
      target.workspaceId !== "cloud-computer" ||
      target.root !== root
    )
      return null;
    const retired = new AbortController();
    const signal = AbortSignal.any([retired.signal, admission.signal]);
    let disposed = false,
      transferred = false;
    const projectChanged = (id: string) => {
      if (id === target.projectId) {
        retired.abort();
        admission.dispose();
      }
    };
    const workspaceChanged = (id: string) => {
      if (id === target.workspaceId) {
        retired.abort();
        admission.dispose();
      }
    };
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      signal.removeEventListener("abort", dispose);
      retired.abort();
      projectObservers.delete(projectChanged);
      workspaceObservers.delete(workspaceChanged);
    };
    signal.addEventListener("abort", dispose, { once: true });
    try {
      if (signal.aborted || !admission.current()) return null;
      projectObservers.add(projectChanged);
      workspaceObservers.add(workspaceChanged);
      const project = await projects.get(target.projectId);
      const workspace = await workspaces.get(target.workspaceId);
      const current = () =>
        !disposed &&
        !signal.aborted &&
        admission.current() &&
        project?.projectId === target.projectId &&
        !project.archivedAt &&
        project.rootPath === root &&
        workspace?.workspaceId === target.workspaceId &&
        !workspace.archivedAt &&
        workspace.projectId === target.projectId &&
        workspace.cwd === root;
      if (!current()) return null;
      transferred = true;
      return { signal, current, dispose };
    } finally {
      if (!transferred) dispose();
    }
  };
  const heartbeats: CloudRuntimeHeartbeat[] = [];
  const fetcher = vi.fn(async (url: unknown, init?: RequestInit) => {
    const pathname = new URL(String(url)).pathname;
    expect(init?.headers).toMatchObject({ Authorization: `Bearer ${"a".repeat(43)}` });
    if (pathname.endsWith("/bootstrap"))
      return Response.json({
        computerId: "computer",
        projectId: "project",
        name: "Cloud project",
        limits: { runDeadlineAt: deadline, newWorkAllowed: true },
      });
    if (pathname.endsWith("/checkpoints/context"))
      return departure
        ? Response.json({
            scope,
            paths: ["app.ts"],
            latest: { revision: departure.revision, syncedAt: new Date(now).toISOString() },
          })
        : Response.json({ error: { code: "CLOUD_RUNTIME_NOT_FOUND" } }, { status: 404 });
    if (pathname.endsWith("/checkpoints/get")) {
      downloads++;
      return Response.json(departure);
    }
    if (pathname.endsWith("/checkpoints/put")) {
      const value = JSON.parse(String(init?.body)) as CheckpointBundle;
      uploaded.push(value);
      return Response.json({ revision: value.revision, syncedAt: new Date(now).toISOString() });
    }
    if (pathname.endsWith("/heartbeat")) {
      heartbeats.push(JSON.parse(String(init?.body)));
      return Response.json({ commands, serverTime: new Date(now).toISOString() });
    }
    throw new Error("unexpected route");
  }) as unknown as typeof fetch;
  const admission = new CloudRuntimeAdmission(() => now);
  const options = {
    configuration: {
      computerId: "computer",
      endpoint: "https://control.example/v1/cloud-runtime/computer/heartbeat",
      token: "a".repeat(43),
      stateFile: path.join(home, "cloud-runtime", "reporter.json"),
    },
    home,
    hostId: "host",
    admission,
    projects,
    workspaces,
    host,
    fetch: fetcher,
    now: () => now,
    bootId,
  };
  const select = async () => {
    const source = path.join(home, "source");
    await mkdir(source);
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
    departure = (await store.get(review.revision))!;
  };
  return {
    options,
    host,
    heartbeats,
    fetcher,
    root,
    scope,
    select,
    projectMap,
    workspaceMap,
    targets,
    admissionLeases,
    uploaded,
    downloads: () => downloads,
    observerCount: () => projectObservers.size + workspaceObservers.size,
    commands: (value: CloudRuntimeCommand[]) => {
      commands = value;
    },
    advance: (ms: number) => {
      now += ms;
    },
    deadline: (value: string | null) => {
      deadline = value;
    },
  };
}
test("absent cloud configuration creates no runtime, requests, or project writes", async () => {
  const f = await fixture();
  expect(await createCloudRuntimeAssembly({ ...f.options, configuration: null })).toBeNull();
  expect(f.fetcher).not.toHaveBeenCalled();
});
test("brand-new cloud without a transfer family prepares real registries, reports healthy and admits work", async () => {
  const f = await fixture();
  const runtime = (await createCloudRuntimeAssembly(f.options))!;
  owners.push(runtime);
  expect(() => runtime.assertNewWork()).toThrow("NOT_READY");
  await runtime.reporter.tick();
  runtime.assertNewWork();
  expect(f.heartbeats.at(-1)?.healthy).toBe(true);
  expect(await f.options.workspaces.get("cloud-computer")).toMatchObject({ projectId: "project" });
  f.deadline("2026-10-22T12:00:16.000Z");
  f.advance(16000);
  await runtime.reporter.tick();
  expect(() => runtime.assertNewWork()).toThrow("DEADLINE_REACHED");
  runtime.admission.enter()();
  expect(f.host.createInvitation).not.toHaveBeenCalled();
});
test("first selected import uses actual admission before health and releases its observed scope after gateway success", async () => {
  const f = await fixture();
  await f.select();
  const issue = f.host.acquireMaterializationScope!;
  const runtime = (await createCloudRuntimeAssembly(f.options))!;
  owners.push(runtime);
  f.host.acquireMaterializationScope = async (target, admission) => {
    expect(runtime.workspace.status().healthy).toBe(false);
    expect(runtime.workspace.status().readyForWork).toBe(false);
    expect(() => runtime.assertNewWork()).toThrow("NOT_READY");
    expect(admission.current()).toBe(true);
    return issue(target, admission);
  };
  expect(() => runtime.assertNewWork()).toThrow("NOT_READY");
  await runtime.reporter.tick();
  expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("export const value = 2;\n");
  expect(f.targets).toHaveLength(1);
  expect(f.targets[0]).toEqual({
    scope: f.scope,
    computerId: "computer",
    projectId: "project",
    workspaceId: "cloud-computer",
    root: f.root,
    bootId: f.options.bootId,
  });
  expect(f.admissionLeases[0]!.signal.aborted).toBe(true);
  expect(f.admissionLeases[0]!.current()).toBe(false);
  expect(f.observerCount()).toBe(0);
  expect(f.uploaded).toHaveLength(0);
  expect(f.heartbeats.at(-1)?.healthy).toBe(true);
  runtime.assertNewWork();
});

test("selected import fails unavailable when the actual scope issuer is absent", async () => {
  const f = await fixture();
  await f.select();
  f.host.acquireMaterializationScope = undefined;
  const runtime = (await createCloudRuntimeAssembly(f.options))!;
  owners.push(runtime);
  await runtime.reporter.tick();
  expect(runtime.workspace.status()).toMatchObject({
    prepared: true,
    healthy: false,
    diagnosticCode: "CLOUD_RUNTIME_WORKSPACE_SETUP_REQUIRED",
  });
  expect(f.downloads()).toBe(0);
  expect(f.uploaded).toHaveLength(0);
  expect(f.observerCount()).toBe(0);
  await expect(readFile(path.join(f.root, "app.ts"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(() => runtime.assertNewWork()).toThrow("NOT_READY");
});

test.each(["policy-ABA", "root-ABA", "deadline", "quiesce", "close"] as const)(
  "held registry scope cannot retain a mutation or admission hold after %s",
  async (reason) => {
    const f = await fixture();
    await f.select();
    let entered!: () => void;
    let resume!: () => void;
    const held = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const released = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const issue = f.host.acquireMaterializationScope!;
    let issuing: ReturnType<typeof issue> | undefined;
    f.host.acquireMaterializationScope = (target, admission) => {
      f.options.workspaces.get.mockImplementationOnce(async (id: string) => {
        entered();
        await released;
        return f.workspaceMap.get(id) ?? null;
      });
      issuing = issue(target, admission);
      return issuing;
    };
    const runtime = (await createCloudRuntimeAssembly(f.options))!;
    owners.push(runtime);
    const tick = runtime.workspace.tick();
    await held;
    expect(f.observerCount()).toBe(2);
    let closing: Promise<void> | undefined;
    try {
      if (reason === "policy-ABA") {
        runtime.admission.setNewWorkAllowed(false);
        runtime.admission.setNewWorkAllowed(true);
      } else if (reason === "root-ABA") {
        const project = f.projectMap.get("project")!;
        await f.options.projects.upsert({
          ...project,
          rootPath: path.join(f.options.home, "other"),
        });
        await f.options.projects.upsert(project);
      } else if (reason === "deadline")
        runtime.admission.setRunDeadline("2026-10-22T12:00:00.000Z");
      else if (reason === "close") closing = runtime.close();
      else {
        const inspect = vi.fn(async () => ({ activeTasks: 0, trustworthy: true }));
        const stop = runtime.admission.quiesce({
          allowActiveTasks: false,
          signal: new AbortController().signal,
          inspect,
          stopActive: async () => {},
          flush: () => runtime.workspace.flush(),
        });
        expect(inspect).toHaveBeenCalledTimes(1);
        await expect(stop).rejects.toThrow();
        expect(runtime.admission.state).toBe("open");
      }
      expect(f.admissionLeases[0]!.signal.aborted).toBe(true);
      expect(f.admissionLeases[0]!.current()).toBe(false);
      expect(f.observerCount()).toBe(0);
      // Completion before releasing the root read proves retirement cannot strand
      // admission drain or teardown behind that outstanding lookup.
      await tick;
      await closing;
      expect(f.downloads()).toBe(0);
      expect(f.uploaded).toHaveLength(0);
      expect(runtime.workspace.status().healthy).toBe(false);
      await expect(readFile(path.join(f.root, "app.ts"))).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      resume();
      await issuing;
      await tick;
      await closing;
    }
    expect(f.observerCount()).toBe(0);
    expect(f.admissionLeases[0]!.current()).toBe(false);
  },
);

test("failed quiesce flush releases admission before a false ACK and can be explicitly retried", async () => {
  const f = await fixture();
  const runtime = (await createCloudRuntimeAssembly(f.options))!;
  owners.push(runtime);
  await runtime.reporter.tick();
  vi.mocked(f.host.flush).mockRejectedValueOnce(new Error("disk unavailable"));
  f.commands([{ id: "stop-one", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111" }]);
  await runtime.reporter.tick();
  expect(runtime.admission.state).toBe("open");
  runtime.assertNewWork();
  f.commands([]);
  await runtime.reporter.tick();
  expect(f.heartbeats.at(-1)?.commandResults).toEqual([
    { id: "stop-one", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111", ok: false },
  ]);
  f.commands([{ id: "stop-two", kind: "quiesce", bootId: "11111111-1111-4111-8111-111111111111" }]);
  await runtime.reporter.tick();
  expect(runtime.admission.state).toBe("quiesced");
  expect(() => runtime.assertNewWork()).toThrow("QUIESCING");
});
test("terminal spawn admission holds the drain until process creation settles", async () => {
  const gate = new CloudRuntimeAdmission();
  gate.setRunDeadline(null);
  let finish!: (value: string) => void;
  const manager = {
    createTerminal: vi.fn(
      async (_name: string) =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    ),
  };
  const dispose = guardCloudTerminalCreation(manager, gate, () => gate.assertNewWork());
  const created = manager.createTerminal("selected");
  let flushed = false;
  const stop = gate.quiesce({
    allowActiveTasks: false,
    signal: new AbortController().signal,
    inspect: async () => ({ activeTasks: 0, trustworthy: true }),
    stopActive: async () => {},
    flush: async () => {
      flushed = true;
    },
  });
  expect(flushed).toBe(false);
  await expect(manager.createTerminal("late")).rejects.toThrow("QUIESCING");
  finish("terminal");
  await created;
  await stop;
  expect(flushed).toBe(true);
  dispose();
});
