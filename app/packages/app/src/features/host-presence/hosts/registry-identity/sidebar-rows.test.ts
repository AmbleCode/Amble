import { describe, expect, it } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { defaultHostAppearance } from "@/hosts/appearance";
import { buildSidebarWorkspacePlacementModel } from "@/hooks/sidebar-workspaces-view-model";
import { HostRuntimeStore, type HostRuntimeStorage } from "@/runtime/host-runtime";
import type { ProjectDescriptor, WorkspaceDescriptor } from "@/stores/session-store";
import { selectWorkspaceStructure } from "@/stores/session-store-hooks/selectors";
import type { HostProfile } from "@/types/host-connection";

const SERVER_ID = "srv_saved_three_times";

/** One of the entries an affected build appended for the same computer. */
function savedEntry(label: string, endpoint: string, createdAt: string): HostProfile {
  const id = `direct:${endpoint}`;
  return {
    serverId: SERVER_ID,
    label,
    appearance: defaultHostAppearance(),
    lifecycle: {},
    connections: [{ id, type: "directTcp", endpoint }],
    preferredConnectionId: id,
    createdAt,
    updatedAt: createdAt,
  };
}

function memoryStorage(entries: Record<string, string>): HostRuntimeStorage {
  const values = new Map(Object.entries(entries));
  return {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      values.set(key, value);
    },
    removeItem: async (key) => {
      values.delete(key);
    },
  };
}

function workspace(id: string, name: string): WorkspaceDescriptor {
  return {
    id,
    name,
    projectId: "project",
    projectDisplayName: "Project",
    projectRootPath: "/repo",
    workspaceDirectory: `/worktrees/${id}`,
    projectKind: "git",
    workspaceKind: "worktree",
    status: "done",
    statusEnteredAt: null,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
  };
}

const project: ProjectDescriptor = {
  projectId: "project",
  projectKey: "project",
  projectDisplayName: "Project",
  projectCustomName: null,
  projectRootPath: "/repo",
  projectKind: "git",
};

describe("sidebar rows for a computer saved more than once", () => {
  it("lists each of its workspaces once after the saved list loads", async () => {
    const store = new HostRuntimeStore({
      storage: memoryStorage({
        "@paseo:daemon-registry": JSON.stringify([
          savedEntry("Studio PC", "lan-a:6767", "2026-01-01T00:00:00.000Z"),
          savedEntry(SERVER_ID, "lan-b:6767", "2026-01-02T00:00:00.000Z"),
          savedEntry(SERVER_ID, "lan-c:6767", "2026-01-03T00:00:00.000Z"),
        ]),
        "@paseo:e2e": "1",
      }),
      deps: {
        createClient: () => {
          throw new Error("no client is needed to build the list");
        },
        connectToDaemon: async (): Promise<{
          client: DaemonClient;
          serverId: string;
          hostname: string | null;
        }> => {
          throw new Error("offline");
        },
        getClientId: async () => "cid_sidebar_rows",
      },
      revokePushNotifications: async () => undefined,
    });
    await store.boot();
    try {
      // The sidebar takes one server id per saved computer, in order (useSidebarWorkspacesList).
      const serverIds = store.getHosts().map((host) => host.serverId);
      const structure = selectWorkspaceStructure(
        {
          sessions: {
            [SERVER_ID]: {
              workspaces: new Map([
                ["wks_intake", workspace("wks_intake", "Weekly intake")],
                ["wks_reader", workspace("wks_reader", "Archive reader")],
              ]),
              projects: new Map([[project.projectId, project]]),
            },
          },
        } as unknown as Parameters<typeof selectWorkspaceStructure>[0],
        serverIds,
      );
      const rows = buildSidebarWorkspacePlacementModel({
        projects: structure.projects,
        unownedWorkspaceKeys: structure.unownedWorkspaceKeys,
        serverIds,
      }).workspaces;

      expect(rows.map((row) => row.workspaceKey)).toEqual([
        `${SERVER_ID}:wks_reader`,
        `${SERVER_ID}:wks_intake`,
      ]);
    } finally {
      store.syncHosts([]);
    }
  });
});
