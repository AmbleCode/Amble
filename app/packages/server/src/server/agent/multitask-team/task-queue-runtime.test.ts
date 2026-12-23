import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { AgentManager } from "../agent-manager.js";
import { AgentStorage } from "../agent-storage.js";
import { AgentTimeline } from "../timeline/index.js";
import { createTestAgentClient } from "../../test-utils/fake-agent-client.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
} from "../../workspace-registry.js";
import { createTaskQueueRuntime } from "./task-queue-runtime.js";
import { teamAssignmentDigest } from "./assignments.js";
import type {
  ManagerExecutionWitness,
  ManagerExecutionFailureReceipt,
} from "../../../features/manager-suite/manager/native-evidence/index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function assertContextPrompt(
  agents: AgentManager,
  agentId: string,
  witness: ManagerExecutionWitness,
) {
  const canonical = await agents.readCommittedTimeline(agentId);
  const user = canonical.rows.find(
    (row) => row.item.type === "user_message" && row.item.clientMessageId === witness.messageId,
  );
  expect(user?.item.type).toBe("user_message");
  if (user?.item.type === "user_message")
    expect(user.item.text).toContain(
      'Approved dependency observations:\n[{"stepId":"prior","status":"failed"}]',
    );
}

test.each([
  "unrelated-A",
  "native-context",
  "native-context-revoked",
  "selected-B",
  "native-failed",
  "native-failed-revoked",
  "native-failed-after-journal-revoked",
  "native-canceled",
  "native-generic-exception",
  "native-failed-no-hook",
])("real Manager queue run and committed witness fence %s registry removal", async (mutation) => {
  const directory = await createTempDir("amble-manager-queue-runtime-", { cleanup: "manual" });
  const logger = createTestLogger();
  const storage = new AgentStorage(path.join(directory, "agents"), logger);
  const projects = new FileBackedProjectRegistry(path.join(directory, "projects.json"), logger);
  const workspaces = new FileBackedWorkspaceRegistry(
    path.join(directory, "workspaces.json"),
    logger,
  );
  const timeline = new AgentTimeline();
  const started = deferred();
  const release = deferred();
  const failureReached = deferred();
  let revoked = false;
  let dispatchedPrincipal: string | undefined;
  const nativeStarts = vi.fn();
  const client = createTestAgentClient("codex", {
    onStartTurn: () => {
      nativeStarts();
      started.resolve();
      if (mutation === "native-generic-exception")
        throw new Error("fixture start boundary exception");
    },
    beforeTurnComplete: async () => {
      // The restart-recovery record reaches storage asynchronously; wait for it instead of sampling once.
      for (let attempt = 0; attempt < 300 && dispatchedPrincipal === undefined; attempt += 1) {
        dispatchedPrincipal = (await storage.get(ids.at(-1)!))?.restartRecovery?.principalId;
        if (dispatchedPrincipal === undefined)
          await new Promise((resolve) => setTimeout(resolve, 10));
      }
      await release.promise;
    },
  });
  const agents = new AgentManager({
    registry: storage,
    clients: { codex: client },
    timeline,
    logger,
  });
  const ids: string[] = [];
  let queue: ReturnType<typeof createTaskQueueRuntime>;
  const witnesses: ManagerExecutionWitness[] = [];
  const failures: ManagerExecutionFailureReceipt[] = [];
  const contextPrepared = vi.fn();
  const allIdle = () => ids.every((id) => !agents.hasInFlightRun(id));
  onTestFinished(async () => {
    release.resolve();
    queue?.stop();
    await vi.waitFor(() => expect(allIdle()).toBe(true));
    await new Promise((resolve) => setImmediate(resolve));
    queue?.dispose();
    agents.prepareForShutdown();
    for (const id of ids) if (agents.getAgent(id)) await agents.closeAgent(id);
    await agents.flushForShutdown();
    await timeline.close();
    if (
      path.dirname(directory) !== path.resolve(tmpdir()) ||
      !path.basename(directory).startsWith("amble-manager-queue-runtime-")
    )
      throw new Error("Invalid temporary target");
    await removeTempDir(directory);
  });
  const stamp = new Date().toISOString();
  for (const suffix of ["A", "B"]) {
    const cwd = path.join(directory, suffix);
    await mkdir(cwd);
    await projects.upsert(
      createPersistedProjectRecord({
        projectId: `project-${suffix}`,
        rootPath: cwd,
        kind: "non_git",
        displayName: suffix,
        createdAt: stamp,
        updatedAt: stamp,
      }),
    );
    await workspaces.upsert(
      createPersistedWorkspaceRecord({
        workspaceId: `workspace-${suffix}`,
        projectId: `project-${suffix}`,
        cwd,
        kind: "directory",
        displayName: suffix,
        createdAt: stamp,
        updatedAt: stamp,
      }),
    );
  }
  const parent = await agents.createAgent(
    {
      provider: "codex",
      cwd: path.join(directory, "B"),
      modeId: "full-access",
      model: "fixture-model",
    },
    undefined,
    { workspaceId: "workspace-B", owner: { kind: "device", principalId: "creator-A" } },
  );
  ids.push(parent.id);
  const worker = await agents.createAgent(
    {
      provider: "codex",
      cwd: path.join(directory, "B"),
      modeId: "full-access",
      model: "fixture-model",
    },
    undefined,
    {
      workspaceId: "workspace-B",
      owner: parent.owner,
      labels: { "paseo.parent-agent-id": parent.id },
    },
  );
  ids.push(worker.id);
  queue = createTaskQueueRuntime({
    file: path.join(directory, "queue.sqlite"),
    agentManager: agents,
    agentStorage: storage,
    projects,
    workspaces,
    logger,
    orchestration: () => ({ maxWorkers: 8 }),
    authority: {
      projects,
      workspaces,
      principal: (id) => {
        if (id !== "approved-B" || revoked) throw new Error("revoked");
        return { permissions: ["workspace.write"], developer: { projectIds: ["project-B"] } };
      },
      allowsModel: () => true,
      isRemoteProvider: () => false,
    },
  });
  expect(queue).toBeDefined();
  const contract = {
    id: "manager:approved-B",
    agentId: worker.id,
    objective: mutation.startsWith("native-failed")
      ? "emit a turn failure"
      : "Produce the approved B result",
    expectedOutputs: [],
    completionCriteria: [],
    dependsOn: [],
    onDependencyFailure: "block" as const,
    notifyOnFinish: false,
  };
  const guard = () => {
    if (revoked) throw new Error("revoked");
  };
  // A trusted host fixture admits one exact graph. The actual runtime still performs all native/placement/owner/principal checks.
  queue!.setManagerHooks({
    authorize: async (parentId, tasks) => {
      if (
        parentId !== parent.id ||
        teamAssignmentDigest(tasks) !== teamAssignmentDigest([contract])
      )
        return null;
      return {
        key: "approved-envelope-B",
        taskId: "task-B",
        hostId: "host",
        actor: { kind: "principal", principalId: "approved-B" },
        maxConcurrentWorkers: 1,
        assertCurrent: guard,
        admitsWorker: (id, workspace, provider, model) =>
          id === worker.id &&
          workspace === "workspace-B" &&
          provider === "codex" &&
          model === "fixture-model",
      };
    },
    onTransition: () => {},
    prepareDispatchContext: async (input, assertCurrent) => {
      assertCurrent();
      guard();
      contextPrepared();
      expect(input.queueTaskId).toBe(contract.id);
      expect(queue!.store.get(parent.id, "approved-request")!.tasks[0].messageId).toBeUndefined();
      const text = mutation.startsWith("native-context")
        ? '[{"stepId":"prior","status":"failed"}]'
        : "";
      if (mutation === "native-context-revoked") revoked = true;
      return {
        text,
        digest: (
          await import("../../../features/manager-suite/manager/index.js")
        ).managerDispatchContextDigest(text),
        assertCurrent: guard,
      };
    },
    associateInitialized: async (input) => {
      guard();
      expect(input.agentId).toBe(worker.id);
      expect(input.conversation.provider).toBe("codex");
    },
    recordExecution: async (witness) => {
      guard();
      witnesses.push(witness);
    },
    recordFailure: async (receipt) => {
      failureReached.resolve();
      if (mutation === "native-failed-revoked") revoked = true;
      guard();
      expect(queue!.store.get(parent.id, "approved-request")!.tasks[0].phase).toBe("running");
      failures.push(receipt);
      await release.promise;
      if (mutation === "native-failed-after-journal-revoked") revoked = true;
      guard();
    },
  });
  if (mutation === "native-failed-no-hook") delete queue!.getManagerHooks()!.recordFailure;
  await queue!.enqueue({ parentId: parent.id, requestId: "approved-request", tasks: [contract] });
  queue!.start();
  if (mutation === "native-context-revoked") {
    await vi.waitFor(() => expect(contextPrepared).toHaveBeenCalledOnce());
    await vi.waitFor(() =>
      expect(queue!.store.get(parent.id, "approved-request")!.tasks[0].phase).toBe("failed"),
    );
    expect(nativeStarts).not.toHaveBeenCalled();
    expect(failures).toEqual([]);
    expect(witnesses).toEqual([]);
    expect(queue!.store.get(parent.id, "approved-request")!.tasks[0].messageId).toBeUndefined();
    return;
  }
  await vi.waitFor(
    () =>
      expect(
        nativeStarts,
        JSON.stringify(queue!.store.get(parent.id, "approved-request")!.tasks),
      ).toHaveBeenCalled(),
    { timeout: 3000 },
  );
  await started.promise;
  if (mutation.startsWith("native-failed") && mutation !== "native-failed-no-hook") {
    await failureReached.promise;
    if (mutation === "native-failed" || mutation === "native-failed-after-journal-revoked") {
      expect(failures).toHaveLength(1);
      expect(queue!.store.get(parent.id, "approved-request")!.tasks[0].phase).toBe("running");
    }
  } else if (mutation === "native-canceled") await agents.cancelAgentRun(worker.id);
  else if (mutation === "unrelated-A" || mutation === "selected-B")
    await projects.remove(mutation === "unrelated-A" ? "project-A" : "project-B");
  release.resolve();
  await vi.waitFor(() => expect(agents.hasInFlightRun(worker.id)).toBe(false));
  if (mutation === "unrelated-A" || mutation === "native-context") {
    await vi.waitFor(() =>
      expect(queue!.store.get(parent.id, "approved-request")!.tasks[0].phase).toBe("completed"),
    );
    expect(witnesses).toHaveLength(1);
    const witness = witnesses[0];
    expect(witness.turnId).toBe(witness.terminal.turnId);
    expect(witness.assistant.sequence).toBeGreaterThan(witness.user.sequence);
    expect(witness.user.epoch).toBe((await agents.getTimelineHead(worker.id))?.epoch);
    expect(witness.messageId).toBe(
      queue!.store.get(parent.id, "approved-request")!.tasks[0].messageId,
    );
    expect(dispatchedPrincipal).toBe("approved-B");
    if (mutation === "native-context") {
      await assertContextPrompt(agents, worker.id, witness);
      expect(queue!.store.get(parent.id, "approved-request")!.tasks[0].objective).toBe(
        contract.objective,
      );
    }
  } else if (mutation === "native-failed") {
    await vi.waitFor(() =>
      expect(queue!.store.get(parent.id, "approved-request")!.tasks[0].phase).toBe("failed"),
    );
    const queued = queue!.store.get(parent.id, "approved-request")!.tasks[0];
    const failure = failures[0];
    expect(queued.reason).toBe("dispatch_failed");
    expect(failure.messageId).toBe(queued.messageId);
    expect(failure.turnId).toBe(failure.terminal.turnId);
    expect(failure.terminal.category).toBe("native_turn_failed");
    expect(failure.user.epoch).toBe((await agents.getTimelineHead(worker.id))?.epoch);
    expect(failure.conversation.nativeId).toBe(worker.persistence!.sessionId);
    const canonical = await agents.readCommittedTimeline(worker.id);
    expect(
      canonical.rows.some(
        (row) =>
          row.turnId === failure.turnId &&
          row.item.type === "user_message" &&
          row.item.clientMessageId === failure.messageId,
      ),
    ).toBe(true);
    expect(witnesses).toEqual([]);
    expect(JSON.stringify(failure)).not.toContain("Requested fake provider failure");
  } else if (mutation === "native-failed-after-journal-revoked") {
    expect(failures).toHaveLength(1);
    const queued = queue!.store.get(parent.id, "approved-request")!.tasks[0];
    expect(queued.phase).toBe("running");
    expect(queued.reason).not.toBe("dispatch_failed");
    expect(witnesses).toEqual([]);
  } else {
    expect(witnesses).toEqual([]);
    expect(failures).toEqual([]);
    expect(queue!.store.get(parent.id, "approved-request")!.tasks[0].phase).not.toBe("completed");
  }
  expect(nativeStarts).toHaveBeenCalledOnce();
  expect((await storage.get(worker.id))!.owner).toEqual(parent.owner);
});
