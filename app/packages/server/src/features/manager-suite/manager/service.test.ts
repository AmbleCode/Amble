import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ManagerError,
  ManagerStore,
  createManagerService,
  type ManagerAuthority,
  type ManagerServicePorts,
} from "./index.js";
import { fixtureTime, placement, team } from "./test-fixtures.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe("Manager resolution and metadata authority", () => {
  let directory: string;
  let store: ManagerStore;
  let revoked: boolean;
  let ports: ManagerServicePorts;
  const authority = (requestId = "request", principalKey = "owner"): ManagerAuthority => ({
    requestId,
    principalKey,
    assertCurrent: () => {
      if (revoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
    },
    recheck: async () => {
      if (revoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
    },
    assertScope: () => {},
  });
  beforeEach(async () => {
    directory = await createTempDir("amble-manager-service-", { cleanup: "manual" });
    store = new ManagerStore(path.join(directory, "manager.sqlite"), "host", () => fixtureTime);
    revoked = false;
    ports = {
      store,
      assertDeliveryCurrent: (_manager, _tasks, actor) => actor.assertCurrent(),
      resolveProject: vi.fn(async (scope) => ({
        placement: {
          ...placement(scope.agentId),
          workspaceId: scope.workspaceId,
          projectId: scope.projectId,
        },
        availability: "available",
      })),
      allocateHost: vi.fn(async ({ onCreated }) => {
        const anchor = { agentId: "host-manager", workspaceId: "chats" };
        await onCreated(anchor);
        return anchor;
      }),
      inspectManager: vi.fn(async (identity) => ({
        agentId: identity.agentId,
        workspaceId: identity.workspaceId,
        availability: "available",
      })),
      inspectPlacement: vi.fn(async (value) => ({
        placement: value,
        availability: "available",
        conversation: { provider: "codex", nativeId: `native-${value.agentId}` },
      })),
    };
  });
  afterEach(async () => {
    store.close();
    if (
      path.dirname(directory) !== path.resolve(tmpdir()) ||
      !path.basename(directory).startsWith("amble-manager-service-")
    )
      throw new Error("Invalid temporary cleanup target");
    await removeTempDir(directory);
  });

  it("shares one in-flight allocation between two clients", async () => {
    const held = deferred<{ agentId: string; workspaceId: string }>();
    ports.allocateHost = vi.fn(async ({ onCreated }) => {
      const anchor = await held.promise;
      await onCreated(anchor);
      return anchor;
    });
    const service = createManagerService(ports);
    const first = service.resolve({ kind: "host" }, authority("first"));
    const second = service.resolve({ kind: "host" }, authority("second"));
    held.resolve({ agentId: "canonical", workspaceId: "chats" });
    const identities = await Promise.all([first, second]);
    expect(identities[0]).toEqual(identities[1]);
    expect(ports.allocateHost).toHaveBeenCalledTimes(1);
    expect(await service.resolve({ kind: "host" }, authority("third"))).toEqual(identities[0]);
  });

  it("retains current authorized foreign selected metadata and does not discover or persist implicit local sources", async () => {
    const source = {
      id: "selected-annual",
      kind: "local" as const,
      hostId: "foreign-host",
      projectId: "foreign-project",
      workspaceId: "foreign-workspace",
      path: "annual.csv",
      title: "Selected annual",
      format: "csv",
      selectionRevision: 7,
    };
    const foreign = {
      hostId: "foreign-host",
      projectId: "foreign-project",
      workspaceId: "foreign-workspace",
      name: "Foreign research",
      revision: 9,
      description: "Actual foreign Owner context",
      sources: [source],
    };
    const local = {
      hostId: "host",
      projectId: "project",
      workspaceId: "workspace",
      name: "Local",
      revision: 0,
      description: "",
      sources: [],
    };
    ports.projectCatalog = async () => [foreign, local];
    ports.authorizeProjectContext = vi.fn(async () => {});
    const service = createManagerService(ports);
    const identity = await service.resolve({ kind: "host" }, authority());
    const snapshot = await service.snapshot(identity.id, authority("native-catalog"));
    expect(snapshot.projects?.find((context) => context.hostId === "foreign-host")).toEqual(
      foreign,
    );
    expect(snapshot.projects?.find((context) => context.hostId === "host")?.sources).toEqual([]);
    expect(store.getExistingProjectContext(foreign, "owner")).toBeNull();
    expect(store.getExistingProjectContext(local, "owner")).toBeNull();
    expect(ports.authorizeProjectContext).toHaveBeenCalledTimes(2);
  });

  it("keeps project resolution in the exact current chat without host allocation", async () => {
    const service = createManagerService(ports);
    const scope = {
      kind: "project" as const,
      projectId: "project",
      workspaceId: "workspace",
      agentId: "current-chat",
    };
    expect((await service.resolve(scope, authority())).agentId).toBe("current-chat");
    expect(ports.allocateHost).not.toHaveBeenCalled();
  });

  it("denies missing project chats and narrowed global authority before reserving", async () => {
    const service = createManagerService(ports);
    const scope = {
      kind: "project" as const,
      projectId: "project",
      workspaceId: "workspace",
      agentId: "current-chat",
    };
    ports.resolveProject = vi.fn(async () => ({
      placement: placement("current-chat"),
      availability: "missing",
    }));
    await expect(service.resolve(scope, authority())).rejects.toThrow("MANAGER_SCOPE_INVALID");
    expect(store.getResolution(scope)).toBeNull();
    expect(ports.allocateHost).not.toHaveBeenCalled();
    await expect(
      service.resolve(
        { kind: "host" },
        {
          ...authority(),
          assertScope: () => {
            throw new ManagerError("MANAGER_ACCESS_DENIED");
          },
        },
      ),
    ).rejects.toThrow("MANAGER_ACCESS_DENIED");
    expect(store.getResolution({ kind: "host" })).toBeNull();
  });

  it("rechecks project authority after the existing-chat lookup", async () => {
    ports.resolveProject = vi.fn(async (scope) => {
      revoked = true;
      return { placement: placement(scope.agentId), availability: "available" };
    });
    const service = createManagerService(ports);
    const scope = {
      kind: "project" as const,
      projectId: "project",
      workspaceId: "workspace",
      agentId: "current-chat",
    };
    await expect(service.resolve(scope, authority())).rejects.toThrow("MANAGER_ACCESS_DENIED");
    expect(store.getResolution(scope)).toBeNull();
  });

  it("retains the admitted anchor when access retires before its reply", async () => {
    ports.allocateHost = vi.fn(async ({ onCreated }) => {
      await onCreated({ agentId: "existing", workspaceId: "chats" });
      revoked = true;
      return { agentId: "existing", workspaceId: "chats" };
    });
    const service = createManagerService(ports);
    await expect(service.resolve({ kind: "host" }, authority())).rejects.toThrow(
      "MANAGER_ACCESS_DENIED",
    );
    revoked = false;
    expect((await service.resolve({ kind: "host" }, authority("reconnect"))).agentId).toBe(
      "existing",
    );
    expect(ports.allocateHost).toHaveBeenCalledTimes(1);
  });

  it("leaves an uncertain allocation inspectable and never retries creation", async () => {
    ports.allocateHost = vi.fn(async () => {
      throw new Error("Allocation response lost");
    });
    const service = createManagerService(ports);
    await expect(service.resolve({ kind: "host" }, authority())).rejects.toThrow(
      "Allocation response lost",
    );
    expect(store.getResolution({ kind: "host" })?.state).toBe("uncertain");
    await expect(
      createManagerService(ports).resolve({ kind: "host" }, authority("restart")),
    ).rejects.toThrow("MANAGER_EXECUTION_UNCERTAIN");
    expect(ports.allocateHost).toHaveBeenCalledTimes(1);
  });

  it("never replaces a canonical Manager whose conversation is missing", async () => {
    const service = createManagerService(ports);
    const original = await service.resolve({ kind: "host" }, authority());
    ports.inspectManager = vi.fn(async (identity) => ({
      agentId: identity.agentId,
      workspaceId: identity.workspaceId,
      availability: "missing",
    }));
    await expect(service.resolve({ kind: "host" }, authority("retry"))).rejects.toThrow(
      "MANAGER_SCOPE_INVALID",
    );
    expect(store.getResolution({ kind: "host" })?.identity).toEqual(original);
    expect(ports.allocateHost).toHaveBeenCalledTimes(1);
  });

  it("denies a different principal waiting on the same canonical resolution", async () => {
    const service = createManagerService(ports);
    await service.resolve({ kind: "host" }, authority());
    await expect(
      service.resolve({ kind: "host" }, authority("different", "developer")),
    ).rejects.toThrow("MANAGER_ACCESS_DENIED");
    expect(ports.allocateHost).toHaveBeenCalledTimes(1);
  });

  it("shows missing and changed native conversation associations without deleting history", async () => {
    const service = createManagerService(ports);
    const identity = await service.resolve({ kind: "host" }, authority());
    await service.saveTeam(identity.id, team(), undefined, authority("team"));
    ports.inspectPlacement = vi.fn(async (value) => ({
      placement: value,
      availability: "missing",
    }));
    const missing = await service.snapshot(identity.id, authority("missing"));
    expect(missing.teams[0].members[0].placements[0].availability).toBe("missing");
    ports.inspectPlacement = vi.fn(async (value) => ({
      placement: value,
      availability: "available",
      conversation: { provider: "codex", nativeId: "replacement" },
    }));
    const changed = await service.snapshot(identity.id, authority("changed"));
    expect(changed.teams[0].members[0].placements[0].availability).toBe("changed");
    expect(store.getTeam("team", "owner")?.members[0].placements[0].agentId).toBe("worker-team");
    expect(changed.support.coordinatorSupported).toBe(false);
    expect(changed.nextCursor).toBeNull();
    expect(JSON.stringify(changed)).not.toContain("native-worker-team");
  });

  it("rejects forged placement and authority retiring during team inspection", async () => {
    const service = createManagerService(ports);
    const identity = await service.resolve({ kind: "host" }, authority());
    ports.inspectPlacement = vi.fn(async (value) => ({
      placement: { ...value, parentAgentId: "different" },
      availability: "available",
    }));
    await expect(
      service.saveTeam(identity.id, team(), undefined, authority("forged")),
    ).rejects.toThrow("MANAGER_SCOPE_INVALID");
    expect(store.getTeam("team", "owner")).toBeNull();
    ports.inspectPlacement = vi.fn(async (value) => {
      revoked = true;
      return { placement: value, availability: "available" };
    });
    await expect(
      service.saveTeam(identity.id, team(), undefined, authority("revoked")),
    ).rejects.toThrow("MANAGER_ACCESS_DENIED");
    expect(store.getTeam("team", "owner")).toBeNull();
  });

  it("marks unavailable native identity unknown and exposes no private history", async () => {
    const service = createManagerService(ports);
    const identity = await service.resolve({ kind: "host" }, authority());
    await service.saveTeam(identity.id, team(), undefined, authority("team"));
    ports.inspectPlacement = vi.fn(async (value) => ({
      placement: value,
      availability: "available",
    }));
    const snapshot = await service.snapshot(identity.id, authority("snapshot"));
    expect(snapshot.teams[0].members[0].placements[0].availability).toBe("unknown");
    expect(JSON.stringify(snapshot)).not.toContain("native-worker-team");
  });

  it("prevents project Manager from admitting a conversation outside its project", async () => {
    const service = createManagerService(ports);
    const identity = await service.resolve(
      { kind: "project", projectId: "project", workspaceId: "workspace", agentId: "current-chat" },
      authority(),
    );
    const edit = team();
    edit.members[0].placements[0].projectId = "another-project";
    await expect(
      service.saveTeam(identity.id, edit, undefined, authority("escape")),
    ).rejects.toThrow("MANAGER_SCOPE_INVALID");
    expect(ports.inspectPlacement).not.toHaveBeenCalled();
  });

  it("does not label a stale snapshot with a newer metadata revision", async () => {
    const service = createManagerService(ports);
    const identity = await service.resolve({ kind: "host" }, authority());
    await service.saveTeam(identity.id, team(), undefined, authority("team"));
    let edited = false;
    ports.inspectPlacement = vi.fn(async (value) => {
      if (!edited) {
        edited = true;
        store.saveTeam({
          managerId: identity.id,
          principalKey: "owner",
          requestId: "edit",
          expectedRevision: 0,
          team: { ...team(), name: "Updated while reading" },
        });
      }
      return {
        placement: value,
        availability: "available",
        conversation: { provider: "codex", nativeId: `native-${value.agentId}` },
      };
    });
    await expect(service.snapshot(identity.id, authority("snapshot"))).rejects.toThrow(
      "MANAGER_REVISION_CONFLICT",
    );
  });

  it("rechecks delivery authority after the final asynchronous placement read", async () => {
    const service = createManagerService(ports);
    const identity = await service.resolve({ kind: "host" }, authority());
    await service.saveTeam(identity.id, team(), undefined, authority("team"));
    ports.inspectPlacement = vi.fn(async (value) => {
      revoked = true;
      return { placement: value, availability: "available" };
    });
    await expect(service.snapshot(identity.id, authority("snapshot"))).rejects.toThrow(
      "MANAGER_ACCESS_DENIED",
    );
  });

  it("rollover associates an existing successor without changing original parentage", async () => {
    const service = createManagerService(ports);
    const identity = await service.resolve({ kind: "host" }, authority());
    await service.saveTeam(identity.id, team(), undefined, authority("team"));
    const original = team().members[0].placements[0];
    const result = await service.rollover(
      identity.id,
      "team",
      "specialist-team",
      0,
      { ...placement("successor"), predecessorAgentId: original.agentId },
      authority("rollover"),
    );
    expect(result.members[0].placements[0]).toEqual(original);
    expect(result.members[0].placements[1].predecessorAgentId).toBe(original.agentId);
    expect(ports.allocateHost).toHaveBeenCalledTimes(1);
  });
});
