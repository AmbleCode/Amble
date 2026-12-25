// RECEIVING-ONLY PROPOSAL: execute after matching MTC-01 owner delta and existing
// receiving assertAdmissionCurrent hook. Never patch Original manager/SDK for it.
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { AgentManager } from "../agent-manager.js";
import { AgentStorage } from "../agent-storage.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
} from "../../workspace-registry.js";
import { ensureUnarchivedAgentLoaded } from "../agent-loading.js";
import { createTestAgentClient } from "../../test-utils/fake-agent-client.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  AgentRestartRecovery,
  createRestartRecoveryAuthorization,
  createRestartRecoveryContinuation,
  type RestartRecoveryGuard,
  RESTART_RECOVERY_PROMPT,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test.each(["unchanged", "retarget", "workspace-archive", "project-archive"])(
  "actual receiving manager final admission rejects %s drift or starts unchanged exactly once",
  async (mutation) => {
    const root = await createTempDir("amble-restart-receiving-", { cleanup: "manual" });
    const a = path.join(root, "a");
    await mkdir(a);
    const logger = createTestLogger();
    const projects = new FileBackedProjectRegistry(path.join(root, "projects.json"), logger);
    const workspaces = new FileBackedWorkspaceRegistry(path.join(root, "workspaces.json"), logger);
    const storage = new AgentStorage(path.join(root, "agents"), logger);
    const nativeStarts = vi.fn();
    const client = createTestAgentClient("codex", { onStartTurn: () => nativeStarts() });
    const manager = new AgentManager({ registry: storage, clients: { codex: client }, logger });
    const reached = deferred();
    const release = deferred();
    let held = false;
    let flow: Promise<void> | undefined;
    let recovery: AgentRestartRecovery | undefined;
    let agentId: string | undefined;
    onTestFinished(async () => {
      recovery?.stop();
      release.resolve();
      await flow;
      manager.prepareForShutdown();
      if (agentId) await manager.closeAgent(agentId).catch(() => {});
      await manager.flushForShutdown();
      const absolute = path.resolve(root);
      if (
        absolute !== root ||
        !absolute.startsWith(path.resolve(tmpdir()) + path.sep) ||
        !path.basename(absolute).startsWith("amble-restart-receiving-")
      )
        throw new Error("Receiving fixture cleanup boundary changed");
      await removeTempDir(absolute);
    });
    const timestamp = new Date().toISOString();
    for (const projectId of ["project-a", "project-b"])
      await projects.upsert(
        createPersistedProjectRecord({
          projectId,
          rootPath: a,
          kind: "non_git",
          displayName: projectId,
          createdAt: timestamp,
          updatedAt: timestamp,
        }),
      );
    await workspaces.upsert(
      createPersistedWorkspaceRecord({
        workspaceId: "workspace",
        projectId: "project-a",
        cwd: a,
        kind: "directory",
        displayName: "Workspace",
        createdAt: timestamp,
        updatedAt: timestamp,
      }),
    );
    const agent = await manager.createAgent(
      { provider: "codex", cwd: a, modeId: "full-access" },
      undefined,
      {
        workspaceId: "workspace",
        owner: { kind: "device", principalId: "developer" },
      },
    );
    agentId = agent.id;
    await manager.flush();
    const saved = await storage.get(agent.id);
    if (!saved) throw new Error("Missing receiving fixture record");
    await storage.upsert({
      ...saved,
      lastStatus: "closed",
      restartRecovery: { turnId: "interrupted" },
    });
    expect(nativeStarts).not.toHaveBeenCalled();
    const authorize = createRestartRecoveryAuthorization({
      getAgent: (id) => manager.getAgent(id),
      authority: {
        projects,
        workspaces,
        // Old/new grants, cwd and project-root paths intentionally remain valid.
        principal: () => ({
          permissions: ["workspace.write"],
          developer: { projectIds: ["project-a", "project-b"] },
        }),
        allowsModel: () => true,
        isRemoteProvider: () => false,
      },
    });
    recovery = new AgentRestartRecovery({
      enabled: () => true,
      claim: (id) => storage.claimRestartRecovery(id),
      abandon: (id) => storage.dropRestartRecovery(id),
      list: () => storage.listAll(),
      get: (id) => storage.get(id),
      isRunning: (id) => manager.hasInFlightRun(id),
      prompt: () => RESTART_RECOVERY_PROMPT,
      restore: async (id, initializationAdmission) => {
        await ensureUnarchivedAgentLoaded(id, {
          agentManager: manager,
          agentStorage: storage,
          logger,
          initializationAdmission,
        });
      },
      authorize: async (record) => {
        const guard = await authorize(record);
        const controlled: RestartRecoveryGuard = Object.assign(() => guard(), {
          placement: guard.placement,
          assertInitializationPlacement: (
            candidate: Parameters<RestartRecoveryGuard["assertInitializationPlacement"]>[0],
          ) => guard.assertInitializationPlacement(candidate),
          assertInitializationCurrent: (
            candidate: Parameters<RestartRecoveryGuard["assertInitializationCurrent"]>[0],
          ) => guard.assertInitializationCurrent(candidate),
          assertExecutionPlacement: async () => {
            // This state comes from the REAL manager's pending run, not a mock
            // continuation stage. The post-restore check occurs while it is idle.
            if (!held && manager.hasInFlightRun(agent.id)) {
              held = true;
              reached.resolve();
              await release.promise;
            }
            await guard.assertExecutionPlacement();
          },
        });
        return Object.freeze(controlled);
      },
      continue: createRestartRecoveryContinuation({
        getRecord: (id) => storage.get(id),
        manager,
        warn: () => {},
      }),
      failed: async () => {},
      warn: () => {},
    });
    flow = recovery.start();
    await vi.waitFor(() => expect(held).toBe(true), { timeout: 5000 });
    await reached.promise;
    expect(nativeStarts).not.toHaveBeenCalled();
    expect(manager.hasInFlightRun(agent.id)).toBe(true);
    if (mutation !== "unchanged") {
      const workspace = await workspaces.get("workspace");
      if (!workspace) throw new Error("Missing registered receiving workspace");
      if (mutation === "retarget")
        await workspaces.upsert({ ...workspace, projectId: "project-b" });
      if (mutation === "workspace-archive")
        await workspaces.upsert({ ...workspace, archivedAt: timestamp });
      if (mutation === "project-archive") {
        const project = await projects.get("project-a");
        if (!project) throw new Error("Missing registered receiving project");
        await projects.upsert({ ...project, archivedAt: timestamp });
      }
    }
    release.resolve();
    await flow;
    expect(nativeStarts).toHaveBeenCalledTimes(mutation === "unchanged" ? 1 : 0);
    await manager.flush();
  },
  15000,
);
