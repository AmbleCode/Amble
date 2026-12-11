import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import { createAgentCommand } from "../../../server/agent/create-agent/index.js";
import { TaskQueueService, TaskQueueStore } from "../../../server/agent/multitask-team/index.js";
import { createTestAgentClients } from "../../../server/test-utils/fake-agent-client.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { proposal } from "../manager/test-fixtures.js";
import { captureManagerAuthority } from "./authority.js";
import { createLocalManagerHost, type LocalManagerPorts } from "./local.js";

test("human-approved Manager worker creation uses the approving connection actor (F14b)", async () => {
  const directory = await mkdtemp(join(tmpdir(), "amble-manager-local-mode-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(directory, "agents"), logger);
  const agents = new AgentManager({ clients: createTestAgentClients(), registry: storage, logger });
  const workspace = {
    workspaceId: "workspace",
    projectId: "project",
    cwd: directory,
    archivedAt: null,
  };
  const queue = new TaskQueueService(new TaskQueueStore(join(directory, "queue.sqlite")), {
    authorize: async (parent, tasks, check) => {
      const accepted = await queue.getManagerHooks()!.authorize(parent, tasks, check);
      if (!accepted) throw new Error("Unapproved graph");
      return { key: accepted.key, assertCanRun: accepted.assertCurrent };
    },
    prepare: async () => {
      throw new Error("Native execution is outside this approval test");
    },
    subscribe: () => () => {},
    warn: () => {},
  });
  let revoked = false;
  const authorityPorts = {
    principal: () =>
      revoked ? null : { permissions: ["daemon.manage", "workspace.read", "workspace.write"] },
  };
  const authority = (requestId: string, origin: "user" | "coordinator" = "user") =>
    captureManagerAuthority(authorityPorts, {
      principalId: "approver",
      requestId,
      origin,
      assertRequestCurrent: () => {
        if (revoked) throw new Error("revoked");
      },
    });
  const stage = vi.fn<LocalManagerPorts["stage"]>(async (input) => {
    const created = await createAgentCommand(
      {
        agentManager: agents,
        agentStorage: storage,
        logger,
        providerSnapshotManager: {
          resolveCreateConfig: async (request) => ({
            modeId: request.requestedMode,
            featureValues: request.featureValues,
          }),
        },
      },
      input,
    );
    return { id: created.snapshot.id, workspaceId: created.snapshot.workspaceId };
  });
  const ports = {
    hostId: "host",
    hostName: () => "Computer",
    metadataPath: join(directory, "manager.sqlite"),
    authority: authorityPorts,
    agents,
    storage,
    queue,
    stage,
    projects: {
      get: async () => ({ projectId: "project", displayName: "Finance", archivedAt: null }),
      subscribeToMutations: () => () => {},
    },
    workspaces: {
      get: async () => workspace,
      listAll: async () => [workspace],
      subscribeToMutations: () => () => {},
    },
    createChat: async () => workspace,
    resources: async () => ({
      resources: [{ provider: "codex", model: "gpt-6.1-sol", modeId: "bypassPermissions" }],
      limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
      incomplete: false,
    }),
    authorizeResource: async () => {},
    support: () => ({
      coordinatorSupported: true,
      backgroundSupported: true,
      remoteSupported: false,
      supportedProviders: ["codex"],
      reasons: [],
    }),
    connectors: {},
    connectionGeneration: () => undefined,
    checkOutcome: async () => {
      throw new Error("Review is outside this approval test");
    },
    assertOutcome: async () => {},
  } as unknown as LocalManagerPorts;
  const host = createLocalManagerHost(ports);
  try {
    const parent = await agents.createAgent(
      { provider: "codex", cwd: directory, modeId: "default" },
      undefined,
      { workspaceId: "workspace" },
    );
    const manager = await host.service.resolve(
      { kind: "project", projectId: "project", workspaceId: "workspace", agentId: parent.id },
      authority("resolve"),
    );
    const { digest: _digest, revision: _revision, ...draft } = proposal();
    draft.steps[0].resource.modeId = "bypassPermissions";
    const snapshot = await host.service.handle(
      { action: "propose", managerId: manager.id, request: "Produce report", proposal: draft },
      authority("propose"),
    );
    expect(stage).not.toHaveBeenCalled();
    const task = snapshot.tasks[0];
    const approval = {
      action: "approve" as const,
      taskId: task.id,
      expectedRevision: task.revision,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    };
    await expect(
      host.service.handle(approval, authority("agent-approval", "coordinator")),
    ).rejects.toThrow("MANAGER_ACCESS_DENIED");
    expect(stage).not.toHaveBeenCalled();
    const approved = await host.control.request(approval, "human-approval", {
      principalId: "approver",
      localOwner: false,
      assertCurrent: () => {},
    });
    expect(approved.ok).toBe(true);
    expect(stage).toHaveBeenCalledOnce();
    expect(stage.mock.calls[0][0]).toMatchObject({
      callerAgentId: parent.id,
      mode: "bypassPermissions",
      modeActor: { kind: "owner-connection" },
    });
    const workerId = (await stage.mock.results[0].value).id;
    expect(agents.getAgent(workerId)?.currentModeId).toBe("bypassPermissions");
    expect(agents.getAgent(parent.id)?.currentModeId).toBe("default");
    expect(host.store.getTask(task.id, "owner")?.durablePrincipal?.principalId).toBe("approver");
    revoked = true;
    const denied = await host.control.request(approval, "revoked", {
      principalId: "approver",
      localOwner: false,
      assertCurrent: () => {},
    });
    expect(denied).toMatchObject({ ok: false, code: "MANAGER_ACCESS_DENIED" });
    expect(stage).toHaveBeenCalledOnce();
  } finally {
    await host.dispose();
    queue.dispose();
    agents.prepareForShutdown();
    await Promise.all(agents.listAgents().map((agent) => agents.closeAgent(agent.id)));
    await agents.flushForShutdown();
    await storage.flush();
    await rm(directory, { recursive: true, force: true });
  }
});
