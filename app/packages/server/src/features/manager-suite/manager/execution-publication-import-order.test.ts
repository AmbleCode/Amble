import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

// No static Manager/queue import: each case must enter through its actual public owner.
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

async function publicEntries(order: "manager-first" | "queue-first") {
  vi.resetModules();
  if (order === "queue-first") {
    const queue = await import("../../../server/agent/multitask-team/index.js");
    const manager = await import("./index.js");
    return { queue, manager };
  }
  const manager = await import("./index.js");
  const queue = await import("../../../server/agent/multitask-team/index.js");
  return { queue, manager };
}

test.each(["manager-first", "queue-first"] as const)(
  "%s public entries publish valid SQLite contracts and roll back invalid contracts",
  async (order) => {
    const { queue, manager } = await publicEntries(order);
    const { proposal, task, fixtureTime } = await import("./test-fixtures.js");
    const directory = await createTempDir("amble-manager-publication-", { cleanup: "manual" });
    const store = new manager.ManagerStore(path.join(directory, "manager.sqlite"), "host");
    cleanups.push(async () => {
      store.close();
      if (
        path.dirname(directory) !== path.resolve(tmpdir()) ||
        !path.basename(directory).startsWith("amble-manager-publication-")
      )
        throw new Error("Unexpected publication fixture cleanup target");
      await removeTempDir(directory);
    });
    const principal = {
      principalKey: "owner",
      principalId: "actual-approver",
      authorityKey: "current-grant",
      durable: true as const,
    };
    const identity = store.bindResolution(
      store.beginResolution(store.reserveResolution({ kind: "host" }, "owner").record),
      { agentId: "parent", workspaceId: "chats" },
    );
    const approved = proposal();
    const value = {
      ...task(identity.id, "publication-task"),
      proposal: approved,
      state: "queued" as const,
      approved: {
        proposalRevision: approved.revision,
        proposalDigest: approved.digest,
        approvedAt: fixtureTime,
        requestId: "human-approval",
      },
    };
    store.mutateTask(
      { managerId: identity.id, principalKey: "owner", requestId: "seed-approved" },
      { action: "trusted-unit-approval" },
      () => ({
        version: 1,
        principalKey: "owner",
        task: value,
        approvedEnvelope: approved,
        durablePrincipal: principal,
        authorityKey: principal.authorityKey,
      }),
    );
    const step = approved.steps[0];
    const queueTaskId = manager.managerProducerQueueTaskId(value.id, approved.revision, step.id);
    const graph = store.execution.reserve({
      taskId: value.id,
      managerId: identity.id,
      principal,
      proposalRevision: approved.revision,
      proposalDigest: approved.digest,
      role: "producer",
      resultRevision: 0,
      parentId: identity.agentId,
      requestId: "publication-graph",
      steps: [
        {
          queueTaskId,
          specialistId: step.specialistId,
          title: step.title,
          hostId: step.hostId,
          projectId: step.projectId,
          workspaceId: step.workspaceId,
          resource: step.resource,
          objective: step.objective,
          expectedOutputs: step.expectedOutputs,
          completionCriteria: step.completionCriteria,
          dependsOn: [],
          dependencyFailure: step.dependencyFailure,
          state: "prepared",
        },
      ],
    });
    store.execution.associate(graph.id, queueTaskId, {
      availability: "available",
      placement: {
        hostId: step.hostId,
        projectId: step.projectId,
        workspaceId: step.workspaceId,
        agentId: "worker",
        parentAgentId: identity.agentId,
      },
    });
    const contract = queue.QueuedTaskContractSchema.parse({
      id: queueTaskId,
      agentId: "worker",
      objective: step.objective,
      expectedOutputs: step.expectedOutputs,
      completionCriteria: step.completionCriteria,
      dependsOn: [],
      onDependencyFailure: step.dependencyFailure,
      notifyOnFinish: false,
    });
    const associated = store.execution.get(graph.id);
    expect(associated?.steps[0].state).toBe("associated");
    const invalid = { ...contract, objective: "" };
    expect(() => queue.QueuedTaskContractSchema.parse(invalid)).toThrow();
    expect(() => store.execution.publish(graph.id, [invalid], "invalid-batch")).toThrow(
      manager.ManagerError,
    );
    expect(store.execution.get(graph.id)).toEqual(associated);

    const published = store.execution.publish(graph.id, [contract], "valid-batch");
    expect(published.phase).toBe("published");
    expect(published.contracts).toEqual([contract]);
    expect(store.execution.get(graph.id)).toEqual(published);
  },
);
