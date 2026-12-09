import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { TaskQueueService, TaskQueueStore } from "../../../server/agent/multitask-team/index.js";
import type { PersistedWorkspaceRecord } from "../../../server/workspace-registry.js";
import { captureManagerAuthority } from "./authority.js";
import { createLocalManagerHost, type LocalManagerPorts } from "./local.js";

type Workspace = Pick<
  PersistedWorkspaceRecord,
  "workspaceId" | "projectId" | "cwd" | "archivedAt" | "updatedAt"
>;

function setup() {
  const workspaces = new Map<string, Workspace>();
  const projects = new Map<string, { projectId: string; displayName: string; archivedAt: null }>();
  type Listener = (mutation: { workspaceId: string; projectId: string }) => void;
  const workspaceListeners = new Set<Listener>();
  const projectListeners = new Set<Listener>();
  const list = vi.fn(async () => [...workspaces.values()]);
  const get = vi.fn(async (id: string) => workspaces.get(id) ?? null);
  const resources = vi.fn(async () => ({
    resources: [],
    limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
    incomplete: false,
  }));
  let permissions: string[] | null = ["daemon.manage", "workspace.read", "workspace.write"];
  const authorityPorts = { principal: () => (permissions ? { permissions } : null) };
  const add = (id: string, cwd: string, updatedAt: string, projectId = "project") => {
    workspaces.set(id, { workspaceId: id, projectId, cwd, archivedAt: null, updatedAt });
    if (!projects.has(projectId))
      projects.set(projectId, { projectId, displayName: "Finance", archivedAt: null });
  };
  const notify = () => {
    for (const listener of [...workspaceListeners, ...projectListeners])
      listener({ workspaceId: "w", projectId: "p" });
  };
  return {
    workspaces,
    list,
    get,
    resources,
    add,
    notify,
    revoke: () => {
      permissions = null;
    },
    authority: (requestId = "request") =>
      captureManagerAuthority(authorityPorts, { requestId, localOwner: true, origin: "user" }),
    peerAuthority: (requestId = "peer") =>
      captureManagerAuthority(authorityPorts, {
        requestId,
        principalId: "owner-device",
        origin: "user",
      }),
    ports: (directory: string, queue: TaskQueueService) =>
      ({
        hostId: "host",
        hostName: () => "Computer",
        metadataPath: join(directory, "manager.sqlite"),
        authority: authorityPorts,
        agents: {},
        storage: {},
        queue,
        stage: async () => {
          throw new Error("unused");
        },
        projects: {
          get: async (id: string) => projects.get(id) ?? null,
          subscribeToMutations: (listener: Listener) => {
            projectListeners.add(listener);
            return () => projectListeners.delete(listener);
          },
        },
        workspaces: {
          get,
          listAll: list,
          subscribeToMutations: (listener: Listener) => {
            workspaceListeners.add(listener);
            return () => workspaceListeners.delete(listener);
          },
        },
        createChat: async () => {
          throw new Error("unused");
        },
        resources,
        authorizeResource: async () => {},
        support: () => ({}),
        connectors: {},
        connectionGeneration: () => undefined,
        checkOutcome: async () => {
          throw new Error("unused");
        },
        assertOutcome: async () => {},
      }) as unknown as LocalManagerPorts,
    listenerCount: () => workspaceListeners.size + projectListeners.size,
  };
}

describe("native Manager catalogue (perf)", () => {
  const cleanup: Array<() => Promise<void>> = [];
  afterEach(async () => {
    for (const fn of cleanup.splice(0).toReversed()) await fn();
  });

  async function host() {
    const directory = await mkdtemp(join(tmpdir(), "amble-manager-catalogue-"));
    const queue = new TaskQueueService(new TaskQueueStore(join(directory, "queue.sqlite")), {
      authorize: async () => {
        throw new Error("unused");
      },
      prepare: async () => {
        throw new Error("unused");
      },
      subscribe: () => () => {},
      warn: () => {},
    });
    const fixture = setup();
    const local = createLocalManagerHost(fixture.ports(directory, queue));
    cleanup.push(async () => {
      await local.dispose();
      queue.dispose();
      await rm(directory, { recursive: true, force: true });
    });
    return { local, fixture };
  }

  test("walks the registry once per generation and serves later polls from cache", async () => {
    const { local, fixture } = await host();
    fixture.add("w1", "/work/a", "2026-01-01T00:00:00.000Z");
    fixture.add("w2", "/work/b", "2026-01-01T00:00:00.000Z", "project-b");
    const first = await local.nativeCatalogue("pin", fixture.authority("one"));
    expect(first.projects.map((project) => project.workspaceId)).toEqual(["w1", "w2"]);
    expect(fixture.list).toHaveBeenCalledTimes(1);
    const second = await local.nativeCatalogue("pin", fixture.authority("two"));
    expect(second.projects).toEqual(first.projects);
    expect(fixture.list).toHaveBeenCalledTimes(1);
    // Resources and the clock are never cached.
    expect(fixture.resources).toHaveBeenCalledTimes(2);
  });

  test("skips archived records and collapses duplicate folders to the newest record", async () => {
    const { local, fixture } = await host();
    fixture.add("old", "C:\\Work\\Repo", "2026-01-01T00:00:00.000Z");
    fixture.add("new", "c:/work/repo/", "2026-03-01T00:00:00.000Z");
    fixture.add("mid", "C:\\Work\\Repo", "2026-02-01T00:00:00.000Z");
    fixture.add("other", "C:\\Work\\Other", "2026-01-01T00:00:00.000Z");
    fixture.add("gone", "C:\\Work\\Gone", "2026-01-01T00:00:00.000Z");
    fixture.workspaces.get("gone")!.archivedAt = "2026-04-01T00:00:00.000Z";
    const catalogue = await local.nativeCatalogue("pin", fixture.authority());
    expect(catalogue.projects.map((project) => project.workspaceId).sort()).toEqual([
      "new",
      "other",
    ]);
    // Archived records are not even looked up one by one.
    expect(fixture.get.mock.calls.map(([id]) => id)).not.toContain("gone");
  });

  test("a registry mutation recomputes the catalogue", async () => {
    const { local, fixture } = await host();
    fixture.add("w1", "/work/a", "2026-01-01T00:00:00.000Z");
    await local.nativeCatalogue("pin", fixture.authority());
    fixture.add("w2", "/work/b", "2026-01-01T00:00:00.000Z", "project-b");
    fixture.notify();
    const next = await local.nativeCatalogue("pin", fixture.authority());
    expect(next.projects.map((project) => project.workspaceId)).toEqual(["w1", "w2"]);
    expect(fixture.list).toHaveBeenCalledTimes(2);
  });

  test("a mutation that committed before its listener ran is still never served stale", async () => {
    const { local, fixture } = await host();
    fixture.add("w1", "/work/a", "2026-01-01T00:00:00.000Z");
    fixture.add("w2", "/work/b", "2026-01-01T00:00:00.000Z", "project-b");
    await local.nativeCatalogue("pin", fixture.authority());
    fixture.workspaces.get("w2")!.archivedAt = "2026-04-01T00:00:00.000Z"; // no notify yet
    const next = await local.nativeCatalogue("pin", fixture.authority());
    expect(next.projects.map((project) => project.workspaceId)).toEqual(["w1"]);
    expect(fixture.list).toHaveBeenCalledTimes(2);
  });

  test("concurrent polls share one registry walk", async () => {
    const { local, fixture } = await host();
    fixture.add("w1", "/work/a", "2026-01-01T00:00:00.000Z");
    await Promise.all([
      local.nativeCatalogue("pin", fixture.authority("a")),
      local.nativeCatalogue("pin", fixture.authority("b")),
      local.nativeCatalogue("pin", fixture.authority("c")),
    ]);
    expect(fixture.list).toHaveBeenCalledTimes(1);
  });

  test("a failed walk is not cached", async () => {
    const { local, fixture } = await host();
    fixture.add("w1", "/work/a", "2026-01-01T00:00:00.000Z");
    fixture.list.mockRejectedValueOnce(new Error("registry unreadable"));
    await expect(local.nativeCatalogue("pin", fixture.authority())).rejects.toThrow(
      "registry unreadable",
    );
    const next = await local.nativeCatalogue("pin", fixture.authority());
    expect(next.projects).toHaveLength(1);
  });

  test("authority is checked on every request, including cache hits", async () => {
    const { local, fixture } = await host();
    fixture.add("w1", "/work/a", "2026-01-01T00:00:00.000Z");
    const authority = fixture.peerAuthority();
    await local.nativeCatalogue("pin", authority);
    fixture.revoke();
    await expect(local.nativeCatalogue("pin", authority)).rejects.toThrow("MANAGER_ACCESS_DENIED");
    expect(() => fixture.peerAuthority()).toThrow("MANAGER_ACCESS_DENIED");
  });

  test("dispose stops listening for registry mutations", async () => {
    const { local, fixture } = await host();
    expect(fixture.listenerCount()).toBeGreaterThan(0);
    await local.dispose();
    expect(fixture.listenerCount()).toBe(0);
  });
});
