import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type {
  WorkspaceDescriptorPayload,
  WorkspaceProjectDescriptorPayload,
} from "@getpaseo/protocol/messages";
import { DirectorySync } from "@/runtime/directory-sync";
import { ReplicaCache } from "@/runtime/replica-cache";
import {
  createSqliteReplicaRowStore,
  type ReplicaSqliteConnection,
  type SqliteValue,
} from "@/runtime/replica-cache/row-store-sqlite";
import { subscriptionFixture } from "@/runtime/subscription-fixture";
import {
  normalizeProjectDescriptor,
  normalizeWorkspaceDescriptor,
  useSessionStore,
} from "@/stores/session-store";
import { selectWorkspaceStructure } from "@/stores/session-store-hooks/selectors";
import { trustedDirectoryCheckpoint } from "./index";

const GENERATION = "host-generation";
const PROJECT: WorkspaceProjectDescriptorPayload = {
  projectId: "project-studio",
  projectDisplayName: "Studio",
  projectRootPath: "/Users/owner/Studio",
  projectKind: "git",
};
const WORKSPACE: WorkspaceDescriptorPayload = {
  id: "workspace-main",
  projectId: PROJECT.projectId,
  projectDisplayName: PROJECT.projectDisplayName,
  projectRootPath: PROJECT.projectRootPath,
  workspaceDirectory: PROJECT.projectRootPath,
  projectKind: "git",
  workspaceKind: "local_checkout",
  name: "main",
  status: "done",
  statusEnteredAt: null,
  activityAt: null,
  archivingAt: null,
  diffStat: null,
  scripts: [],
};

interface SyncRequest {
  sync?: { generation?: string; afterSeq?: number };
}

/** A running host: a saved cursor from its own generation is answered with "no changes". */
class RunningHost {
  readonly projectRequests: SyncRequest[] = [];

  private reply<T>(request: SyncRequest | undefined, headSeq: number, entries: T[]) {
    const resumes = request?.sync?.generation === GENERATION;
    return {
      entries: resumes ? [] : entries,
      sync: {
        generation: GENERATION,
        headSeq,
        mode: resumes ? ("changes" as const) : ("snapshot" as const),
        removals: [],
      },
    };
  }

  supportsBackgroundWorkspaces() {
    return true;
  }
  getLastServerInfoMessage() {
    return null;
  }
  async listProjects(request?: SyncRequest) {
    this.projectRequests.push(request ?? {});
    const { entries, sync } = this.reply(request, 5, [PROJECT]);
    return { requestId: "projects", projects: entries, sync };
  }
  async fetchWorkspaces(request?: SyncRequest) {
    const { entries, sync } = this.reply(request, 9, [WORKSPACE]);
    return {
      requestId: "workspaces",
      entries,
      emptyProjects: [],
      pageInfo: { hasMore: false, nextCursor: null, prevCursor: null },
      sync,
    };
  }
  async fetchAgents() {
    return {
      requestId: "agents",
      entries: [],
      pageInfo: { hasMore: false, nextCursor: null, prevCursor: null },
    };
  }
  observeWorkspaces(request: SyncRequest) {
    return subscriptionFixture(this.fetchWorkspaces(request), () => () => undefined);
  }
  observeAgents() {
    return subscriptionFixture(this.fetchAgents(), () => () => undefined);
  }
  observeEvents(events: readonly string[]) {
    return subscriptionFixture(Promise.resolve({ events }), () => () => undefined);
  }
  on() {
    return () => undefined;
  }
  subscribeRawMessages() {
    return () => undefined;
  }
}

function createSqliteCache() {
  const database = new DatabaseSync(":memory:");
  const connection: ReplicaSqliteConnection = {
    async exec(sql) {
      database.exec(sql);
    },
    async run(sql, params = []) {
      database.prepare(sql).run(...params);
    },
    async all<Row>(sql: string, params: readonly SqliteValue[] = []) {
      return database.prepare(sql).all(...params) as Row[];
    },
    async transaction(operation) {
      database.exec("BEGIN IMMEDIATE");
      try {
        await operation(connection);
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const storage = createSqliteReplicaRowStore({ open: async () => connection }, 1);
  return {
    database,
    storage,
    open: () => new ReplicaCache(storage, { clearLegacyCache: async () => {} }),
  };
}

const serverIds = new Set<string>();

afterEach(() => {
  for (const serverId of serverIds) useSessionStore.getState().clearSession(serverId);
  serverIds.clear();
});

async function startApp(serverId: string, cache: ReplicaCache, host: RunningHost) {
  serverIds.add(serverId);
  cache.setHosts([serverId]);
  const directory = new DirectorySync(
    serverId,
    {
      onAgentStoppedRunning: () => undefined,
      markAgentLoading: () => undefined,
      markAgentReady: () => undefined,
      markAgentError: () => undefined,
    },
    cache,
  );
  const store = useSessionStore.getState();
  store.initializeSession(serverId, host as unknown as DaemonClient, 1);
  store.updateSessionServerInfo(serverId, {
    serverId,
    hostname: null,
    version: "test",
    features: { workspaceMultiplicity: true, directorySync: true, projectList: true },
  });
  directory.connectionChanged({
    client: host as unknown as DaemonClient,
    status: "online",
    source: { clientGeneration: 1, connectionEpoch: 1 },
  });
  directory.setDemand({}, true);
  await directory.refreshDemand();
  await cache.flush();
  return directory;
}

function sidebarWorkspaceKeys(serverId: string): string[] {
  return selectWorkspaceStructure(useSessionStore.getState(), [serverId]).projects.flatMap(
    (project) => project.workspaceKeys,
  );
}

describe("trustedDirectoryCheckpoint", () => {
  const checkpoint = { projects: { generation: "g", afterSeq: 4 } };
  const workspace = normalizeWorkspaceDescriptor(WORKSPACE);
  const project = normalizeProjectDescriptor(PROJECT);

  it("keeps the cursors of a complete saved directory", () => {
    expect(
      trustedDirectoryCheckpoint({
        workspaces: new Map([[workspace.id, workspace]]),
        projects: new Map([[project.projectId, project]]),
        checkpoint,
      }),
    ).toBe(checkpoint);
  });

  it("drops the cursors when a saved workspace's project row is missing", () => {
    expect(
      trustedDirectoryCheckpoint({
        workspaces: new Map([[workspace.id, workspace]]),
        projects: new Map(),
        checkpoint,
      }),
    ).toBeUndefined();
  });

  it("drops the cursors when no saved row is left behind them", () => {
    expect(
      trustedDirectoryCheckpoint({ workspaces: new Map(), projects: new Map(), checkpoint }),
    ).toBeUndefined();
  });

  it("has nothing to trust without a checkpoint", () => {
    expect(
      trustedDirectoryCheckpoint({ workspaces: new Map(), projects: new Map() }),
    ).toBeUndefined();
  });
});

describe("restarting over a saved checkpoint whose project rows are missing", () => {
  it("lists the running host's workspaces again and repairs the saved directory", async () => {
    const serverId = "owner-lan-computer";
    const { database, storage, open } = createSqliteCache();
    const host = new RunningHost();

    const first = await startApp(serverId, open(), host);
    expect(sidebarWorkspaceKeys(serverId)).toEqual([`${serverId}:${WORKSPACE.id}`]);
    first.dispose();
    useSessionStore.getState().clearSession(serverId);

    // The state found on the installed desktop: checkpoint and workspace rows, no project rows.
    await storage.apply({
      upserts: [],
      deletes: [{ serverId, kind: "project", id: PROJECT.projectId }],
    });

    const restarted = await startApp(serverId, open(), host);

    expect(sidebarWorkspaceKeys(serverId)).toEqual([`${serverId}:${WORKSPACE.id}`]);
    expect(host.projectRequests.at(-1)?.sync?.generation).toBeUndefined();
    const reader = open();
    reader.setHosts([serverId]);
    const saved = await reader.readDirectory(serverId);
    expect([...saved.projects.keys()]).toEqual([PROJECT.projectId]);
    restarted.dispose();
    database.close();
  });
});
