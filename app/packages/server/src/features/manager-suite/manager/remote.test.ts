import { readFile, writeFile } from "node:fs/promises";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import type { ManagerTask } from "@getpaseo/protocol/manager";
import type { ManagerPeerEnrollment } from "@getpaseo/protocol/manager-peer";
import {
  ManagerStore,
  ManagerService,
  ManagerError,
  type ManagerAuthority,
  type ManagerServicePorts,
  type ManagerRemoteInput,
  type ManagerRemotePorts,
  type ManagerRemoteResumeInput,
  type ManagerAdaptationAdmission,
  type ManagerAdaptationObservationGuard,
  type ManagerExecutionPlan,
} from "./index.js";
import { TaskQueueStore, TaskQueueService } from "../../../server/agent/multitask-team/index.js";
import { createManagerTurnWitness } from "./native-evidence/index.js";
import {
  managerPeerEnvelopeDigest,
  managerPeerResourcesDigest,
  ManagerPeerError,
  type ManagerPeerAuthority,
} from "../manager-peer/index.js";
import { proposal, fixtureTime } from "./test-fixtures.js";
import { managerDigest } from "./digest.js";
import { progressTask } from "./task-mutations.js";
import type { ManagerExecutionController } from "./execution.js";
import {
  createManagerReviewService,
  createManagerExecutionReviewPrompt,
} from "../manager-review/index.js";
import {
  sealManagerPeerReviewDispatch,
  type ManagerPeerReviewDispatch,
} from "../manager-peer-evidence/index.js";
import {
  createManagerPeerExecutionReviewContext,
  sealManagerPeerExecutionPacket,
  type ManagerPeerExecutionReviewDispatch,
} from "../manager-peer-execution/index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const fixtures: Array<Awaited<ReturnType<typeof fixture>>> = [];
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
interface Run {
  hostId: string;
  agentId: string;
  stepId: string;
  messageId: string;
  finish(): void;
}

/** Real durable Manager stores and existing Queues; only the native provider boundary is a deterministic fixture. */
async function fixture(targetPrincipalId = "human-B", sourcePrincipalId = "human-A") {
  const directory = await createTempDir("amble-manager-remote-", { cleanup: "manual" });
  const runs: Run[] = [];
  const actors: Array<{
    hostId: string;
    actor: { kind: "local-owner" } | { kind: "principal"; principalId: string };
  }> = [];
  const executionErrors: unknown[] = [];
  const preparationErrors: unknown[] = [];
  const remoteErrors: unknown[] = [];
  const sourceRevoked = { value: false };
  const targetRevoked = { value: false };
  const lease = { value: true };
  const withdrawnLeases = new Set<string>();
  let dropStartReceipt = false;
  let dropResumeReceipt = false;
  const resumes: ManagerRemoteResumeInput[] = [];
  let reviewerNativeClone: string | undefined;
  const events = new Set<(event: { taskId: string; proposalRevision: number }) => void>();
  const targetEventsMuted = { value: false };
  const targetPrincipals = new Map<string, ManagerAuthority>();
  const authorities = (
    hostId: string,
    requestId = randomUUID(),
    origin: ManagerAuthority["origin"] = "user",
  ): ManagerAuthority => {
    const revoked = hostId === "A" ? sourceRevoked : targetRevoked;
    const assertCurrent = () => {
      if (
        revoked.value ||
        (origin === "delegated" &&
          (!lease.value || !["human-B", "local-owner"].includes(targetPrincipalId)))
      )
        throw new ManagerError("MANAGER_ACCESS_DENIED");
    };
    let principalId = "human-B";
    if (hostId === "A") principalId = sourcePrincipalId;
    else if (origin === "delegated") principalId = targetPrincipalId;
    return {
      principalKey: "owner",
      requestId,
      origin,
      durablePrincipal: {
        principalKey: "owner",
        principalId,
        authorityKey: `grant-${hostId}`,
        durable: true,
      },
      assertCurrent,
      assertScope() {},
      recheck: async () => assertCurrent(),
    };
  };
  const peers = new Map<string, ManagerPeerAuthority>();
  const hosts = new Map<
    string,
    {
      store: ManagerStore;
      queue: TaskQueueService;
      service: ManagerService;
      ports: ManagerServicePorts;
      managerId: string;
      replaceService(value: ManagerService): void;
    }
  >();
  const starts: string[] = [];
  const peerFor = (input: ManagerRemoteInput): ManagerPeerAuthority => {
    const key = `${input.task.id}:${input.hostId}:${input.projectId}:${input.workspaceId}`;
    let peer = peers.get(key);
    if (!peer) {
      const enrollment: ManagerPeerEnrollment = {
        version: 1,
        sourceHostId: "A",
        sourcePin: Buffer.alloc(32, 1).toString("base64"),
        targetHostId: input.hostId,
        targetPin: Buffer.alloc(32, 2).toString("base64"),
        targetProjectId: input.projectId,
        targetWorkspaceId: input.workspaceId,
        task: {
          id: input.task.id,
          managerId: input.task.managerId,
          request: input.task.request,
          outcome: input.task.outcome,
          proposal: input.task.proposal,
          approved: input.task.approved!,
        },
      };
      const binding = {
        version: 1 as const,
        grantId: `grant-${key}`,
        generation: 1,
        sourceHostId: "A",
        sourcePin: enrollment.sourcePin,
        targetHostId: input.hostId,
        targetPin: enrollment.targetPin,
        sourceTaskId: input.task.id,
        sourceManagerId: input.task.managerId,
        proposalRevision: input.task.proposal.revision,
        proposalDigest: input.task.proposal.digest,
        envelopeDigest: managerPeerEnvelopeDigest(enrollment),
        resourcesDigest: managerPeerResourcesDigest(enrollment),
        targetProjectId: input.projectId,
        targetWorkspaceId: input.workspaceId,
        targetTaskId: `target-${input.task.id}`,
      };
      peer = {
        grant: {
          binding,
          enrollment,
          receipt: {
            sourceIssuer: { principalId: sourcePrincipalId, generation: "A-scoped" },
            targetPrincipal: { principalId: targetPrincipalId, generation: "B-scoped" },
          },
          state: "active",
        },
        reservationId: `reservation-${key}`,
        requestId: input.requestId,
        assertCurrent: () => {
          if (withdrawnLeases.has(binding.grantId)) throw new ManagerError("MANAGER_ACCESS_DENIED");
          authorities("A").assertCurrent();
          authorities("B", "peer", "delegated").assertCurrent();
        },
      };
      peers.set(key, peer);
    }
    peer.assertCurrent();
    return { ...peer, requestId: input.requestId };
  };
  const receiptGuard = (input: {
    task: ManagerTask;
    stepIds: string[];
    dependencies: ManagerRemoteInput["dependencies"];
  }) => {
    const check = () => {
      authorities("A").assertCurrent();
      for (const id of new Set(
        input.task.proposal.steps
          .filter((step) => input.stepIds.includes(step.id))
          .flatMap((step) => step.dependencyIds),
      )) {
        const receipt = input.dependencies.find((item) => item.stepId === id);
        if (
          !receipt ||
          receipt.witness.terminal.turnId !== receipt.witness.turnId ||
          receipt.witness.objectiveDigest !==
            hash(input.task.proposal.steps.find((step) => step.id === id)!.objective)
        )
          throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      }
    };
    check();
    return { assertCurrent: check };
  };
  for (const hostId of ["A", "B"]) {
    const store = new ManagerStore(path.join(directory, `${hostId}.sqlite`), hostId);
    let service!: ManagerService;
    const queue = new TaskQueueService(
      new TaskQueueStore(path.join(directory, `${hostId}-queue.sqlite`)),
      {
        authorize: async (parentId, contracts, guard) => {
          const admission = await service.getQueueHooks()!.authorize(parentId, contracts, guard);
          if (!admission) throw new Error("Not a durable Manager graph");
          actors.push({ hostId, actor: admission.actor });
          if (
            admission.actor.kind === "principal" &&
            !["human-A", "human-B"].includes(admission.actor.principalId)
          )
            throw new ManagerError("MANAGER_ACCESS_DENIED");
          return { key: admission.key, assertCanRun: admission.assertCurrent };
        },
        prepare: async (batch, queued, guard) => {
          guard();
          const graph = store.execution.byGraph(batch.parentId, batch.tasks)!;
          const step = graph.steps.find((candidate) => candidate.queueTaskId === queued.id)!;
          const binding = {
            provider: step.resource.provider,
            nativeId: `native-${queued.agentId}`,
          };
          if (graph.role === "reviewer" && reviewerNativeClone)
            binding.nativeId = reviewerNativeClone;
          try {
            await service.getQueueHooks()!.associateInitialized!({
              parentId: batch.parentId,
              requestId: batch.requestId,
              queueTaskId: queued.id,
              agentId: queued.agentId,
              conversation: binding,
            });
          } catch (error) {
            preparationErrors.push(error);
            throw error;
          }
          return {
            assertCanRun: guard,
            dispose() {},
            run: async (prompt, messageId, assertCanRun) => {
              assertCanRun();
              const done = deferred<void>();
              const turnId = `turn-${messageId}`;
              runs.push({
                hostId,
                agentId: queued.agentId,
                stepId: step.objective,
                messageId,
                finish: () => done.resolve(),
              });
              service.getQueueHooks()!.executionStarted?.({
                parentId: batch.parentId,
                requestId: batch.requestId,
                queueTaskId: queued.id,
                agentId: queued.agentId,
                messageId,
                turnId,
                assertCurrent: assertCanRun,
              });
              try {
                await done.promise;
                assertCanRun();
                await service.getQueueHooks()!.recordExecution!(
                  createManagerTurnWitness({
                    batch,
                    task: { ...queued, messageId },
                    hostId,
                    messageId,
                    turnId,
                    terminalTurnId: turnId,
                    prompt,
                    conversation: binding,
                    committed: {
                      epoch: `epoch-${queued.agentId}`,
                      rows: [
                        {
                          seq: 0,
                          timestamp: fixtureTime,
                          turnId,
                          item: { type: "user_message", text: prompt, clientMessageId: messageId },
                        },
                        {
                          seq: 1,
                          timestamp: fixtureTime,
                          turnId,
                          item: {
                            type: "assistant_message",
                            text: "Actual fixture terminal output",
                          },
                        },
                      ],
                    },
                  }),
                );
                return { success: true };
              } catch (error) {
                executionErrors.push(error);
                throw error;
              } finally {
                service.getQueueHooks()!.executionFinished?.(queued.agentId, messageId);
              }
            },
          };
        },
        subscribe: () => () => {},
        warn() {},
      },
    );
    const placement = (agentId: string, parentAgentId: string | null = null) => ({
      hostId,
      projectId: `project-${hostId}`,
      workspaceId: `workspace-${hostId}`,
      agentId,
      parentAgentId,
    });
    const ports: ManagerServicePorts = {
      store,
      assertDeliveryCurrent: (_manager, _tasks, authority) => authority.assertCurrent(),
      resolveProject: async (scope) => ({
        placement: placement(scope.agentId),
        availability: "available",
      }),
      allocateHost: async (input) => {
        const anchor = { agentId: `anchor-${hostId}`, workspaceId: `workspace-${hostId}` };
        await input.onCreated(anchor);
        return anchor;
      },
      inspectManager: async (identity) => ({ ...identity, availability: "available" }),
      inspectPlacement: async (value) => ({
        placement: value,
        availability: "available",
        conversation: value.parentAgentId
          ? { provider: "codex", nativeId: `native-${value.agentId}` }
          : undefined,
      }),
      prepareProposal: async (_manager, value) => value,
      execution: {
        queue,
        authorizeData: async ({ authority }) => authority.assertCurrent(),
        restoreAuthority: async (principal) => {
          const restored = authorities(hostId, "restore", "continuation");
          if (managerDigest(principal) !== managerDigest(restored.durablePrincipal))
            throw new ManagerError("MANAGER_ACCESS_DENIED");
          return restored;
        },
        dependencies: async (input) => receiptGuard(input),
        stageSpecialist: async (input, authority) => {
          authority.assertCurrent();
          expect(
            store.getTask(input.taskId, authority.principalKey)?.approvedEnvelope,
          ).toBeDefined();
          const inspected = {
            placement: placement(`worker-${input.reservationId}`, input.parentAgentId),
            availability: "available" as const,
          };
          await input.onCreated(inspected);
          return inspected;
        },
        interrupt: async (input) => {
          runs
            .find((run) => run.agentId === input.agentId && run.messageId === input.clientMessageId)
            ?.finish();
        },
        inspectResult: async (_task, producers) =>
          producers.map((producer, index) => ({
            id: `output-${index}`,
            name: "report.txt",
            mimeType: "text/plain",
            hostId: producer.placement.hostId,
            projectId: producer.placement.projectId,
            workspaceId: producer.placement.workspaceId,
            agentId: producer.placement.agentId,
            path: "report.txt",
            fileReference: `file-${producer.placement.agentId}`,
            revision: "file-revision",
            digest: hash("Actual fixture output"),
            sizeBytes: 21,
            availability: "available" as const,
          })),
        qualifyReview: async () => {
          throw new ManagerError("MANAGER_REVIEW_REQUIRED");
        },
        verifyOutcome: async () => {
          throw new ManagerError("MANAGER_REVIEW_REQUIRED");
        },
        async assertOutcomeCurrent() {
          throw new ManagerError("MANAGER_REVIEW_REQUIRED");
        },
        delegated: {
          restoreAuthority: async (association, principal) => {
            const target = authorities(hostId, "restore-delegated", "delegated");
            if (managerDigest(principal) !== managerDigest(target.durablePrincipal))
              throw new ManagerError("MANAGER_ACCESS_DENIED");
            expect(association.binding.targetHostId).toBe(hostId);
            return {
              ...target,
              assertCurrent() {
                target.assertCurrent();
                if (withdrawnLeases.has(association.binding.grantId))
                  throw new ManagerError("MANAGER_ACCESS_DENIED");
              },
            };
          },
          validate: async (_association, _task, authority) => {
            authority.assertCurrent();
            authorities("A").assertCurrent();
          },
          dependencies: async (association, stepIds, authority) => {
            authority.assertCurrent();
            const source = hosts
              .get("A")!
              .store.getTask(association.binding.sourceTaskId, "owner")!.task;
            for (const id of stepIds.flatMap(
              (selectedId) =>
                source.proposal.steps.find((step) => step.id === selectedId)!.dependencyIds,
            )) {
              const objective = source.proposal.steps.find((step) => step.id === id)!.objective;
              const graph = [...hosts.values()]
                .flatMap((host) => host.store.execution.list())
                .find((record) => record.steps.some((step) => step.objective === objective));
              if (!graph) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
              const owner = hosts.get(graph.steps[0].hostId)!;
              const batch = owner.queue.store.get(graph.parentId, graph.requestId)!;
              if (
                batch.tasks[0].phase !== "completed" ||
                !owner.store.getExecutionWitness(
                  batch.tasks[0].id,
                  batch.tasks[0].messageId!,
                  "owner",
                )
              )
                throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
            }
            return {
              assertCurrent: () => {
                authority.assertCurrent();
                if (!lease.value) throw new ManagerError("MANAGER_ACCESS_DENIED");
              },
            };
          },
          inspectResult: async () => [],
          delivery: async (_association, task) => ({
            ...task,
            proposal: {
              ...task.proposal,
              sourceEvidence: task.proposal.sourceEvidence.map((source) => ({
                ...source,
                passages: [],
              })),
            },
          }),
          interruptSuspended: async (_association, input) => {
            runs
              .find(
                (run) => run.agentId === input.agentId && run.messageId === input.clientMessageId,
              )
              ?.finish();
          },
          validateReview: async () => {
            throw new ManagerError("MANAGER_REVIEW_REQUIRED");
          },
          assertCurrent: (_association, authority) => {
            authority.assertCurrent();
            authorities("A").assertCurrent();
            if (!lease.value) throw new ManagerError("MANAGER_ACCESS_DENIED");
          },
        },
      },
    };
    service = new ManagerService(ports);
    queue.setManagerHooks(service.getQueueHooks());
    const manager = await service.resolve({ kind: "host" }, authorities(hostId));
    hosts.set(hostId, {
      store,
      queue,
      service,
      ports,
      managerId: manager.id,
      replaceService(value) {
        service = value;
        queue.setManagerHooks(value.getQueueHooks());
      },
    });
  }
  const source = hosts.get("A")!;
  const target = hosts.get("B")!;
  source.ports.execution!.remote = {
    start: async (input, authority) => {
      try {
        authority.assertCurrent();
        const peer = peerFor(input);
        receiptGuard({
          task: input.task,
          stepIds: input.stepIds,
          dependencies: input.dependencies,
        });
        starts.push(...input.stepIds);
        const actor = authorities("B", input.requestId, "delegated");
        targetPrincipals.set(peer.grant.binding.grantId, actor);
        await target.service.acceptDelegatedSubgraph(
          { managerId: target.managerId, stepIds: input.stepIds },
          peer,
          actor,
        );
        const snapshot = await target.service.readDelegatedSubgraph(peer, actor);
        if (dropStartReceipt) {
          dropStartReceipt = false;
          throw new Error("Lost exact target acknowledgement");
        }
        return { snapshot, assertCurrent: peer.assertCurrent };
      } catch (error) {
        remoteErrors.push(error);
        throw error;
      }
    },
    read: async (input) => {
      const peer = peerFor(input);
      const snapshot = await target.service.readDelegatedSubgraph(
        peer,
        authorities("B", input.requestId, "delegated"),
      );
      return { snapshot, assertCurrent: peer.assertCurrent };
    },
    resume: async (input, authority) => {
      authority.assertCurrent();
      const peer = peerFor(input);
      resumes.push(input);
      const actor = authorities("B", input.requestId, "delegated");
      const snapshot =
        input.role === "producer"
          ? await target.service.resumeDelegatedSubgraph({ stepIds: input.stepIds }, peer, actor)
          : await target.service.resumeDelegatedReview(input.attemptId, peer, actor);
      if (dropResumeReceipt) {
        dropResumeReceipt = false;
        throw new Error("Lost resume acknowledgement after native durable commit");
      }
      return { snapshot, assertCurrent: peer.assertCurrent };
    },
    cancel: async (input) => {
      const peer = peerFor(input);
      await target.service.cancelDelegatedSubgraph(
        peer,
        authorities("B", input.requestId, "delegated"),
      );
    },
    subscribe: (listener) => {
      events.add(listener);
      return () => events.delete(listener);
    },
  };
  // Restore after attaching the composed remote port, as real bootstrap does before pumps start.
  source.service.dispose();
  source.service = new ManagerService(source.ports);
  source.replaceService(source.service);
  await source.service.restore();
  const original = target.service.getQueueHooks()!.onTransition;
  target.service.getQueueHooks()!.onTransition = (batch) => {
    original(batch);
    const graph = target.store.execution.byGraph(batch.parentId, batch.tasks);
    if (graph && !targetEventsMuted.value) {
      const association = target.store.getTask(graph.taskId, "owner")!.delegation!;
      for (const listener of events)
        listener({
          taskId: association.binding.sourceTaskId,
          proposalRevision: graph.proposalRevision,
        });
    }
  };
  const create = async (
    steps: Array<{
      id: string;
      hostId: string;
      deps: string[];
      expectedOutputs?: string[];
      objective?: string;
    }> = [
      { id: "a1", hostId: "A", deps: [] },
      { id: "b1", hostId: "B", deps: ["a1"] },
      { id: "a2", hostId: "A", deps: ["b1"] },
    ],
    maxConcurrentWorkers: number | null = null,
    reviewerHost = "A",
  ) => {
    const body = proposal();
    body.projects = ["A", "B"].map((hostId) => ({
      hostId,
      hostName: hostId,
      projectId: `project-${hostId}`,
      workspaceId: `workspace-${hostId}`,
      name: `Project ${hostId}`,
    }));
    body.steps = steps.map((item) => ({
      ...body.steps[0],
      id: item.id,
      specialistId: `specialist-${item.id}`,
      objective: item.objective ?? item.id,
      hostId: item.hostId,
      projectId: `project-${item.hostId}`,
      workspaceId: `workspace-${item.hostId}`,
      dependencyIds: item.deps,
      expectedOutputs: item.expectedOutputs ?? ["report.txt"],
    }));
    body.output = {
      ...body.output,
      hostId: "A",
      projectId: "project-A",
      workspaceId: "workspace-A",
      path: "report.txt",
    };
    body.reviewer = {
      ...body.reviewer,
      hostId: reviewerHost,
      projectId: `project-${reviewerHost}`,
      workspaceId: `workspace-${reviewerHost}`,
    };
    body.limits.maxConcurrentWorkers = maxConcurrentWorkers;
    const { revision: _revision, digest: _digest, ...edit } = body;
    const previousTaskIds = new Set(
      source.store.page(source.managerId, "owner").tasks.map((candidate) => candidate.id),
    );
    const task = (
      await source.service.handle(
        {
          action: "propose",
          managerId: source.managerId,
          request: "Do the exact cross-computer task",
          proposal: edit,
        },
        authorities("A"),
      )
    ).tasks.find((candidate) => !previousTaskIds.has(candidate.id))!;
    await source.service.handle(
      {
        action: "approve",
        taskId: task.id,
        expectedRevision: task.revision,
        proposalRevision: task.proposal.revision,
        proposalDigest: task.proposal.digest,
      },
      authorities("A"),
    );
    return task.id;
  };
  const f = {
    directory,
    hosts,
    source,
    target,
    runs,
    actors,
    starts,
    resumes,
    peers,
    authorities,
    sourceRevoked,
    targetRevoked,
    lease,
    withdrawLease(grantId: string) {
      withdrawnLeases.add(grantId);
    },
    restoreLease(grantId: string) {
      withdrawnLeases.delete(grantId);
    },
    create,
    peerFor,
    executionErrors,
    preparationErrors,
    remoteErrors,
    cloneReviewer(nativeId: string) {
      reviewerNativeClone = nativeId;
    },
    dropNextReceipt() {
      dropStartReceipt = true;
    },
    dropNextResumeReceipt() {
      dropResumeReceipt = true;
    },
    targetEventsMuted,
    changed(taskId: string) {
      for (const listener of events)
        listener({
          taskId,
          proposalRevision: source.store.getTask(taskId, "owner")!.task.proposal.revision,
        });
    },
  };
  fixtures.push(f);
  return f;
}
test("drives one task's remote records from one caller at a time", async () => {
  const f = await fixture();
  const remote = f.source.ports.execution!.remote!;
  const entered = deferred<void>();
  const release = deferred<void>();
  const calls: string[] = [];
  const start = remote.start!;
  const read = remote.read!;
  remote.start = async (input, authority) => {
    calls.push("start");
    entered.resolve();
    await release.promise;
    return start(input, authority);
  };
  remote.read = async (input, authority) => {
    calls.push("read");
    return read(input, authority);
  };
  const created = f.create([{ id: "b1", hostId: "B", deps: [] }]);
  await entered.promise;
  const [task] = f.source.store.page(f.source.managerId, "owner").tasks;
  const controller = Reflect.get(f.source.service, "execution") as ManagerExecutionController;
  const second = controller.dispatch(task!.id, "owner").then(
    () => "resolved",
    (error: unknown) => error,
  );
  for (let turn = 0; turn < 50; turn++) await new Promise((resolve) => setImmediate(resolve));
  // The second caller must not observe or resume a record whose first request is still in flight.
  expect(calls).toEqual(["start"]);
  release.resolve();
  await created;
  expect(await second).toBe("resolved");
  expect(calls.filter((call) => call === "start")).toHaveLength(1);
});
afterEach(async () => {
  for (const f of fixtures.splice(0)) {
    for (const host of f.hosts.values()) {
      host.service.dispose();
      host.queue.stop();
    }
    for (const run of f.runs) run.finish();
    await new Promise((resolve) => setImmediate(resolve));
    for (const host of f.hosts.values()) {
      await host.service.settled();
      host.queue.dispose();
      host.store.close();
    }
    if (
      path.dirname(f.directory) !== path.resolve(tmpdir()) ||
      !path.basename(f.directory).startsWith("amble-manager-remote-")
    )
      throw new Error("Invalid temporary target");
    await removeTempDir(f.directory);
  }
});

test("deferred peer composition constructs metadata first, then subscribes once and reconciles real queue receipts until disposal", async () => {
  const f = await fixture();
  const remote = f.source.ports.execution!.remote!;
  let mounted = false;
  let subscriptions = 0;
  let removals = 0;
  let reads = 0;
  const composed: ManagerRemotePorts = {
    ...remote,
    subscribe(listener) {
      subscriptions += 1;
      const unsubscribe = remote.subscribe(listener);
      return () => {
        removals += 1;
        unsubscribe();
      };
    },
    async read(input, authority) {
      reads += 1;
      return remote.read(input, authority);
    },
  };
  f.source.service.dispose();
  f.source.ports.execution!.remote = new Proxy({} as ManagerRemotePorts, {
    get(_target, property) {
      if (!mounted) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      return Reflect.get(composed, property);
    },
  });
  f.source.service = new ManagerService(f.source.ports);
  f.source.replaceService(f.source.service);
  expect((await f.source.service.snapshot(f.source.managerId, f.authorities("A"))).tasks).toEqual(
    [],
  );
  expect(subscriptions).toBe(0);
  mounted = true;
  await f.source.service.restore();
  await f.source.service.restore();
  expect(subscriptions).toBe(1);
  f.dropNextReceipt();
  await expect(f.create([{ id: "b1", hostId: "B", deps: [] }])).rejects.toThrow(
    "Lost exact target acknowledgement",
  );
  const operation = f.source.store.remote.list()[0];
  expect(operation.phase).toBe("uncertain");
  f.changed(operation.taskId);
  await f.source.service.settled();
  expect(reads).toBeGreaterThan(0);
  expect(f.source.store.remote.get(operation.id)?.phase).toBe("published");
  expect(f.starts).toEqual(["b1"]);
  f.target.queue.start();
  await vi.waitFor(() => expect(f.runs).toHaveLength(1));
  f.runs[0].finish();
  await vi.waitFor(() => {
    const graph = f.target.store.execution.list()[0];
    expect(f.target.queue.store.get(graph.parentId, graph.requestId)?.tasks[0].phase).toBe(
      "completed",
    );
  });
  await f.source.service.settled();
  expect(f.source.store.remote.get(operation.id)?.snapshot?.steps[0].witness).toBeTruthy();
  f.source.service.dispose();
  expect(removals).toBe(1);
  const completedReads = reads;
  f.changed(operation.taskId);
  await f.source.service.settled();
  expect(reads).toBe(completedReads);
  expect(subscriptions).toBe(1);
});

test("A1 → B1 → A2 uses both actual durable queues, original target human, terminal receipts and immutable source approval", async () => {
  const f = await fixture();
  const taskId = await f.create();
  f.source.queue.start();
  f.target.queue.start();
  await vi.waitFor(() => expect(f.runs.map((run) => run.stepId)).toEqual(["a1"]));
  f.runs[0].finish();
  const first = f.source.store.execution.list(taskId)[0];
  await vi.waitFor(() =>
    expect(f.source.queue.store.get(first.parentId, first.requestId)?.tasks[0].phase).toBe(
      "completed",
    ),
  );
  expect(
    f.source.store.getExecutionWitness(first.steps[0].queueTaskId, f.runs[0].messageId, "owner"),
  ).toBeTruthy();
  await vi.waitFor(() =>
    expect(
      f.runs.map((run) => run.stepId),
      JSON.stringify({
        remote: f.source.store.remote.list(taskId),
        starts: f.starts,
        errors: [...f.executionErrors, ...f.remoteErrors].map((error) =>
          error instanceof Error ? error.stack : String(error),
        ),
        task: f.source.store.getTask(taskId, "owner")!.task.failure,
        graphs: f.source.store.execution.list(taskId).map((graph) => ({
          phase: graph.phase,
          steps: graph.steps,
          batch: f.source.queue.store.get(graph.parentId, graph.requestId),
        })),
      }),
    ).toEqual(["a1", "b1"]),
  );
  const peer = [...f.peers.values()][0];
  const target = f.target.store.getTask(peer.grant.binding.targetTaskId, "owner")!;
  expect(target.task.id).toBe(peer.grant.binding.targetTaskId);
  expect(target.task.delegated?.sourceTaskId).toBe(taskId);
  expect(target.durablePrincipal?.principalId).toBe("human-B");
  expect(
    f.target.store
      .listApprovedBackgroundTasks()
      .some(
        (record) =>
          record.task.id === target.task.id && record.durablePrincipal?.principalId === "human-B",
      ),
  ).toBe(true);
  expect(target.approvedEnvelope).toEqual(
    f.source.store.getTask(taskId, "owner")!.approvedEnvelope,
  );
  expect(target.delegation?.projection.steps.map((step) => step.id)).toEqual(["b1"]);
  expect(() =>
    f.target.service.getCompletedProducerReceipt(target.task.id, "a1", f.authorities("B")),
  ).toThrow("MANAGER_SCOPE_INVALID");
  expect(
    f.target.service.getCompletedProducerReceipt(target.task.id, "b1", f.authorities("B")),
  ).toBeUndefined();
  f.runs[1].finish();
  await vi.waitFor(() => expect(f.runs.map((run) => run.stepId)).toEqual(["a1", "b1", "a2"]));
  const sourceReceipt = f.source.service.getCompletedProducerReceipt(
    taskId,
    "b1",
    f.authorities("A"),
  )!;
  expect(sourceReceipt.stepId).toBe("b1");
  expect(sourceReceipt.witness.messageId).toBe(f.runs[1].messageId);
  expect(
    f.target.service.getCompletedProducerReceipt(target.task.id, "b1", f.authorities("B"))?.witness,
  ).toEqual(sourceReceipt.witness);
  f.withdrawLease(peer.grant.binding.grantId);
  expect(() =>
    f.source.service.getCompletedProducerReceipt(taskId, "b1", f.authorities("A")),
  ).toThrow("MANAGER_ACCESS_DENIED");
  expect(
    f.source.service.getCompletedProducerReceipt(taskId, "a1", f.authorities("A"))?.witness
      .messageId,
  ).toBe(f.runs[0].messageId);
  f.restoreLease(peer.grant.binding.grantId);
  f.runs[2].finish();
  await vi.waitFor(() =>
    expect(
      f.source.store.getTask(taskId, "owner")!.task.state,
      JSON.stringify(f.source.store.getTask(taskId, "owner")!.task.failure),
    ).toBe("in_review"),
  );
  expect(
    f.source.store.execution
      .list(taskId)
      .every((graph) => graph.steps.every((step) => step.hostId === "A")),
  ).toBe(true);
  expect(
    f.target.store.execution
      .list()
      .every((graph) => graph.steps.every((step) => step.hostId === "B")),
  ).toBe(true);
  expect(f.source.store.getTask(taskId, "owner")!.task.state).not.toBe("complete");
});

test("approved queue-canonical objective equals the actual target native witness identity", async () => {
  const f = await fixture();
  const taskId = await f.create([
    { id: "b1", hostId: "B", deps: [], objective: "  b1 report values\n" },
  ]);
  const stored = f.source.store.getTask(taskId, "owner")!;
  const objective = stored.approvedEnvelope!.steps[0].objective;
  expect(objective).toBe("b1 report values");
  const peer = [...f.peers.values()][0];
  const target = f.target.store.getTask(peer.grant.binding.targetTaskId, "owner")!;
  expect(target.approvedEnvelope).toEqual(stored.approvedEnvelope);
  f.target.queue.start();
  await vi.waitFor(() => expect(f.runs).toHaveLength(1));
  expect(f.runs[0].stepId).toBe(objective);
  f.runs[0].finish();
  await vi.waitFor(() => {
    const graph = f.target.store.execution.list(target.task.id)[0];
    const queued = f.target.queue.store.get(graph.parentId, graph.requestId)!.tasks[0];
    const witness = f.target.store.getExecutionWitness(queued.id, queued.messageId!, "owner");
    expect(queued.phase).toBe("completed");
    expect(witness?.objectiveDigest).toBe(hash(objective));
  });
  expect(f.starts).toEqual(["b1"]);
});

test("completed producer accessor requires the actual current queue generation and principal", async () => {
  const f = await fixture();
  const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }]);
  f.source.queue.start();
  await vi.waitFor(() => expect(f.runs).toHaveLength(1));
  f.runs[0].finish();
  await vi.waitFor(() =>
    expect(
      f.source.service.getCompletedProducerReceipt(taskId, "a1", f.authorities("A")),
    ).toBeTruthy(),
  );
  await f.source.service.settled();
  const original = f.source.service.getCompletedProducerReceipt(taskId, "a1", f.authorities("A"))!;
  f.source.ports.execution!.adaptation = {
    validate: async (_input, actor) => ({
      assertCurrent: actor.assertCurrent,
      assertAppliedCurrent: actor.assertCurrent,
    }),
  };
  const current = f.source.store.getTask(taskId, "owner")!.task;
  await f.source.service.adaptApproved(
    {
      taskId,
      expectedRevision: current.revision,
      expectedGeneration: 0,
      reason: "Correct within the approved resource",
      steps: current.proposal.steps.map((step) =>
        Object.assign({}, step, { objective: "a1 repair" }),
      ),
    },
    f.authorities("A", "bounded-repair", "coordinator"),
  );
  expect(
    f.source.service.getCompletedProducerReceipt(taskId, "a1", f.authorities("A")),
  ).toBeUndefined();
  await vi.waitFor(() =>
    expect(
      f.runs,
      JSON.stringify({
        phases: f.source.queue.store
          .list()
          .flatMap((batch) => batch.tasks)
          .map((queued) => ({ id: queued.id, phase: queued.phase })),
        task: f.source.store.getTask(taskId, "owner")?.task.failure,
        errors: [...f.executionErrors, ...f.preparationErrors].map((error) =>
          error instanceof Error ? error.stack : String(error),
        ),
      }),
    ).toHaveLength(2),
  );
  f.runs[1].finish();
  await vi.waitFor(() =>
    expect(
      f.source.service.getCompletedProducerReceipt(taskId, "a1", f.authorities("A")),
    ).toBeTruthy(),
  );
  const adapted = f.source.service.getCompletedProducerReceipt(taskId, "a1", f.authorities("A"))!;
  expect(adapted.witness.queueTaskId).not.toBe(original.witness.queueTaskId);
  expect(adapted.witness.messageId).toBe(f.runs[1].messageId);
  expect(adapted.witness.objectiveDigest).toBe(hash("a1 repair"));
  expect(() =>
    f.source.service.getCompletedProducerReceipt(taskId, "not-approved", f.authorities("A")),
  ).toThrow("MANAGER_SCOPE_INVALID");
  expect(() =>
    f.source.service.getCompletedProducerReceipt(taskId, "a1", {
      ...f.authorities("A"),
      principalKey: "device:other",
    }),
  ).toThrow("MANAGER_ACCESS_DENIED");
  await f.source.service.settled();
  f.sourceRevoked.value = true;
  expect(() =>
    f.source.service.getCompletedProducerReceipt(taskId, "a1", f.authorities("A")),
  ).toThrow("MANAGER_ACCESS_DENIED");
});

test("unknown target acknowledgement is read after reconnect without staging, enqueueing or native dispatch twice", async () => {
  const f = await fixture();
  f.dropNextReceipt();
  await expect(f.create([{ id: "b1", hostId: "B", deps: [] }])).rejects.toThrow(
    "Lost exact target acknowledgement",
  );
  const record = f.source.store.remote.list()[0];
  expect(record.phase).toBe("uncertain");
  const count = f.target.store.execution.list().length;
  f.changed(record.taskId);
  await f.source.service.settled();
  expect(f.source.store.remote.get(record.id)?.phase).toBe("published");
  expect(f.target.store.execution.list()).toHaveLength(count);
  expect(f.starts).toEqual(["b1"]);
  f.target.queue.start();
  await vi.waitFor(() => expect(f.runs).toHaveLength(1));
  f.runs[0].finish();
});

test("global concurrency one spans source and target queues", async () => {
  const f = await fixture();
  const taskId = await f.create(
    [
      { id: "a1", hostId: "A", deps: [] },
      { id: "b1", hostId: "B", deps: [] },
    ],
    1,
  );
  f.source.queue.start();
  f.target.queue.start();
  await vi.waitFor(() => expect(f.runs).toHaveLength(1));
  expect(f.starts).toEqual([]);
  f.runs[0].finish();
  await vi.waitFor(() => expect(f.runs).toHaveLength(2));
  expect(f.starts).toEqual(["b1"]);
  f.runs[1].finish();
  f.changed(taskId);
});

test("ordinary authority cannot mint delegated approval, reapprove it or edit its source-global proposal", async () => {
  const f = await fixture();
  const taskId = await f.create([{ id: "b1", hostId: "B", deps: [] }]);
  const peer = [...f.peers.values()][0];
  await expect(
    f.target.service.acceptDelegatedSubgraph(
      { managerId: f.target.managerId, stepIds: ["b1"] },
      peer,
      f.authorities("B"),
    ),
  ).rejects.toMatchObject({ code: "MANAGER_ACCESS_DENIED" });
  const target = f.target.store.getTask(peer.grant.binding.targetTaskId, "owner")!.task;
  await expect(
    f.target.service.handle(
      {
        action: "approve",
        taskId: target.id,
        expectedRevision: target.revision,
        proposalRevision: target.proposal.revision,
        proposalDigest: target.proposal.digest,
      },
      f.authorities("B"),
    ),
  ).rejects.toMatchObject({ code: "MANAGER_ACCESS_DENIED" });
  const { revision: _revision, digest: _digest, ...edit } = target.proposal;
  await expect(
    f.target.service.handle(
      {
        action: "updateProposal",
        taskId: target.id,
        expectedRevision: target.revision,
        proposal: edit,
      },
      f.authorities("B"),
    ),
  ).rejects.toMatchObject({ code: "MANAGER_ACCESS_DENIED" });
  expect(f.source.store.getTask(taskId, "owner")!.task.proposal).toEqual(target.proposal);
});

test("lease expiry denies exact target continuation and interrupts its expected run without affecting another task", async () => {
  const f = await fixture();
  const taskId = await f.create([{ id: "b1", hostId: "B", deps: [] }]);
  f.target.queue.start();
  await vi.waitFor(() => expect(f.runs).toHaveLength(1));
  const peer = [...f.peers.values()][0];
  f.lease.value = false;
  f.target.service.suspendDelegatedGrant(peer.grant.binding.grantId);
  await f.target.service.settled();
  await expect(
    f.target.service.readDelegatedSubgraph(peer, f.authorities("B", "read", "delegated")),
  ).rejects.toMatchObject({ code: "MANAGER_ACCESS_DENIED" });
  expect(f.target.store.getTask(peer.grant.binding.targetTaskId, "owner")!.task.state).toBe(
    "needs_input",
  );
  expect(f.source.store.getTask(taskId, "owner")!.task.approved).toBeDefined();
  expect(f.runs).toHaveLength(1);
});

test("peer suspension after queue stop durably cancels only the selected graph's waiting work", async () => {
  const f = await fixture();
  const affected = await f.create([{ id: "b1", hostId: "B", deps: [] }]);
  const other = await f.create([{ id: "b2", hostId: "B", deps: [] }]);
  const peer = [...f.peers.values()].find(
    (value) => value.grant.binding.sourceTaskId === affected,
  )!;
  const control = [...f.peers.values()].find(
    (value) => value.grant.binding.sourceTaskId === other,
  )!;
  const affectedGraph = f.target.store.execution.list(peer.grant.binding.targetTaskId)[0];
  const controlGraph = f.target.store.execution.list(control.grant.binding.targetTaskId)[0];
  f.target.queue.stop();
  f.withdrawLease(peer.grant.binding.grantId);
  f.target.service.suspendDelegatedGrant(peer.grant.binding.grantId);
  await f.target.service.settled();
  expect(
    f.target.queue.store.get(affectedGraph.parentId, affectedGraph.requestId)!.tasks[0].phase,
  ).toBe("cancelled");
  expect(
    f.target.queue.store.get(controlGraph.parentId, controlGraph.requestId)!.tasks[0].phase,
  ).toBe("queued");
  expect(f.target.store.getTask(peer.grant.binding.targetTaskId, "owner")!.task.state).toBe(
    "needs_input",
  );
  expect(f.target.store.getTask(control.grant.binding.targetTaskId, "owner")!.task.state).toBe(
    "queued",
  );
  expect(f.runs).toEqual([]);
  expect(() =>
    f.target.queue.cancelWaiting(controlGraph.parentId, controlGraph.requestId, 0),
  ).toThrow("shutting down");
});

test.each([false, true])(
  "same approved graph resumes its proven queued rows once; lost acknowledgement=%s",
  async (lostAcknowledgement) => {
    const f = await fixture();
    const taskId = await f.create([{ id: "b1", hostId: "B", deps: [] }]);
    const peer = [...f.peers.values()][0];
    const graph = f.target.store.execution.list(peer.grant.binding.targetTaskId)[0];
    const before = f.target.queue.store.get(graph.parentId, graph.requestId)!;
    f.withdrawLease(peer.grant.binding.grantId);
    f.target.service.suspendDelegatedGrant(peer.grant.binding.grantId);
    await f.target.service.settled();
    expect(f.runs).toHaveLength(0);
    const receipt = f.target.store.suspensions.list(graph.id)[0];
    expect(receipt.state).toBe("cancelled-proven");
    f.restoreLease(peer.grant.binding.grantId);
    if (lostAcknowledgement) f.dropNextResumeReceipt();
    f.changed(taskId);
    await f.source.service.settled();
    expect(f.resumes).toHaveLength(1);
    const input = f.resumes[0];
    const performed = f.peerFor(input);
    const actor = f.authorities("B", input.requestId, "delegated");
    expect(
      await f.target.service.hasResumedDelegatedOperation({ stepIds: ["b1"] }, performed, actor),
    ).toBe(true);
    expect(
      await f.target.service.hasResumedDelegatedOperation(
        { stepIds: ["b1"] },
        { ...performed, requestId: "never-executed-proof-request" },
        actor,
      ),
    ).toBe(false);
    expect(
      await f.target.service.hasResumedDelegatedOperation(
        { stepIds: ["b1"] },
        { ...performed, reservationId: "never-executed-proof-reservation" },
        actor,
      ),
    ).toBe(false);
    const resumed = f.target.queue.store.get(graph.parentId, graph.requestId)!;
    expect(resumed.tasks[0]).toMatchObject({
      id: before.tasks[0].id,
      agentId: before.tasks[0].agentId,
      phase: "queued",
      attempts: before.tasks[0].attempts,
    });
    expect(resumed.id).toBe(before.id);
    expect(resumed.digest).toBe(before.digest);
    expect(resumed.tasks[0].messageId).toBeUndefined();
    f.changed(taskId);
    await f.source.service.settled();
    expect(f.resumes).toHaveLength(1);
    expect(f.starts).toEqual(["b1"]);
    f.target.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() =>
      expect(f.target.queue.store.get(graph.parentId, graph.requestId)!.tasks[0].phase).toBe(
        "completed",
      ),
    );
    expect(
      await f.target.service.hasResumedDelegatedOperation({ stepIds: ["b1"] }, performed, actor),
    ).toBe(true);
    expect(f.target.store.execution.list(peer.grant.binding.targetTaskId)).toHaveLength(1);
    expect(f.runs).toHaveLength(1);
  },
);

test.each(["stop", "dispose"] as const)(
  "peer suspension after queue %s interrupts only the captured actual run and drains cleanup",
  async (shutdown) => {
    const f = await fixture();
    const taskId = await f.create([{ id: "b1", hostId: "B", deps: [] }]);
    f.target.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    const peer = [...f.peers.values()][0];
    const interrupt = vi.spyOn(f.target.ports.execution!.delegated!, "interruptSuspended");
    f.target.queue[shutdown]();
    f.withdrawLease(peer.grant.binding.grantId);
    f.target.service.suspendDelegatedGrant(peer.grant.binding.grantId);
    await f.target.service.settled();
    await vi.waitFor(() => expect(f.executionErrors).toHaveLength(1));
    expect(interrupt).toHaveBeenCalledTimes(1);
    expect(interrupt.mock.calls[0][1]).toEqual({
      taskId: peer.grant.binding.targetTaskId,
      agentId: f.runs[0].agentId,
      clientMessageId: f.runs[0].messageId,
    });
    f.target.service.suspendDelegatedGrant(peer.grant.binding.grantId);
    await f.target.service.settled();
    expect(interrupt).toHaveBeenCalledTimes(1);
    expect(f.runs).toHaveLength(1);
    expect(f.source.store.getTask(taskId, "owner")!.task.approved).toBeDefined();
    expect(f.target.store.getTask(peer.grant.binding.targetTaskId, "owner")!.task.state).toBe(
      "needs_input",
    );
  },
);

test("missing enrollment remains a safe reserved prerequisite and link arrival dispatches once", async () => {
  const f = await fixture();
  let available = false;
  f.source.ports.execution!.remote!.prepare = async () => {
    if (!available) throw new ManagerError("MANAGER_UNAVAILABLE");
  };
  await expect(f.create([{ id: "b1", hostId: "B", deps: [] }])).rejects.toMatchObject({
    code: "MANAGER_UNAVAILABLE",
  });
  const record = f.source.store.remote.list()[0];
  expect(record.phase).toBe("reserved");
  expect(f.target.store.execution.list()).toEqual([]);
  expect(f.starts).toEqual([]);
  available = true;
  f.changed(record.taskId);
  await f.source.service.settled();
  expect(f.source.store.remote.get(record.id)?.phase).toBe("published");
  expect(f.starts).toEqual(["b1"]);
});

test("human approval before enrollment is acknowledged durably and exact metadata survives restore until a real link wake", async () => {
  const f = await fixture();
  let enrolled = false;
  const restore = f.source.ports.execution!.restoreAuthority;
  f.source.ports.execution!.restoreAuthority = async (...input) => {
    const actor = await restore(...input);
    if (!enrolled && input[2].steps.some((step) => step.hostId === "B"))
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    return actor;
  };
  const taskId = await f.create([{ id: "b1", hostId: "B", deps: [] }]);
  const pending = f.source.store.getTask(taskId, "owner")!;
  expect(pending.task.state).toBe("needs_input");
  expect(pending.task.failure?.code).toBe("MANAGER_UNAVAILABLE");
  expect(pending.approvedEnvelope).toEqual(pending.task.proposal);
  expect(pending.durablePrincipal?.principalId).toBe("human-A");
  expect(f.source.store.remote.list(taskId)).toEqual([]);
  expect(f.target.store.execution.list()).toEqual([]);
  const ordinaryLocal = await f.create([{ id: "a1", hostId: "A", deps: [] }]);
  expect(f.source.store.execution.list(ordinaryLocal)).toHaveLength(1);
  f.source.service.dispose();
  f.source.service = new ManagerService(f.source.ports);
  f.source.replaceService(f.source.service);
  await f.source.service.restore();
  await f.source.service.settled();
  expect(f.source.store.getTask(taskId, "owner")!.task.failure?.code).toBe("MANAGER_UNAVAILABLE");
  expect(f.source.store.remote.list(taskId)).toEqual([]);
  expect(f.starts).toEqual([]);
  enrolled = true;
  f.changed(taskId);
  await f.source.service.settled();
  expect(f.starts).toEqual(["b1"]);
  expect(f.source.store.remote.list(taskId)[0].phase).toBe("published");
  const admitted = f.source.store.getTask(taskId, "owner")!;
  expect(admitted.approvedEnvelope).toEqual(pending.approvedEnvelope);
  expect(admitted.task.approved).toEqual(pending.task.approved);
  expect(admitted.durablePrincipal).toEqual(pending.durablePrincipal);
  expect(f.source.store.execution.list(ordinaryLocal)).toHaveLength(1);
  f.changed(taskId);
  await f.source.service.settled();
  expect(f.starts).toEqual(["b1"]);
  f.target.queue.start();
  await vi.waitFor(() => expect(f.runs.map((run) => run.stepId)).toEqual(["b1"]));
  f.runs[0].finish();
});

test.each(["cancel", "revoke"] as const)(
  "pending metadata cannot turn a later link into dispatch after %s",
  async (stop) => {
    const f = await fixture();
    let enrolled = false;
    const restore = f.source.ports.execution!.restoreAuthority;
    f.source.ports.execution!.restoreAuthority = async (...input) => {
      const actor = await restore(...input);
      if (!enrolled) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      return actor;
    };
    const taskId = await f.create([{ id: "b1", hostId: "B", deps: [] }]);
    const approved = f.source.store.getTask(taskId, "owner")!;
    if (stop === "cancel")
      await f.source.service.handle(
        { action: "cancel", taskId, expectedRevision: approved.task.revision },
        f.authorities("A"),
      );
    else f.sourceRevoked.value = true;
    enrolled = true;
    f.changed(taskId);
    await f.source.service.settled();
    expect(f.starts).toEqual([]);
    expect(f.source.store.remote.list(taskId)).toEqual([]);
    expect(f.target.store.execution.list()).toEqual([]);
    expect(f.source.store.getTask(taskId, "owner")!.task.approved).toEqual(approved.task.approved);
    expect(f.source.store.getTask(taskId, "owner")!.task.state).toBe(
      stop === "cancel" ? "cancelled" : "needs_input",
    );
  },
);

test("typed unavailable after a real target acceptance remains uncertain and is inspected without resending", async () => {
  const f = await fixture();
  const remote = f.source.ports.execution!.remote!;
  const start = remote.start;
  remote.start = async (...input) => {
    await start(...input);
    throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
  };
  await expect(f.create([{ id: "b1", hostId: "B", deps: [] }])).rejects.toMatchObject({
    code: "MANAGER_PEER_UNAVAILABLE",
  });
  const operation = f.source.store.remote.list()[0];
  expect(operation.phase).toBe("uncertain");
  expect(f.target.store.execution.list()).toHaveLength(1);
  f.changed(operation.taskId);
  await f.source.service.settled();
  expect(f.source.store.remote.get(operation.id)?.phase).toBe("published");
  expect(f.starts).toEqual(["b1"]);
  expect(f.target.store.execution.list()).toHaveLength(1);
});

test("overlapping link retry and approval can reserve only one remote start", async () => {
  const f = await fixture();
  const ready = deferred<void>();
  let prepares = 0;
  f.source.ports.execution!.remote!.prepare = async () => {
    prepares++;
    await ready.promise;
  };
  const approval = f.create([{ id: "b1", hostId: "B", deps: [] }]);
  await vi.waitFor(() => expect(f.source.store.remote.list()).toHaveLength(1));
  const record = f.source.store.remote.list()[0];
  f.changed(record.taskId);
  try {
    for (let turn = 0; turn < 50; turn++) await new Promise((resolve) => setImmediate(resolve));
    expect(prepares).toBe(1);
  } finally {
    ready.resolve();
  }
  await approval;
  await f.source.service.settled();
  expect(f.starts).toEqual(["b1"]);
  expect(f.target.store.execution.list()).toHaveLength(1);
});

test.each(["source", "target"] as const)(
  "current %s human revocation prevents target native dispatch",
  async (revoked) => {
    const f = await fixture();
    await f.create([{ id: "b1", hostId: "B", deps: [] }]);
    (revoked === "source" ? f.sourceRevoked : f.targetRevoked).value = true;
    f.target.queue.start();
    const graph = f.target.store.execution.list()[0];
    await vi.waitFor(() =>
      expect(f.target.queue.store.get(graph.parentId, graph.requestId)?.tasks[0].phase).toBe(
        "failed",
      ),
    );
    expect(f.runs).toEqual([]);
  },
);

test("delegated native local Owner uses explicit local-owner queue actor; unknown paired references and ordinary sentinel IDs deny", async () => {
  const local = await fixture("local-owner");
  await local.create([{ id: "b1", hostId: "B", deps: [] }]);
  local.target.queue.start();
  await vi.waitFor(() => expect(local.runs).toHaveLength(1));
  expect(
    local.actors
      .filter((admission) => admission.hostId === "B")
      .every((admission) => admission.actor.kind === "local-owner"),
  ).toBe(true);
  expect(local.target.store.execution.list()[0].principal.principalId).toBe("local-owner");
  local.runs[0].finish();
  const unknown = await fixture("unknown-paired");
  await expect(unknown.create([{ id: "b1", hostId: "B", deps: [] }])).rejects.toThrow(
    "MANAGER_ACCESS_DENIED",
  );
  expect(unknown.target.store.execution.list()).toHaveLength(0);
  expect(unknown.runs).toHaveLength(0);
  const ordinary = await fixture("human-B", "local-owner");
  await expect(ordinary.create([{ id: "a1", hostId: "A", deps: [] }])).rejects.toThrow(
    "MANAGER_ACCESS_DENIED",
  );
  expect(
    ordinary.actors.some(
      (admission) =>
        admission.actor.kind === "principal" && admission.actor.principalId === "local-owner",
    ),
  ).toBe(true);
  expect(ordinary.runs).toHaveLength(0);
});

test("delegation and unknown reservations survive reopening with original actor and global envelope", async () => {
  const f = await fixture();
  f.dropNextReceipt();
  await expect(f.create([{ id: "b1", hostId: "B", deps: [] }])).rejects.toThrow();
  const original = f.source.store.remote.list()[0];
  const peer = [...f.peers.values()][0];
  for (const host of f.hosts.values()) {
    host.service.dispose();
    await host.service.settled();
    host.store.close();
  }
  const source = new ManagerStore(path.join(f.directory, "A.sqlite"), "A");
  const target = new ManagerStore(path.join(f.directory, "B.sqlite"), "B");
  try {
    expect(source.remote.get(original.id)?.phase).toBe("uncertain");
    const task = target.getTask(peer.grant.binding.targetTaskId, "owner")!;
    expect(task.durablePrincipal?.principalId).toBe("human-B");
    expect(task.task.delegated?.sourceTaskId).toBe(original.taskId);
    expect(task.approvedEnvelope).toEqual(
      source.getTask(original.taskId, "owner")!.approvedEnvelope,
    );
    expect(target.execution.list()).toHaveLength(1);
    expect(target.listApprovedPeerTasks()).toEqual([]);
  } finally {
    source.close();
    target.close();
  }
});

async function prepareRemoteReviewer(
  f: Awaited<ReturnType<typeof fixture>>,
  persistOriginal = true,
) {
  const file = path.join(f.directory, "report.txt");
  await writeFile(file, "Actual fixture output");
  const reader = createManagerReviewService({
    inspectAgent: async () => undefined,
    readDeliverable: async () => ({ bytes: await readFile(file), revision: "file-revision" }),
    revalidateSources: async () => [],
    readReviewEvidence: async () => undefined,
    assertInspectionCurrent: (_task, receipt) => {
      if (
        receipt.outputs.some(
          (output) => output.deliverable.digest !== hash(readFileSync(file, "utf8")),
        )
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
    },
    async assertEvidenceCurrent() {
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    },
  });
  f.source.ports.execution!.assertInspectionCurrent = (task, receipt, actor) => {
    actor.assertCurrent();
    if (
      receipt.taskId !== task.id ||
      receipt.resultRevision !== task.resultRevision ||
      receipt.outputs.some(
        (output) => output.deliverable.digest !== hash(readFileSync(file, "utf8")),
      )
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
  };
  let dispatch: ManagerPeerReviewDispatch | undefined;
  let reviewError: unknown;
  f.source.ports.execution!.prepareReviewObjective = async (task, attemptId, authority) => {
    try {
      return await reader.prepareReview(task, attemptId, authority);
    } catch (error) {
      reviewError = error;
      throw error;
    }
  };
  f.target.ports.execution!.delegated!.validateReview = async (_association, packet, authority) => {
    const source = f.source.store.getTask(packet.sourceTask.id, "owner")!.task;
    const assertCurrent = () => {
      authority.assertCurrent();
      f.authorities("A").assertCurrent();
      if (
        source.proposal.digest !== packet.sourceTask.proposal.digest ||
        source.resultRevision !== packet.sourceTask.resultRevision ||
        packet.inspection.outputs.some(
          (output) => output.deliverable.digest !== hash(readFileSync(file, "utf8")),
        )
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
    };
    assertCurrent();
    return {
      assertCurrent,
      producers: f.source.store.execution
        .list(source.id)
        .filter((graph) => graph.role === "producer")
        .flatMap((graph) => graph.steps.map((step) => step.inspection!)),
    };
  };
  f.source.ports.execution!.remote!.startReview = async (input, authority) => {
    try {
      authority.assertCurrent();
      const peer = f.peerFor(input);
      const actor = f.authorities("B", input.requestId, "delegated");
      await f.target.service.associateDelegatedTask({ managerId: f.target.managerId }, peer, actor);
      const target = await f.target.service.readDelegatedTask(peer, actor);
      dispatch = sealManagerPeerReviewDispatch({
        version: 1,
        kind: "review-dispatch",
        binding: peer.grant.binding,
        association: target.association,
        sourceTask: input.task,
        attemptId: input.attemptId,
        inspection: input.inspectionReceipt,
        objective: input.objective,
        producerPlacements: input.dependencies.map((receipt) => receipt.inspection.placement),
        producerWitnesses: input.dependencies.map((receipt) => receipt.witness),
        producerStepIds: input.dependencies.map((receipt) => receipt.stepId),
      });
      const remote = f.source.store.remote
        .list(input.task.id)
        .find((record) => record.role === "reviewer" && record.requestId === input.attemptId)!;
      if (persistOriginal)
        dispatch = f.source.store.remote.prepareReviewDispatch(
          remote.id,
          dispatch,
          authority.principalKey,
        );
      await f.target.service.acceptDelegatedReview(
        { managerId: f.target.managerId, packet: dispatch },
        peer,
        actor,
      );
      return {
        snapshot: await f.target.service.readDelegatedSubgraph(peer, actor),
        assertCurrent: peer.assertCurrent,
      };
    } catch (error) {
      reviewError = error;
      throw error;
    }
  };
  f.source.ports.execution!.remote!.qualifyReview = async () => {
    throw new ManagerError("MANAGER_REVIEW_REQUIRED");
  };
  return {
    reader,
    get dispatch() {
      return dispatch;
    },
    get error() {
      return reviewError;
    },
  };
}

test("reserved old negative remote read abstains before restoration without changing the exact task or diagnostic", async () => {
  const f = await fixture();
  const prepared = await prepareRemoteReviewer(f);
  const reached = deferred<void>();
  const release = deferred<void>();
  const controller = Reflect.get(f.source.service, "execution") as ManagerExecutionController;
  let qualifications = 0;
  f.source.ports.execution!.remote!.qualifyReview = async (input, snapshot) => {
    qualifications++;
    return {
      attemptId: snapshot.reviewerWitness!.queueTaskId,
      resultRevision: input.task.resultRevision,
      status: "needs_rework",
      reviewer: snapshot.reviewer!.placement,
      turnId: snapshot.reviewerWitness!.turnId,
      itemId: snapshot.reviewerWitness!.assistant.itemId,
      evidenceDigest: managerDigest(snapshot.reviewerWitness),
      outputDigests: input.task.deliverables.map((output) => output.digest),
      summary:
        "Controller metadata fixture; independent native verdict qualification belongs to receiving checks",
    };
  };
  try {
    const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }], null, "B");
    f.source.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() =>
      expect(f.target.store.execution.list().some((record) => record.role === "reviewer")).toBe(
        true,
      ),
    );
    f.target.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(2));
    f.runs[1].finish();
    await f.target.service.settled();
    await vi.waitFor(() =>
      expect(f.source.store.getTask(taskId, "owner")?.task.review?.status).toBe("needs_rework"),
    );
    await f.source.service.settled();
    const current = f.source.store.getTask(taskId, "owner")!;
    const qualified = qualifications;
    const read = f.source.ports.execution!.remote!.read;
    let once = true;
    // Hold the actual status read BEFORE the controller's restore-to-in_review write.
    f.source.ports.execution!.remote!.read = async (...args) => {
      const actual = await read(...args);
      if (once && actual?.snapshot.reviewerWitness) {
        once = false;
        reached.resolve();
        await release.promise;
      }
      return actual;
    };
    f.changed(taskId);
    await reached.promise;
    const joining = controller.withAdaptationAdmission(
      current,
      f.authorities("A", "negative-remote-claim", "coordinator"),
      f.authorities("A", "restore", "continuation"),
      async (admission) => {
        admission.assertCurrent();
        expect(f.source.store.getTask(taskId, "owner")).toEqual(current);
        expect(qualifications).toBe(qualified);
        expect(f.runs).toHaveLength(2);
      },
    );
    await vi.waitFor(() => expect(Reflect.get(controller, "adaptationClaims").size).toBe(1));
    release.resolve();
    await joining;
    expect(f.source.store.getTask(taskId, "owner")).toEqual(current);
    expect(
      f.source.store.remote.list(taskId).find((record) => record.role === "reviewer")
        ?.reviewDispatch,
    ).toEqual(prepared.dispatch);
    // The unit claim intentionally has no metadata successor; stop before its legitimate deferred wake.
    f.source.service.dispose();
  } finally {
    release.resolve();
    prepared.reader.close();
    await prepared.reader.settled();
  }
});

test("a recorded remote rejection is not qualified again or reopened by a later reconcile", async () => {
  const f = await fixture();
  const prepared = await prepareRemoteReviewer(f);
  let qualifications = 0;
  f.source.ports.execution!.remote!.qualifyReview = async (input, snapshot) => {
    qualifications++;
    return {
      attemptId: snapshot.reviewerWitness!.queueTaskId,
      resultRevision: input.task.resultRevision,
      status: "needs_rework",
      reviewer: snapshot.reviewer!.placement,
      turnId: snapshot.reviewerWitness!.turnId,
      itemId: snapshot.reviewerWitness!.assistant.itemId,
      evidenceDigest: managerDigest(snapshot.reviewerWitness),
      outputDigests: input.task.deliverables.map((output) => output.digest),
      summary: "Controller metadata fixture rejection",
    };
  };
  try {
    const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }], null, "B");
    f.source.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() =>
      expect(f.target.store.execution.list().some((record) => record.role === "reviewer")).toBe(
        true,
      ),
    );
    f.target.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(2));
    f.runs[1].finish();
    await f.target.service.settled();
    await vi.waitFor(() =>
      expect(f.source.store.getTask(taskId, "owner")?.task.review?.status).toBe("needs_rework"),
    );
    await f.source.service.settled();
    // A repair reads this task and then claims it; its revision must not move in between.
    const rejected = f.source.store.getTask(taskId, "owner")!;
    const qualified = qualifications;
    f.changed(taskId);
    await f.source.service.settled();
    expect(f.source.store.getTask(taskId, "owner")).toEqual(rejected);
    expect(qualifications).toBe(qualified);
    expect(f.runs).toHaveLength(2);
  } finally {
    prepared.reader.close();
    await prepared.reader.settled();
  }
});

test("reserved old negative refresh rereads actual reviewer observations after held output expiry without tuple drift", async () => {
  const f = await fixture();
  const prepared = await prepareRemoteReviewer(f);
  const controller = Reflect.get(f.source.service, "execution") as ManagerExecutionController;
  const epoch = { value: 0 };
  const remote = f.source.ports.execution!.remote!;
  const read = remote.read;
  remote.read = async (...args) => {
    const actual = await read(...args);
    if (!actual) return actual;
    const captured = epoch.value;
    return {
      snapshot: actual.snapshot,
      assertCurrent() {
        actual.assertCurrent();
        if (captured !== epoch.value) throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
      },
    };
  };
  remote.qualifyReview = async (input, snapshot) => ({
    attemptId: snapshot.reviewerWitness!.queueTaskId,
    resultRevision: input.task.resultRevision,
    status: "needs_rework",
    reviewer: snapshot.reviewer!.placement,
    turnId: snapshot.reviewerWitness!.turnId,
    itemId: snapshot.reviewerWitness!.assistant.itemId,
    evidenceDigest: managerDigest(snapshot.reviewerWitness),
    outputDigests: input.task.deliverables.map((output) => output.digest),
    summary: "Native receipt metadata fixture; verdict qualification has its own owner tests",
  });
  const tail = deferred<void>();
  const resumeTail = deferred<void>();
  const output = deferred<void>();
  const resumeOutput = deferred<void>();
  try {
    const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }], null, "B");
    f.source.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() =>
      expect(f.target.store.execution.list().some((row) => row.role === "reviewer")).toBe(true),
    );
    f.target.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(2));
    f.runs[1].finish();
    await f.target.service.settled();
    await vi.waitFor(() =>
      expect(f.source.store.getTask(taskId, "owner")!.task.review?.status).toBe("needs_rework"),
    );
    await f.source.service.settled();
    const original = f.source.store.getTask(taskId, "owner")!;
    const actualRead = remote.read;
    let once = true;
    remote.read = async (...args) => {
      const actual = await actualRead(...args);
      if (once && actual?.snapshot.reviewerWitness) {
        once = false;
        tail.resolve();
        await resumeTail.promise;
      }
      return actual;
    };
    const inspect = f.source.ports.execution!.inspectResult;
    let outputOnce = true;
    f.source.ports.execution!.inspectResult = async (...args) => {
      const actual = await inspect(...args);
      await readFile(path.join(f.directory, "report.txt"));
      if (outputOnce) {
        outputOnce = false;
        output.resolve();
        await resumeOutput.promise;
      }
      return actual;
    };
    f.changed(taskId);
    await tail.promise;
    const originalObserve = f.source.store.remote.observe;
    const observeCallers: Array<{
      recordId: string;
      role?: string;
      phase?: string;
      metadataError?: string;
      frames: string[];
    }> = [];
    const observe = vi.spyOn(f.source.store.remote, "observe").mockImplementation(function (
      this: ManagerStore["remote"],
      ...args: Parameters<typeof originalObserve>
    ) {
      if (observeCallers.length < 8) {
        const frames = (new Error().stack ?? "")
          .split("\n")
          .flatMap((line) => {
            const normalized = line.replaceAll("\\", "/");
            const location = normalized.indexOf("/app/packages/");
            if (location < 0) return [];
            const open = normalized.lastIndexOf("(", location);
            const prefix = open < 0 ? "at " : normalized.slice(0, open + 1).trim();
            return [prefix + normalized.slice(location + 1)];
          })
          .slice(0, 8);
        const entry: (typeof observeCallers)[number] = { recordId: args[0], frames };
        try {
          const actualRecord = this.get(args[0]);
          entry.role = actualRecord?.role;
          entry.phase = actualRecord?.phase;
        } catch (error) {
          entry.metadataError = error instanceof Error ? error.name : typeof error;
        }
        observeCallers.push(entry);
      }
      return originalObserve.apply(this, args);
    });
    const originalActor = f.authorities("A", "restore", "continuation");
    const joining = controller.withAdaptationAdmission(
      original,
      f.authorities("A", "expired-negative-claim", "coordinator"),
      originalActor,
      async (admission) => {
        admission.assertCurrent();
        expect(f.source.store.getTask(taskId, "owner")).toEqual(original);
        // Ordinary predecessor reconciliation owns its cache writes. This window owns only the API read.
        observe.mockClear();
        observeCallers.length = 0;
        const captured = await f.source.service.readExecutionObservations(
          original.task,
          originalActor,
        );
        captured.assertCurrent();
        expect(
          observe,
          JSON.stringify({ calls: observe.mock.calls.length, observeCallers }),
        ).not.toHaveBeenCalled();
        expect(f.source.store.getTask(taskId, "owner")).toEqual(original);
        admission.assertCurrent();
      },
    );
    await vi.waitFor(() => expect(Reflect.get(controller, "adaptationClaims").size).toBe(1));
    resumeTail.resolve();
    await output.promise;
    epoch.value++;
    resumeOutput.resolve();
    await joining;
    expect(f.source.store.getTask(taskId, "owner")).toEqual(original);
    expect(f.runs).toHaveLength(2);
    expect(f.resumes).toHaveLength(0);
    f.source.service.dispose();
  } finally {
    resumeTail.resolve();
    resumeOutput.resolve();
    prepared.reader.close();
    await prepared.reader.settled();
  }
});

test("ordinary passed remote review reconnect still restores in_review and keeps its outcome and final fence", async () => {
  const f = await fixture();
  const prepared = await prepareRemoteReviewer(f);
  let qualified = 0;
  let outcomes = 0;
  let finalFences = 0;
  // Trusted metadata-unit ports isolate progress; actual native outcome acceptance is independently qualified.
  f.source.ports.execution!.remote!.qualifyReview = async (input, snapshot) => {
    qualified++;
    expect(input.task.state).toBe("in_review");
    expect(f.source.store.getTask(input.task.id, "owner")!.task.state).toBe("in_review");
    return {
      attemptId: snapshot.reviewerWitness!.queueTaskId,
      resultRevision: input.task.resultRevision,
      status: "passed",
      reviewer: snapshot.reviewer!.placement,
      turnId: snapshot.reviewerWitness!.turnId,
      itemId: snapshot.reviewerWitness!.assistant.itemId,
      evidenceDigest: managerDigest(snapshot.reviewerWitness),
      outputDigests: input.task.deliverables.map((output) => output.digest),
      summary: "Controller reconnect fixture",
    };
  };
  f.source.ports.execution!.verifyOutcome = async (task, _outputs, _review, actor) => {
    outcomes++;
    actor.assertCurrent();
    expect(f.source.store.getTask(task.id, "owner")!.task.state).toBe("in_review");
  };
  f.source.ports.execution!.assertOutcomeCurrent = async (task, _outputs, _review, actor) => {
    finalFences++;
    f.source.ports.execution!.assertInspectionCurrent!(task, prepared.dispatch!.inspection, actor);
  };
  try {
    const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }], null, "B");
    f.source.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() =>
      expect(f.target.store.execution.list().some((record) => record.role === "reviewer")).toBe(
        true,
      ),
    );
    await f.source.service.settled();
    const before = f.source.store.getTask(taskId, "owner")!;
    progressTask(f.source.store, before, "actual-reconnect-progress", { state: "needs_input" });
    f.target.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(2));
    f.runs[1].finish();
    await vi.waitFor(() =>
      expect(f.source.store.getTask(taskId, "owner")!.task.state).toBe("complete"),
    );
    expect(qualified).toBeGreaterThan(0);
    expect(outcomes).toBe(1);
    expect(finalFences).toBe(1);
    expect(f.resumes).toHaveLength(0);
    expect(f.runs).toHaveLength(2);
  } finally {
    prepared.reader.close();
    await prepared.reader.settled();
  }
});

test("original remote reviewer packet survives actual source progress and reopen and cannot be resealed or reassociated", async () => {
  const f = await fixture();
  const prepared = await prepareRemoteReviewer(f);
  try {
    const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }], null, "B");
    f.source.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() =>
      expect(
        f.source.store.remote
          .list(taskId)
          .some((record) => record.role === "reviewer" && record.phase === "published"),
      ).toBe(true),
    );
    const remote = f.source.store.remote.list(taskId).find((record) => record.role === "reviewer")!;
    const original = f.source.store.remote.readReviewDispatch(remote.id, "owner")!;
    expect(original).toEqual(prepared.dispatch);
    const stored = f.source.store.getTask(taskId, "owner")!;
    progressTask(f.source.store, stored, "waiting-on-native-peer", {
      state: "needs_input",
      failure: {
        code: "MANAGER_UNAVAILABLE",
        message: "The original reviewer is waiting for the approved peer.",
      },
    });
    const current = f.source.store.getTask(taskId, "owner")!;
    expect(current.task.revision).toBeGreaterThan(original.sourceTask.revision);
    expect(f.source.store.remote.prepareReviewDispatch(remote.id, original, "owner")).toEqual(
      original,
    );
    const reopened = new ManagerStore(path.join(f.directory, "A.sqlite"), "A");
    try {
      expect(reopened.remote.readReviewDispatch(remote.id, "owner")).toEqual(original);
      expect(reopened.remote.prepareReviewDispatch(remote.id, original, "owner")).toEqual(original);
      expect(() => reopened.remote.readReviewDispatch(remote.id, "device:unrelated")).toThrow(
        "MANAGER_ACCESS_DENIED",
      );
      const { packetDigest: _packetDigest, ...body } = original;
      const resealed = sealManagerPeerReviewDispatch({ ...body, sourceTask: current.task });
      expect(resealed.packetDigest).not.toBe(original.packetDigest);
      expect(() => reopened.remote.prepareReviewDispatch(remote.id, resealed, "owner")).toThrow(
        "MANAGER_RESULT_STALE",
      );
      expect(() =>
        reopened.remote.prepareReviewDispatch(
          remote.id,
          sealManagerPeerReviewDispatch({
            ...body,
            binding: { ...body.binding, targetHostId: "other-host" },
          }),
          "owner",
        ),
      ).toThrow("MANAGER_SCOPE_INVALID");
      const {
        version: _version,
        id: _id,
        phase: _phase,
        snapshot: _snapshot,
        reviewDispatch: _dispatch,
        ...reservation
      } = remote;
      expect(reopened.remote.reserve(reservation).reviewDispatch).toEqual(original);
      expect(reopened.remote.readReviewDispatch(remote.id, "owner")).toEqual(original);
    } finally {
      reopened.close();
    }
    expect(f.target.store.execution.list()).toHaveLength(1);
    expect(f.runs).toHaveLength(1);
  } finally {
    prepared.reader.close();
    await prepared.reader.settled();
  }
});

test.each(["result", "deliverable"] as const)(
  "modern original reviewer proof permits same-work progress/reopen but denies changed %s with the same execution ref",
  async (change) => {
    const f = await fixture();
    const prepared = await prepareRemoteReviewer(f);
    try {
      const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }], null, "B");
      f.source.queue.start();
      await vi.waitFor(() => expect(f.runs).toHaveLength(1));
      f.runs[0].finish();
      await vi.waitFor(() => expect(prepared.dispatch).toBeDefined());
      await f.source.service.settled();
      const stored = f.source.store.getTask(taskId, "owner")!;
      progressTask(f.source.store, stored, "prepare-private-modern-result", {
        resultRevision: stored.task.resultRevision + 1,
      });
      const actor = f.authorities("A");
      const current = f.source.service.getEffectiveExecution(taskId, actor);
      const terminal = f.source.service.getProducerTerminal(taskId, "a1", actor)!;
      expect(terminal.terminal.kind).toBe("completed");
      const { inspectionReceipt: inspection } = await prepared.reader.prepareReview(
        current.task,
        "modern-private-review-proof",
        actor,
      );
      const context = createManagerPeerExecutionReviewContext(
        { proposal: current.approvedEnvelope, generation: 0 },
        [terminal],
      );
      const packet = sealManagerPeerExecutionPacket<ManagerPeerExecutionReviewDispatch>({
        version: 1,
        kind: "execution-review-dispatch",
        binding: prepared.dispatch!.binding,
        association: prepared.dispatch!.association,
        sourceTask: current.task,
        execution: current.execution,
        producerTerminals: [terminal],
        attemptId: inspection.attemptId,
        inspection,
        objective: createManagerExecutionReviewPrompt(
          current.task,
          inspection.attemptId,
          inspection,
          context,
        ),
      });
      // Private journal admission uses real producer/bytes/inspection owners; this does not dispatch a modern reviewer.
      const record = f.source.store.remote.reserve({
        taskId,
        managerId: current.task.managerId,
        principal: actor.durablePrincipal!,
        proposalRevision: current.task.proposal.revision,
        proposalDigest: current.task.proposal.digest,
        hostId: packet.binding.targetHostId,
        projectId: packet.binding.targetProjectId,
        workspaceId: packet.binding.targetWorkspaceId,
        stepIds: [],
        requestId: packet.attemptId,
        role: "reviewer",
        resultRevision: current.task.resultRevision,
        execution: current.execution,
        inspectionReceipt: inspection,
        objective: packet.objective,
      });
      f.source.store.remote.prepareExecutionDispatch(record.id, packet, "owner");
      const input = {
        operation: "acceptReview" as const,
        requestId: packet.attemptId,
        packetDigest: packet.packetDigest,
      };
      f.source.store.remote.reserveExecutionOperation(record.id, input, "owner");
      const proofInput = { ...input, recordId: record.id };
      const proof = f.source.service.getExecutionOperationForProof(proofInput, actor);
      progressTask(f.source.store, f.source.store.getTask(taskId, "owner")!, "same-work-wait", {
        state: "needs_input",
      });
      expect(() => proof.assertCurrent()).not.toThrow();
      const reopened = new ManagerStore(path.join(f.directory, "A.sqlite"), "A");
      try {
        expect(reopened.remote.readExecutionDispatch(record.id, "owner")).toEqual(packet);
        const latest = f.source.store.getTask(taskId, "owner")!;
        const changes =
          change === "result"
            ? { resultRevision: latest.task.resultRevision + 1 }
            : {
                deliverables: latest.task.deliverables.map((output) => ({
                  ...output,
                  revision: "changed-actual-file",
                  digest: hash("Changed actual fixture output"),
                })),
              };
        if (change === "deliverable")
          await writeFile(path.join(f.directory, "report.txt"), "Changed actual fixture output");
        progressTask(f.source.store, latest, "changed-modern-work", changes);
        expect(f.source.service.getEffectiveExecution(taskId, actor).execution).toEqual(
          current.execution,
        );
        expect(() => reopened.remote.readExecutionDispatch(record.id, "owner")).toThrow(
          "MANAGER_RESULT_STALE",
        );
        expect(() => proof.assertCurrent()).toThrow("MANAGER_RESULT_STALE");
        expect(() => f.source.service.getExecutionOperationForProof(proofInput, actor)).toThrow(
          "MANAGER_RESULT_STALE",
        );
        expect(reopened.remote.get(record.id)!.executionReviewDispatch).toEqual(packet);
      } finally {
        reopened.close();
      }
      expect(f.runs).toHaveLength(1);
    } finally {
      prepared.reader.close();
      await prepared.reader.settled();
    }
  },
);

test("legacy missing original reviewer packet cannot be reconstructed after native acceptance or used to resume", async () => {
  const f = await fixture();
  const prepared = await prepareRemoteReviewer(f, false);
  try {
    const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }], null, "B");
    f.source.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() =>
      expect(
        f.source.store.remote
          .list(taskId)
          .some((record) => record.role === "reviewer" && record.phase === "published"),
      ).toBe(true),
    );
    const remote = f.source.store.remote.list(taskId).find((record) => record.role === "reviewer")!;
    expect(f.source.store.remote.readReviewDispatch(remote.id, "owner")).toBeNull();
    expect(() =>
      f.source.store.remote.prepareReviewDispatch(remote.id, prepared.dispatch!, "owner"),
    ).toThrow("MANAGER_REVIEW_REQUIRED");
    const peer = [...f.peers.values()][0];
    f.withdrawLease(peer.grant.binding.grantId);
    f.target.service.suspendDelegatedGrant(peer.grant.binding.grantId);
    await f.target.service.settled();
    f.restoreLease(peer.grant.binding.grantId);
    f.changed(taskId);
    await f.source.service.settled();
    expect(f.resumes).toHaveLength(0);
    expect(f.source.store.getTask(taskId, "owner")!.task.failure?.code).toBe(
      "MANAGER_REVIEW_REQUIRED",
    );
    expect(f.runs).toHaveLength(1);
  } finally {
    prepared.reader.close();
    await prepared.reader.settled();
  }
});

test("expired prerequisite observations refresh in approved DAG order before dependent and reviewer reads despite reverse persisted enumeration", async () => {
  const f = await fixture();
  const prepared = await prepareRemoteReviewer(f);
  const inspectOutputs = f.source.ports.execution!.inspectResult;
  f.source.ports.execution!.inspectResult = (task, producers, authority) => {
    const writer = f.source.service.getCompletedProducerReceipt(task.id, "b2", authority);
    return inspectOutputs(
      task,
      producers.filter(
        (producer) => producer.placement.agentId === writer?.inspection.placement.agentId,
      ),
      authority,
    );
  };
  const observation = { generation: 0 };
  const reads: string[] = [];
  const read = f.source.ports.execution!.remote!.read!;
  f.source.ports.execution!.remote!.read = async (input, authority) => {
    const current = await read(input, authority);
    if (!current) return current;
    const generation = observation.generation;
    reads.push(input.stepIds.join(",") || "reviewer");
    return {
      snapshot: current.snapshot,
      assertCurrent() {
        current.assertCurrent();
        if (generation !== observation.generation) throw new ManagerError("MANAGER_RESULT_STALE");
      },
    };
  };
  // All rows remain actual SQLite-owned records. SQL enumeration order is not a dependency contract.
  const list = f.source.store.remote.list.bind(f.source.store.remote);
  vi.spyOn(f.source.store.remote, "list").mockImplementation((taskId) =>
    list(taskId).sort((a, b) => {
      const rank = (record: typeof a) => {
        if (record.role === "reviewer") return -2;
        return record.stepIds.includes("b2") ? -1 : 0;
      };
      return rank(a) - rank(b);
    }),
  );
  try {
    const taskId = await f.create(
      [
        { id: "b2", hostId: "B", deps: ["b1"] },
        { id: "b1", hostId: "B", deps: [], expectedOutputs: [] },
      ],
      null,
      "B",
    );
    f.target.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() => expect(f.runs).toHaveLength(2));
    f.runs[1].finish();
    await vi.waitFor(() =>
      expect(
        f.target.store.execution
          .list()
          .some((graph) => graph.role === "reviewer" && graph.phase === "published"),
        [
          prepared.error,
          ...f.remoteErrors,
          ...f.executionErrors,
          f.source.store.getTask(taskId, "owner")?.task.failure?.code,
        ]
          .map(String)
          .join("\n"),
      ).toBe(true),
    );
    const graph = f.target.store.execution.list().find((record) => record.role === "reviewer")!;
    await f.target.service.settled();
    await f.source.service.settled();
    const nativeCount = f.runs.length;
    observation.generation++;
    expect(() =>
      f.source.service.getCompletedProducerReceipt(taskId, "b1", f.authorities("A")),
    ).toThrow("MANAGER_RESULT_STALE");
    expect(f.source.store.remote.list(taskId)[0].role).toBe("reviewer");
    reads.length = 0;
    f.changed(taskId);
    await f.source.service.settled();
    expect(reads.slice(0, 3)).toEqual(["b1", "b2", "reviewer"]);
    expect(f.resumes).toHaveLength(0);
    expect(f.target.store.execution.get(graph.id)?.reviewDispatch).toEqual(graph.reviewDispatch);
    expect(
      f.source.service.getCompletedProducerReceipt(taskId, "b1", f.authorities("A")),
    ).toBeDefined();
    expect(
      f.source.service.getCompletedProducerReceipt(taskId, "b2", f.authorities("A")),
    ).toBeDefined();
    expect(f.runs).toHaveLength(nativeCount);
    expect(f.starts).toEqual(["b1", "b2"]);
  } finally {
    prepared.reader.close();
    await prepared.reader.settled();
  }
});

async function executionObservationFixture() {
  const f = await fixture();
  const sourceFile = path.join(f.directory, "selected-source.txt");
  const outputFile = path.join(f.directory, "report.txt");
  await writeFile(sourceFile, "Actual selected evidence");
  await writeFile(outputFile, "Actual fixture output");
  const sourceDigest = hash(readFileSync(sourceFile, "utf8"));
  f.source.ports.prepareProposal = async (_manager, body) => ({
    ...body,
    manifestRevision: 1,
    sources: [
      {
        id: "selected-evidence",
        title: "Selected evidence",
        kind: "local",
        hostId: "B",
        projectId: "project-B",
        workspaceId: "workspace-B",
        selectionRevision: 1,
        path: "selected-source.txt",
        format: "text",
      },
    ],
    sourceEvidence: [
      {
        sourceId: "selected-evidence",
        hostId: "B",
        projectId: "project-B",
        workspaceId: "workspace-B",
        selectionRevision: 1,
        manifestRevision: 1,
        availability: "available",
        revisionKind: "file",
        revision: sourceDigest,
        digest: sourceDigest,
        limited: false,
        passages: [{ locator: "line 1", text: "Actual selected evidence" }],
      },
    ],
  });
  const epoch = { value: 0 };
  const originalEpochThrowables: ManagerPeerError[] = [];
  const reads: string[] = [];
  const remote = f.source.ports.execution!.remote!;
  const read = remote.read;
  remote.read = async (input, actor) => {
    const actual = await read(input, actor);
    if (!actual) return actual;
    const capturedEpoch = epoch.value;
    const capturedOutput = hash(readFileSync(outputFile, "utf8"));
    reads.push(input.stepIds.join(",") || "reviewer");
    return {
      snapshot: actual.snapshot,
      assertCurrent() {
        actual.assertCurrent();
        actor.assertCurrent();
        if (capturedEpoch !== epoch.value) {
          const error = new ManagerPeerError("MANAGER_PEER_EXPIRED");
          originalEpochThrowables.push(error);
          throw error;
        }
        if (
          hash(readFileSync(sourceFile, "utf8")) !== input.task.proposal.sourceEvidence[0].digest ||
          hash(readFileSync(outputFile, "utf8")) !== capturedOutput ||
          input.task.deliverables.some((output) => output.digest !== capturedOutput)
        )
          throw new ManagerError("MANAGER_RESULT_STALE");
      },
    };
  };
  const taskId = await f.create([
    { id: "b2", hostId: "B", deps: ["b1"] },
    { id: "b1", hostId: "B", deps: [], expectedOutputs: [] },
  ]);
  f.target.queue.start();
  await vi.waitFor(() => expect(f.runs).toHaveLength(1));
  f.runs[0].finish();
  await vi.waitFor(() => expect(f.runs).toHaveLength(2));
  f.runs[1].finish();
  await f.target.service.settled();
  await vi.waitFor(() =>
    expect(
      f.source.store.remote
        .list(taskId)
        .every(
          (record) =>
            record.role !== "producer" ||
            record.snapshot?.steps.some((row) => row.stepId === "b2" && row.witness),
        ),
    ).toBe(true),
  );
  await f.source.service.settled();
  const task = f.source.store.getTask(taskId, "owner")!.task;
  const actor = f.authorities("A", "native-observation", "continuation");
  return { ...f, task, actor, epoch, reads, sourceFile, outputFile, originalEpochThrowables };
}

/** Actual two-graph native ownership plus a generation-pinned ordinary Source guard. */
async function adaptationObservationFixture() {
  const f = await executionObservationFixture();
  const original = f.source.store.getTask(f.task.id, "owner")!;
  const remote = f.source.ports.execution!.remote!;
  const read = remote.read;
  const phases: string[] = [];
  const nativeThrowables: unknown[] = [];
  let issued: ManagerAdaptationAdmission | undefined;
  let afterWriteFault: (() => void) | undefined;
  const nativeOwner = () =>
    f.target.store.execution.list().map((record) => {
      const batch = f.target.queue.store.get(record.parentId, record.requestId);
      return {
        record,
        task: f.target.store.getTask(record.taskId, "owner"),
        batch,
        witnesses: batch?.tasks.map((row) =>
          row.messageId ? f.target.store.getExecutionWitness(row.id, row.messageId, "owner") : null,
        ),
      };
    });
  remote.read = async (input, actor) => {
    const actual = await read(input, actor);
    if (!actual) return actual;
    const source = f.source.service.getEffectiveExecution(input.task.id, actor);
    const nativeDigest = managerDigest(nativeOwner());
    const nativeCurrent = () => {
      try {
        actual.assertCurrent();
      } catch (error) {
        nativeThrowables.push(error);
        throw error;
      }
      if (managerDigest(nativeOwner()) !== nativeDigest)
        throw new ManagerError("MANAGER_RESULT_STALE");
    };
    const assertCurrent = () => {
      source.assertCurrent();
      nativeCurrent();
    };
    return {
      snapshot: actual.snapshot,
      assertCurrent,
      captureAdaptation(
        { task, plan }: { task: ManagerTask; plan: ManagerExecutionPlan },
        captureActor: ManagerAuthority,
        admission: ManagerAdaptationAdmission,
      ): ManagerAdaptationObservationGuard {
        if (captureActor !== actor || managerDigest(task) !== managerDigest(input.task))
          throw new ManagerError("MANAGER_ACCESS_DENIED");
        if (f.source.service.assertAdaptationMetadataCurrent(admission, task) !== "before")
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
        issued = admission;
        return {
          assertCurrent() {
            if (f.source.service.assertAdaptationMetadataCurrent(admission, task) !== "before")
              throw new ManagerError("MANAGER_REVISION_CONFLICT");
            assertCurrent();
            phases.push("before");
          },
          assertAppliedCurrent(successor) {
            if (
              f.source.service.assertAdaptationMetadataCurrent(admission, successor) !== "applied"
            )
              throw new ManagerError("MANAGER_REVISION_CONFLICT");
            const fault = afterWriteFault;
            afterWriteFault = undefined;
            fault?.();
            nativeCurrent();
            expect(() => source.assertCurrent()).toThrow("MANAGER_REVISION_CONFLICT");
            const persisted = f.source.store.getTask(task.id, "owner")!;
            expect(persisted.executionPlan).toEqual(plan);
            expect(persisted.approvedEnvelope).toEqual(original.approvedEnvelope);
            expect(persisted.durablePrincipal).toEqual(original.durablePrincipal);
            phases.push("applied");
          },
        };
      },
    };
  };
  f.source.ports.execution!.adaptation = {
    validate: async ({ task, admission }, actor) => {
      if (!admission) throw new ManagerError("MANAGER_UNAVAILABLE");
      const current = f.source.service.getEffectiveExecution(task.id, actor);
      return {
        assertCurrent() {
          actor.assertCurrent();
          expect(f.source.service.assertAdaptationMetadataCurrent(admission, task)).toBe("before");
          current.assertCurrent();
        },
        assertAppliedCurrent() {
          actor.assertCurrent();
          const successor = f.source.store.getTask(task.id, "owner")!.task;
          expect(f.source.service.assertAdaptationMetadataCurrent(admission, successor)).toBe(
            "applied",
          );
          expect(() => current.assertCurrent()).toThrow("MANAGER_REVISION_CONFLICT");
        },
      };
    },
  };
  const request = f.authorities("A", "native-observation-repair", "coordinator");
  // This control stops at the actual metadata transaction; execution starts only after claim release.
  const dispatch = vi.spyOn(f.source.service, "dispatchApproved").mockImplementation(async () => {
    expect(f.source.store.getTask(f.task.id, "owner")!.executionPlan?.generation).toBe(1);
    expect(() => f.source.service.assertAdaptationMetadataCurrent(issued!, f.task)).toThrow(
      "MANAGER_EXECUTION_UNCERTAIN",
    );
  });
  const input = {
    taskId: f.task.id,
    expectedRevision: f.task.revision,
    expectedGeneration: 0,
    reason: "Correct within the original remote allocation",
    steps: f.task.proposal.steps.map((step) => ({
      ...step,
      objective: `${step.objective} corrected`,
    })),
  };
  return {
    ...f,
    original,
    input,
    request,
    phases,
    nativeThrowables,
    dispatch,
    issued: () => issued,
    setAfterWriteFault(fault: () => void) {
      afterWriteFault = fault;
    },
  };
}

test("remote adaptation pairs original native observations with only the owned exact provisional successor", async () => {
  const f = await adaptationObservationFixture();
  const remoteRecords = f.source.store.remote.list(f.task.id);
  const targetRecords = f.target.store.execution.list();
  const sourceGuard = f.source.service.getEffectiveExecution(f.task.id, f.actor);
  await f.source.service.adaptApproved(f.input, f.request);
  const actual = f.source.store.getTask(f.task.id, "owner")!;
  expect(actual.executionPlan?.generation).toBe(1);
  expect(actual.task.resultRevision).toBe(f.task.resultRevision + 1);
  expect(actual.task.revision).toBe(f.task.revision + 1);
  expect(actual.task.state).toBe("queued");
  expect(actual.approvedEnvelope).toEqual(f.original.approvedEnvelope);
  expect(actual.durablePrincipal).toEqual(f.original.durablePrincipal);
  expect(f.phases).toContain("before");
  expect(f.phases.filter((phase) => phase === "applied")).toHaveLength(4);
  expect(f.dispatch).toHaveBeenCalledTimes(1);
  expect(sourceGuard.assertCurrent).toThrow("MANAGER_REVISION_CONFLICT");
  expect(f.source.store.remote.list(f.task.id)).toEqual(remoteRecords);
  expect(f.target.store.execution.list()).toEqual(targetRecords);
  expect(f.runs).toHaveLength(2);
  expect(f.resumes).toHaveLength(0);
});

test.each(["missing-factory", "missing-applied"] as const)(
  "remote adaptation %s denies before metadata mutation",
  async (missing) => {
    const f = await adaptationObservationFixture();
    const remote = f.source.ports.execution!.remote!;
    const read = remote.read;
    remote.read = async (...args) => {
      const actual = await read(...args);
      if (!actual) return actual;
      // The first selected native owner supplies a genuine pair; the second must supply one too.
      if (!args[0].stepIds.includes("b2")) return actual;
      if (missing === "missing-factory") Reflect.deleteProperty(actual, "captureAdaptation");
      else {
        const capture = actual.captureAdaptation!;
        actual.captureAdaptation = (...input) => {
          const guard = capture(...input);
          Reflect.deleteProperty(guard, "assertAppliedCurrent");
          return guard;
        };
      }
      return actual;
    };
    const mutate = vi.spyOn(f.source.store, "mutateTask");
    await expect(f.source.service.adaptApproved(f.input, f.request)).rejects.toThrow(
      "MANAGER_UNAVAILABLE",
    );
    expect(mutate).not.toHaveBeenCalled();
    expect(f.source.store.getTask(f.task.id, "owner")).toEqual(f.original);
    expect(f.dispatch).not.toHaveBeenCalled();
    expect(f.runs).toHaveLength(2);
  },
);

test.each(["native", "source", "output", "lease", "epoch", "initiator", "approver"] as const)(
  "remote adaptation retains the original %s fence after provisional metadata write and rolls back",
  async (change) => {
    const f = await adaptationObservationFixture();
    const managerBefore = f.source.store.getManager(f.source.managerId);
    f.setAfterWriteFault(() => {
      if (change === "native")
        f.target.store.execution.mark(f.target.store.execution.list()[0].id, "uncertain");
      if (change === "source") writeFileSync(f.sourceFile, "Withdrawn selected evidence");
      if (change === "output") writeFileSync(f.outputFile, "Changed actual report bytes");
      if (change === "epoch") f.epoch.value++;
      if (change === "lease") f.lease.value = false;
      if (change === "initiator")
        f.request.assertCurrent = () => {
          throw new ManagerError("MANAGER_ACCESS_DENIED");
        };
      if (change === "approver") f.sourceRevoked.value = true;
    });
    // File changes occur synchronously at the native post fence, after the real provisional SQL write.
    let expected = "MANAGER_RESULT_STALE";
    if (change === "epoch") expected = "MANAGER_STORAGE_FAILED";
    if (["lease", "initiator", "approver"].includes(change)) expected = "MANAGER_ACCESS_DENIED";
    await expect(f.source.service.adaptApproved(f.input, f.request)).rejects.toThrow(expected);
    expect(f.source.store.getTask(f.task.id, "owner")).toEqual(f.original);
    expect(f.source.store.getManager(f.source.managerId)).toEqual(managerBefore);
    expect(() =>
      f.source.store.getExecutionPlan(
        {
          taskId: f.task.id,
          proposalRevision: f.task.proposal.revision,
          proposalDigest: f.task.proposal.digest,
          generation: 1,
        },
        "owner",
      ),
    ).toThrow("MANAGER_RESULT_STALE");
    expect(f.dispatch).not.toHaveBeenCalled();
    expect(f.runs).toHaveLength(2);
    expect(f.resumes).toHaveLength(0);
    if (change === "epoch") {
      expect(f.originalEpochThrowables).toHaveLength(1);
      expect(f.nativeThrowables).toHaveLength(1);
      const original = f.originalEpochThrowables[0];
      expect(f.nativeThrowables[0]).toBe(original);
      expect(original).toBeInstanceOf(ManagerPeerError);
      expect(original.name).toBe("ManagerPeerError");
      expect(original.code).toBe("MANAGER_PEER_EXPIRED");
      // Re-read the same real terminal owners after expiry; the failed transaction left no replay.
      const observed = await f.source.service.readExecutionObservations(f.task, f.actor);
      observed.assertCurrent();
      await f.source.service.adaptApproved(f.input, f.request);
      expect(f.source.store.getTask(f.task.id, "owner")!.executionPlan?.generation).toBe(1);
      expect(f.dispatch).toHaveBeenCalledTimes(1);
      expect(f.originalEpochThrowables).toEqual([original]);
      expect(f.nativeThrowables[0]).toBe(original);
      expect(f.runs).toHaveLength(2);
      expect(f.resumes).toHaveLength(0);
    }
  },
);

test("execution observation refresh reads expired cold evidence in DAG order without publication or native effects", async () => {
  const f = await executionObservationFixture();
  const before = f.source.store.getTask(f.task.id, "owner");
  const records = f.source.store.remote.list(f.task.id);
  const observe = vi.spyOn(f.source.store.remote, "observe");
  const mutate = vi.spyOn(f.source.store, "mutateTask");
  const starts = [...f.starts];
  const nativeCount = f.runs.length;
  f.epoch.value++;
  expect(() => f.source.service.getProducerTerminal(f.task.id, "b1", f.actor)).toThrow(
    "MANAGER_PEER_EXPIRED",
  );
  f.reads.length = 0;
  const captured = await f.source.service.readExecutionObservations(f.task, f.actor);
  expect(f.reads).toEqual(["b1", "b2"]);
  expect(captured.producerTerminals.map((entry) => entry.stepId)).toEqual(["b2", "b1"]);
  expect(captured.approvedEnvelope).toEqual(before!.approvedEnvelope);
  expect(captured.execution).toEqual(
    f.source.service.getEffectiveExecution(f.task.id, f.actor).execution,
  );
  captured.assertCurrent();
  expect(f.source.store.getTask(f.task.id, "owner")).toEqual(before);
  expect(f.source.store.remote.list(f.task.id)).toEqual(records);
  expect(observe).not.toHaveBeenCalled();
  expect(mutate).not.toHaveBeenCalled();
  expect(f.starts).toEqual(starts);
  expect(f.runs).toHaveLength(nativeCount);
  expect(f.resumes).toHaveLength(0);
});

test("execution observation refresh rereads actual terminals after held content awaits while keeping the original capture", async () => {
  const f = await executionObservationFixture();
  const original = await f.source.service.readExecutionObservations(f.task, f.actor);
  const content = deferred<void>();
  const reading = (async () => {
    const bytes = await readFile(f.outputFile);
    await content.promise;
    expect(hash(bytes.toString())).toBe(f.task.deliverables[0].digest);
    return f.source.service.readExecutionObservations(f.task, f.actor, original);
  })();
  f.epoch.value++;
  expect(original.assertCurrent).toThrow("MANAGER_PEER_EXPIRED");
  content.resolve();
  expect(await reading).toBe(original);
  original.assertCurrent();
  await expect(
    f.source.service.readExecutionObservations(f.task, f.actor, { ...original }),
  ).rejects.toThrow("MANAGER_ACCESS_DENIED");
  const foreign = await fixture();
  const foreignTaskId = await foreign.create([{ id: "b1", hostId: "B", deps: [] }]);
  await expect(
    foreign.source.service.readExecutionObservations(
      foreign.source.store.getTask(foreignTaskId, "owner")!.task,
      foreign.authorities("A"),
      original,
    ),
  ).rejects.toThrow("MANAGER_ACCESS_DENIED");
});

test.each([
  "owner",
  "native",
  "output",
  "source",
  "actor",
  "scope",
  "task",
  "ref",
  "unknown",
  "stale-return",
  "missing",
] as const)(
  "execution observation refresh denies %s drift across an actual held status read",
  async (change) => {
    const f = await executionObservationFixture();
    const original = await f.source.service.readExecutionObservations(f.task, f.actor);
    const held = deferred<void>();
    const release = deferred<void>();
    const remote = f.source.ports.execution!.remote!;
    const read = remote.read;
    let once = true;
    remote.read = async (...args) => {
      const actual = await read(...args);
      if (!once || !actual) return actual;
      once = false;
      held.resolve();
      await release.promise;
      if (change === "missing") return undefined;
      if (change === "owner" || change === "native") {
        const snapshot = structuredClone(actual.snapshot);
        if (change === "owner") snapshot.association.coreTaskId = "different-native-owner";
        else snapshot.steps[0].inspection!.conversation!.nativeId = "different-native-conversation";
        return { ...actual, snapshot };
      }
      return actual;
    };
    const observe = vi.spyOn(f.source.store.remote, "observe");
    const nativeCount = f.runs.length;
    const reading = f.source.service.readExecutionObservations(f.task, f.actor, original);
    const denied = expect(reading).rejects.toThrow();
    try {
      await held.promise;
      if (change === "output") await writeFile(f.outputFile, "Replaced actual output bytes");
      if (change === "source") await writeFile(f.sourceFile, "Replaced selected source bytes");
      if (change === "actor") f.sourceRevoked.value = true;
      if (change === "scope")
        f.actor.assertScope = () => {
          throw new ManagerError("MANAGER_SCOPE_INVALID");
        };
      if (change === "stale-return") f.epoch.value++;
      if (change === "unknown")
        f.source.store.remote.mark(f.source.store.remote.list(f.task.id)[0].id, "uncertain");
      if (change === "task" || change === "ref") {
        const current = f.source.store.getTask(f.task.id, "owner")!.task;
        f.source.store.saveTask({
          managerId: current.managerId,
          principalKey: "owner",
          requestId: `observation-${change}`,
          expectedRevision: current.revision,
          task: {
            ...current,
            resultRevision: current.resultRevision + Number(change === "task"),
            executionGeneration: (current.executionGeneration ?? 0) + Number(change === "ref"),
          },
        });
      }
      release.resolve();
      await denied;
      expect(observe).not.toHaveBeenCalled();
      expect(f.runs).toHaveLength(nativeCount);
      expect(f.resumes).toHaveLength(0);
    } finally {
      release.resolve();
    }
  },
);

test("remote reviewer suspension resumes the same source-global inspection attempt and reconciles only its exact proof", async () => {
  const f = await fixture();
  const prepared = await prepareRemoteReviewer(f);
  const observed: ManagerTask[] = [];
  f.source.ports.execution!.remote!.qualifyReview = async (input) => {
    expect(input.task.state).toBe("in_review");
    expect(f.source.store.getTask(input.task.id, "owner")!.task.state).toBe("in_review");
    expect(
      f.source.store.remote.list(input.task.id).find((record) => record.role === "reviewer")
        ?.reviewDispatch,
    ).toEqual(prepared.dispatch);
    observed.push(input.task);
    throw new ManagerError("MANAGER_REVIEW_REQUIRED");
  };
  try {
    const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }], null, "B");
    f.source.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() =>
      expect(
        f.target.store.execution
          .list()
          .some((record) => record.role === "reviewer" && record.phase === "published"),
      ).toBe(true),
    );
    const graph = f.target.store.execution.list().find((record) => record.role === "reviewer")!;
    const before = f.target.queue.store.get(graph.parentId, graph.requestId)!;
    const peer = [...f.peers.values()][0];
    f.withdrawLease(peer.grant.binding.grantId);
    f.target.service.suspendDelegatedGrant(peer.grant.binding.grantId);
    await f.target.service.settled();
    expect(f.target.store.suspensions.list(graph.id)[0].state).toBe("cancelled-proven");
    f.restoreLease(peer.grant.binding.grantId);
    f.dropNextResumeReceipt();
    f.changed(taskId);
    await f.source.service.settled();
    expect(f.resumes).toHaveLength(1);
    const input = f.resumes[0];
    if (input.role !== "reviewer") throw new Error("Expected actual reviewer resume");
    const performed = f.peerFor(input);
    const actor = f.authorities("B", input.requestId, "delegated");
    expect(input.attemptId).toBe(graph.requestId);
    expect(
      await f.target.service.hasResumedDelegatedOperation(
        { attemptId: input.attemptId },
        performed,
        actor,
      ),
    ).toBe(true);
    expect(
      await f.target.service.hasResumedDelegatedOperation(
        { attemptId: input.attemptId },
        { ...performed, reservationId: "new-never-executed-review-proof" },
        actor,
      ),
    ).toBe(false);
    expect(
      await f.target.service.hasResumedDelegatedOperation(
        { attemptId: "other-review-attempt" },
        performed,
        actor,
      ),
    ).toBe(false);
    const resumed = f.target.queue.store.get(graph.parentId, graph.requestId)!;
    expect(resumed.id).toBe(before.id);
    expect(resumed.digest).toBe(before.digest);
    expect(resumed.tasks[0].id).toBe(before.tasks[0].id);
    expect(resumed.tasks[0].agentId).toBe(before.tasks[0].agentId);
    expect(f.target.store.execution.get(graph.id)?.reviewDispatch).toEqual(graph.reviewDispatch);
    f.changed(taskId);
    await f.source.service.settled();
    expect(f.resumes).toHaveLength(1);
    f.target.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(2));
    expect(f.runs[1].agentId).toBe(before.tasks[0].agentId);
    f.runs[1].finish();
    await vi.waitFor(() =>
      expect(f.target.queue.store.get(graph.parentId, graph.requestId)!.tasks[0].phase).toBe(
        "completed",
      ),
    );
    expect(
      await f.target.service.hasResumedDelegatedOperation(
        { attemptId: input.attemptId },
        performed,
        actor,
      ),
    ).toBe(true);
    expect(f.target.store.execution.list()).toHaveLength(1);
    await vi.waitFor(() => expect(observed.length).toBeGreaterThan(0));
  } finally {
    prepared.reader.close();
    await prepared.reader.settled();
  }
});

test.each([
  "unchanged",
  "cancel",
  "revoke",
  "native",
  "output",
  "source",
  "unknown",
  "verdict",
] as const)(
  "post-outcome remote observations refresh existing DAG receipts and deny %s changes",
  async (change) => {
    const f = await fixture();
    const prepared = await prepareRemoteReviewer(f);
    const release = deferred<void>();
    const reached = deferred<void>();
    const observation = { generation: 0 };
    let finishing = false;
    let sourceChanged = false;
    const reads: string[] = [];
    const read = f.source.ports.execution!.remote!.read;
    f.source.ports.execution!.remote!.read = async (input, authority) => {
      const current = await read(input, authority);
      if (!current) return;
      if (finishing) {
        reads.push(input.stepIds.join(",") || "reviewer");
        if (change === "unknown") return;
        if (change === "native" && input.stepIds.includes("b1")) {
          const row = current.snapshot.steps.find((step) => step.stepId === "b1")!;
          row.inspection!.conversation!.nativeId = "different-actual-native-conversation";
          row.witness!.conversation.nativeId = row.inspection!.conversation!.nativeId;
        }
      }
      const generation = observation.generation;
      return {
        snapshot: current.snapshot,
        assertCurrent() {
          current.assertCurrent();
          if (generation !== observation.generation) throw new ManagerError("MANAGER_RESULT_STALE");
        },
      };
    };
    const inspect = f.source.ports.execution!.inspectResult;
    f.source.ports.execution!.inspectResult = async (task, producers, authority) => {
      const writer = f.source.service.getCompletedProducerReceipt(task.id, "b2", authority);
      const outputs = await inspect(
        task,
        producers.filter(
          (producer) => producer.placement.agentId === writer?.inspection.placement.agentId,
        ),
        authority,
      );
      const bytes = await readFile(path.join(f.directory, "report.txt"));
      for (const output of outputs)
        Object.assign(output, {
          digest: createHash("sha256").update(bytes).digest("hex"),
          sizeBytes: bytes.byteLength,
        });
      return outputs;
    };
    const prepare = f.source.ports.prepareProposal;
    f.source.ports.prepareProposal = async (...args) => {
      if (sourceChanged) throw new ManagerError("MANAGER_SOURCE_STALE");
      return prepare(...args);
    };
    // Controller-only trusted verdict ports isolate the final observation fence; native review/outcome
    // qualification is exercised separately by the actual receiving composition, not claimed here.
    const qualifications: boolean[] = [];
    f.source.ports.execution!.remote!.qualifyReview = async (input, snapshot) => {
      qualifications.push(finishing);
      return {
        attemptId: snapshot.reviewerWitness!.queueTaskId,
        resultRevision: input.task.resultRevision,
        status: "passed",
        turnId: snapshot.reviewerWitness!.turnId,
        itemId: snapshot.reviewerWitness!.assistant.itemId,
        evidenceDigest: managerDigest(snapshot.reviewerWitness),
        outputDigests: input.task.deliverables.map((output) => output.digest),
        summary:
          finishing && change === "verdict"
            ? "Different native verdict"
            : "Controller final-observation fixture",
      };
    };
    let outcomeCalls = 0;
    let outcomeProducers: string | undefined;
    let outcomeReview: string | undefined;
    f.source.ports.execution!.verifyOutcome = async (task, _outputs, review, authority) => {
      if (!outcomeProducers) {
        outcomeReview = managerDigest(review);
        outcomeProducers = managerDigest(
          task.proposal.steps.map((step) =>
            f.source.service.getCompletedProducerReceipt(task.id, step.id, authority),
          ),
        );
        outcomeCalls++;
        reached.resolve();
      }
      await release.promise;
      finishing = true;
    };
    f.source.ports.execution!.assertOutcomeCurrent = async (task, outputs, review, authority) => {
      authority.assertCurrent();
      if (managerDigest(review) !== outcomeReview)
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      if (
        managerDigest(
          task.proposal.steps.map((step) =>
            f.source.service.getCompletedProducerReceipt(task.id, step.id, authority),
          ),
        ) !== outcomeProducers
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      if (
        outputs.some(
          (output) =>
            output.digest !== hash(readFileSync(path.join(f.directory, "report.txt"), "utf8")),
        )
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
    };
    try {
      const taskId = await f.create(
        [
          { id: "b2", hostId: "B", deps: ["b1"] },
          { id: "b1", hostId: "B", deps: [], expectedOutputs: [] },
        ],
        null,
        "B",
      );
      f.target.queue.start();
      await vi.waitFor(() => expect(f.runs).toHaveLength(1));
      f.runs[0].finish();
      await vi.waitFor(() => expect(f.runs).toHaveLength(2));
      f.runs[1].finish();
      await vi.waitFor(() => expect(f.runs).toHaveLength(3));
      f.runs[2].finish();
      await reached.promise;
      observation.generation++;
      expect(() =>
        f.source.service.getCompletedProducerReceipt(taskId, "b1", f.authorities("A")),
      ).toThrow("MANAGER_RESULT_STALE");
      const stored = f.source.store.getTask(taskId, "owner")!;
      if (change === "cancel")
        await expect(
          f.source.service.handle(
            { action: "cancel", taskId, expectedRevision: stored.task.revision },
            f.authorities("A"),
          ),
        ).rejects.toBeInstanceOf(ManagerError);
      else if (change === "revoke") f.sourceRevoked.value = true;
      else if (change === "output")
        await writeFile(path.join(f.directory, "report.txt"), "Actual replaced output");
      else if (change === "source") sourceChanged = true;
      release.resolve();
      await f.source.service.settled();
      const result = f.source.store.getTask(taskId, "owner")!.task;
      let expected = "needs_input";
      if (change === "unchanged") expected = "complete";
      else if (change === "cancel") expected = "cancelled";
      expect(result.state).toBe(expected);
      if (change === "unchanged") {
        expect(reads).toEqual(["b1", "b2", "reviewer"]);
        expect(qualifications).toEqual([false, true]);
      }
      if (change === "verdict") expect(qualifications).toContain(true);
      expect(outcomeCalls).toBe(1);
      expect(f.starts).toEqual(["b1", "b2"]);
      expect(f.resumes).toHaveLength(0);
      expect(f.runs).toHaveLength(3);
      expect(
        f.source.store.remote.list(taskId).find((record) => record.role === "reviewer")!
          .reviewDispatch,
      ).toEqual(prepared.dispatch);
    } finally {
      release.resolve();
      prepared.reader.close();
      await prepared.reader.settled();
    }
  },
);

test("a review finishing between the producer and reviewer reads of one target still completes", async () => {
  const f = await fixture();
  const prepared = await prepareRemoteReviewer(f);
  f.source.ports.execution!.remote!.qualifyReview = async (input, snapshot) => ({
    attemptId: snapshot.reviewerWitness!.queueTaskId,
    resultRevision: input.task.resultRevision,
    status: "passed",
    turnId: snapshot.reviewerWitness!.turnId,
    itemId: snapshot.reviewerWitness!.assistant.itemId,
    evidenceDigest: managerDigest(snapshot.reviewerWitness),
    outputDigests: input.task.deliverables.map((output) => output.digest),
    summary: "Controller read-ordering fixture",
  });
  f.source.ports.execution!.verifyOutcome = async () => {};
  f.source.ports.execution!.assertOutcomeCurrent = async () => {};
  let finishDuringRead = false;
  const read = f.source.ports.execution!.remote!.read;
  f.source.ports.execution!.remote!.read = async (input, authority) => {
    const current = await read(input, authority);
    if (finishDuringRead && input.stepIds.length) {
      finishDuringRead = false;
      expect(current?.snapshot.reviewerWitness).toBeUndefined();
      f.runs[1].finish();
      await f.target.service.settled();
    }
    return current;
  };
  try {
    const taskId = await f.create([{ id: "b1", hostId: "B", deps: [] }], null, "B");
    f.target.queue.start();
    await vi.waitFor(() => expect(f.runs).toHaveLength(1));
    f.runs[0].finish();
    await vi.waitFor(() => expect(f.runs).toHaveLength(2));
    await f.source.service.settled();
    // No event follows this one, as when the reconcile's own reads already saw the last change.
    f.targetEventsMuted.value = true;
    finishDuringRead = true;
    f.changed(taskId);
    await vi.waitFor(() => expect(finishDuringRead).toBe(false));
    await f.source.service.settled();
    const task = f.source.store.getTask(taskId, "owner")!.task;
    expect(task.failure).toBeUndefined();
    expect(task.state).toBe("complete");
  } finally {
    prepared.reader.close();
    await prepared.reader.settled();
  }
});

test.each(["cancel", "revoke", "stale-result"] as const)(
  "%s while final reviewer read is held cannot restore review or enter native qualification",
  async (change) => {
    const f = await fixture();
    const prepared = await prepareRemoteReviewer(f);
    const release = deferred<void>();
    let held = false;
    const qualify = vi.fn(f.source.ports.execution!.remote!.qualifyReview!);
    f.source.ports.execution!.remote!.qualifyReview = qualify;
    const read = f.source.ports.execution!.remote!.read;
    f.source.ports.execution!.remote!.read = async (input, authority) => {
      const current = await read(input, authority);
      if (current?.snapshot.reviewerWitness) {
        held = true;
        await release.promise;
      }
      return current;
    };
    try {
      const taskId = await f.create([{ id: "a1", hostId: "A", deps: [] }], null, "B");
      f.source.queue.start();
      await vi.waitFor(() => expect(f.runs).toHaveLength(1));
      f.runs[0].finish();
      await vi.waitFor(() =>
        expect(
          f.target.store.execution
            .list()
            .some((record) => record.role === "reviewer" && record.phase === "published"),
        ).toBe(true),
      );
      const before = f.source.store.getTask(taskId, "owner")!;
      progressTask(f.source.store, before, "paused-awaiting-review", { state: "needs_input" });
      f.target.queue.start();
      await vi.waitFor(() => expect(f.runs).toHaveLength(2));
      f.runs[1].finish();
      await vi.waitFor(() => expect(held).toBe(true));
      const current = f.source.store.getTask(taskId, "owner")!;
      if (change === "cancel")
        await f.source.service.handle(
          { action: "cancel", taskId, expectedRevision: current.task.revision },
          f.authorities("A"),
        );
      else if (change === "revoke") f.sourceRevoked.value = true;
      else
        progressTask(f.source.store, current, "actual-result-generation-changed", {
          resultRevision: current.task.resultRevision + 1,
        });
      // A native event can queue another reconcile behind the held read on any run. Queue it
      // here so the outcome does not depend on whether one happened to arrive.
      (
        f.source.service as unknown as {
          execution: { schedule(taskId: string, proposalRevision: number): void };
        }
      ).execution.schedule(taskId, current.task.proposal.revision);
      release.resolve();
      await f.source.service.settled();
      // A changed result has no review of its own yet, so it gets a fresh one. A cancelled or
      // revoked task starts nothing.
      const runs = change === "stale-result" ? 3 : 2;
      await vi.waitFor(() => expect(f.runs).toHaveLength(runs));
      expect(
        f.source.store.remote
          .list(taskId)
          .filter((record) => record.role === "reviewer")
          .map((record) => record.resultRevision)
          .sort(),
      ).toEqual(
        change === "stale-result"
          ? [current.task.resultRevision, current.task.resultRevision + 1]
          : [current.task.resultRevision],
      );
      expect(qualify).not.toHaveBeenCalled();
      expect(f.source.store.getTask(taskId, "owner")!.task.state).toBe(
        change === "cancel" ? "cancelled" : "needs_input",
      );
      expect(f.runs).toHaveLength(runs);
    } finally {
      release.resolve();
      prepared.reader.close();
      await prepared.reader.settled();
    }
  },
);

test.each([false, true])(
  "remote reviewer preserves source-global packet and blocks cloned native conversation=%s before first prompt",
  async (clone) => {
    const f = await fixture();
    const prepared = await prepareRemoteReviewer(f);
    try {
      const originalInspect = f.source.ports.execution!.inspectResult;
      f.source.ports.execution!.inspectResult = (task, producers, authority) => {
        const outputAgents = new Set(
          f.source.store.execution
            .list(task.id)
            .flatMap((graph) => graph.steps)
            .filter((step) => step.expectedOutputs.length > 0)
            .map((step) => step.inspection?.placement.agentId),
        );
        return originalInspect(
          task,
          producers.filter((producer) => outputAgents.has(producer.placement.agentId)),
          authority,
        );
      };
      const taskId = await f.create(
        [
          { id: "a1", hostId: "A", deps: [], expectedOutputs: [] },
          { id: "a2", hostId: "A", deps: [] },
        ],
        null,
        "B",
      );
      f.source.queue.start();
      f.target.queue.start();
      await vi.waitFor(() => expect(f.runs).toHaveLength(2));
      if (clone) f.cloneReviewer(`native-${f.runs[0].agentId}`);
      f.runs[0].finish();
      f.runs[1].finish();
      await vi.waitFor(() =>
        expect(
          f.target.store.execution.list().some((record) => record.role === "reviewer"),
          [prepared.error, ...f.executionErrors].map(String).join("\n"),
        ).toBe(true),
      );
      const record = f.target.store.execution.list().find((graph) => graph.role === "reviewer")!;
      expect(record.taskId).not.toBe(taskId);
      expect(record.reviewDispatch!.sourceTask.id).toBe(taskId);
      expect(record.inspectionReceipt!.taskId).toBe(taskId);
      expect(record.steps[0].objective).toBe(prepared.dispatch!.objective);
      expect(record.steps[0].objective).toContain("Actual fixture output");
      expect(record.reviewDispatch!.producerStepIds).toEqual(["a1", "a2"]);
      expect(record.reviewDispatch!.producerWitnesses).toHaveLength(2);
      expect(record.reviewDispatch!.inspection.outputs).toHaveLength(1);
      if (clone) {
        await vi.waitFor(() =>
          expect(f.target.queue.store.get(record.parentId, record.requestId)?.tasks[0].phase).toBe(
            "failed",
          ),
        );
        expect(f.runs).toHaveLength(2);
      } else {
        await vi.waitFor(() => expect(f.runs).toHaveLength(3));
        f.runs[2].finish();
        await vi.waitFor(() =>
          expect(
            f.target.store.getExecutionWitness(
              record.steps[0].queueTaskId,
              f.runs[2].messageId,
              "owner",
            ),
          ).toBeTruthy(),
        );
      }
      expect(f.source.store.getTask(taskId, "owner")!.task.state).not.toBe("complete");
    } finally {
      prepared.reader.close();
      await prepared.reader.settled();
    }
  },
);
