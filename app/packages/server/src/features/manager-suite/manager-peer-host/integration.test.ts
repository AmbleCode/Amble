import { describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  createManagerToolCatalog,
  managerExecutionDispatchPrompt,
  managerDigest,
  type StoredManagerTask,
  type ManagerRemoteSnapshot,
} from "../manager/index.js";
import { managerProducerQueueTaskId } from "../manager/native-evidence/index.js";
import { ManagerReviewService } from "../manager-review/index.js";
import type { AgentStreamEvent } from "../../../server/agent/agent-sdk-types.js";
import { managerPeerEnvelopeDigest, managerPeerChallengeRequest } from "../manager-peer/index.js";
import { cancelOnPrincipalRevocation } from "../manager-host/index.js";
import {
  createReceivingPair,
  prepareReceivingTask,
  enrollReceivingTask,
  readReceivingOutput,
  receivingReport,
  receivingResource,
  receivingRepairPrompt,
  receivingBoundaryErrors,
  receivingBoundaryFrames,
  type ReceivingPair,
  type ReceivingFailureCase,
} from "./fixtures.js";

const receivingByteDigest = (value: Uint8Array | string) =>
  createHash("sha256").update(value).digest("hex");

// A source-bound proof challenge names the source task's effective execution; the source refuses one without it.
function receivingChallengeRequest(
  pair: ReceivingPair,
  binding: Parameters<typeof managerPeerChallengeRequest>[0],
  requestId: string,
  payload: Parameters<typeof managerPeerChallengeRequest>[2],
) {
  const { execution } = pair.source.host.service.getEffectiveExecution(
    binding.sourceTaskId,
    pair.source.nativeAuthority(),
  );
  return managerPeerChallengeRequest(binding, requestId, payload, execution);
}

function executionReceivingProducer(
  host: ReceivingPair["source"],
  taskId: string,
  stepId: string,
  generation = 0,
) {
  const stored = host.host.store.getTask(taskId, "owner");
  if (!stored) throw new Error("Actual canonical task is absent");
  const queueId = managerProducerQueueTaskId(
    taskId,
    stored.task.proposal.revision,
    stepId,
    generation,
  );
  const graph = host.host.store.execution
    .list(taskId)
    .find(
      (record) =>
        record.role === "producer" && record.steps.some((step) => step.queueTaskId === queueId),
    );
  if (!graph) throw new Error("Actual producer graph is absent");
  const row = host.queue.store
    .get(graph.parentId, graph.requestId)
    ?.tasks.find((queued) => queued.id === queueId);
  if (!row) throw new Error("Actual native producer queue row is absent");
  return { graph, row };
}

async function cancelExecutionReceivingTask(pair: ReceivingPair, taskId: string) {
  const principalId = pair.source.main.principalId;
  if (!principalId) throw new Error("Actual approving human principal is absent");
  let open = true;
  // A fresh authenticated human request boundary after the original Main context closed.
  const context = {
    localOwner: false,
    principalId,
    assertCurrent() {
      if (!open || !pair.source.principals.has(principalId))
        throw new Error("Cancel request expired");
    },
  };
  try {
    const actual = pair.source.host.store.getTask(taskId, "owner")!.task;
    return await pair.source.control(
      { action: "cancel", taskId, expectedRevision: actual.revision },
      context,
    );
  } finally {
    open = false;
  }
}

async function executeReceivingRepair(
  pair: ReceivingPair,
  taskId: string,
  agentId: string,
  messageId: string,
) {
  const agent = pair.source.agents.getAgent(agentId)!;
  const turnId = agent.activeForegroundTurnId ?? undefined;
  expect(turnId).toBeTruthy();
  expect(pair.source.agents.isManagerCoordinator(agentId)).toBe(true);
  expect(agent.restartRecovery?.principalId).toBe(pair.source.main.principalId);
  const canonical = await pair.source.agents.readCommittedTimeline(agentId);
  expect(
    canonical.rows.some(
      (row) =>
        row.turnId === turnId &&
        row.item.type === "user_message" &&
        row.item.clientMessageId === messageId,
    ),
  ).toBe(true);
  const current = pair.source.host.store.getTask(taskId, "owner")!.task;
  const steps = structuredClone(current.proposal.steps);
  for (const step of steps)
    step.objective += "\nRepair the omitted year while preserving the approved criteria.";
  const result = await createManagerToolCatalog(pair.source.host.tools, agentId).executeTool(
    "manager_repair_task",
    {
      requestId: randomUUID(),
      adaptation: {
        taskId,
        expectedRevision: current.revision,
        expectedGeneration: 0,
        reason: "The actual saved report omits the approved 2025 value.",
        steps,
      },
    },
  );
  return { turnId, result };
}

function observeReceivingPlans(pair: ReceivingPair) {
  const native = pair.target.host.service.applyDelegatedExecutionPlan.bind(
    pair.target.host.service,
  );
  const plans: Array<Parameters<typeof native>[0]> = [];
  const queueIds = () =>
    pair.target.queue.store
      .list()
      .flatMap((batch) => batch.tasks.map((row) => row.id))
      .sort();
  const observer = vi
    .spyOn(pair.target.host.service, "applyDelegatedExecutionPlan")
    .mockImplementation(async (...args) => {
      const before = queueIds();
      const calls = pair.target.calls.length;
      const result = await native(...args);
      // Observe the real metadata owner before Source can receive its ACK and dispatch a new graph.
      expect(queueIds()).toEqual(before);
      expect(pair.target.calls).toHaveLength(calls);
      plans.push(structuredClone(args[0]));
      return result;
    });
  pair.ownObserverCleanup(() => {
    observer.mockRestore();
  });
  return plans;
}

function observeReceivingExecution(host: ReceivingPair["source"], pair: ReceivingPair) {
  const boundaries = pair.boundaries;
  const failures: Array<{ port: string; error: string; queueId?: string }> = [];
  const terminalCalls: Array<{ port: string; queueId: string }> = [];
  const terminalCounts = { recordExecution: 0, recordFailure: 0 };
  const events: Array<{ agentId: string; event: AgentStreamEvent }> = [];
  const cancels: Array<{ agentId: string; messageId?: string; turnId?: string; status?: string }> =
    [];
  const failed = (port: string, error: unknown, queueId?: string) => {
    failures.push({
      port,
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      queueId,
    });
    throw error;
  };
  const off = host.agents.subscribe(
    (event) => {
      if (event.type === "agent_stream")
        events.push({ agentId: event.agentId, event: structuredClone(event.event) });
    },
    { includeInternal: true },
  );
  const create = host.agents.createAgent.bind(host.agents);
  const creating = vi.spyOn(host.agents, "createAgent").mockImplementation(async (...args) => {
    const call =
      args[1] && boundaries?.acceptsAgent(host.hostId, args[1])
        ? boundaries.enter("Target.AG.createAgent", { agentId: args[1] })
        : undefined;
    try {
      const actual = await create(...args);
      if (call) boundaries!.settle("Target.AG.createAgent", "return", call, { agentId: actual.id });
      return actual;
    } catch (error) {
      if (call)
        boundaries!.settle("Target.AG.createAgent", "throw", call, {
          errors: receivingBoundaryErrors(error),
        });
      return failed("createAgent", error);
    }
  });
  const resume = host.agents.resumeAgentFromPersistence.bind(host.agents);
  const resuming = vi
    .spyOn(host.agents, "resumeAgentFromPersistence")
    .mockImplementation(async (...args) => {
      const call =
        args[2] && boundaries?.acceptsAgent(host.hostId, args[2])
          ? boundaries.enter("Target.AG.resumeAgentFromPersistence", { agentId: args[2] })
          : undefined;
      try {
        const actual = await resume(...args);
        if (call)
          boundaries!.settle("Target.AG.resumeAgentFromPersistence", "return", call, {
            agentId: actual.id,
          });
        return actual;
      } catch (error) {
        if (call)
          boundaries!.settle("Target.AG.resumeAgentFromPersistence", "throw", call, {
            errors: receivingBoundaryErrors(error),
          });
        return failed("resumeAgentFromPersistence", error);
      }
    });
  const cancel = host.agents.cancelAgentRun.bind(host.agents);
  const cancelling = vi.spyOn(host.agents, "cancelAgentRun").mockImplementation(async (agentId) => {
    const actual = host.agents.getAgent(agentId);
    const observation = {
      agentId,
      messageId: actual?.restartRecovery?.clientMessageId,
      turnId: actual?.activeForegroundTurnId ?? undefined,
      status: undefined as string | undefined,
    };
    cancels.push(observation);
    try {
      const result = await cancel(agentId);
      observation.status = result.status;
      return result;
    } catch (error) {
      return failed("cancelAgentRun", error);
    }
  });
  const hooks = host.queue.getManagerHooks();
  if (!hooks?.prepareDispatchContext || !hooks.associateInitialized)
    throw new Error("Actual native Manager queue ports are absent");
  const authorize = hooks.authorize.bind(hooks);
  const authorizing = vi.spyOn(hooks, "authorize").mockImplementation(async (...args) => {
    if (host.hostId === "target") {
      const reviewer = args[1].find((contract) => boundaries?.acceptsRequest(contract.id));
      if (reviewer) boundaries!.markReviewer(reviewer.agentId);
    }
    const call = host.hostId === "target" ? boundaries?.enter("Target.Queue.authorize") : undefined;
    try {
      const actual = await authorize(...args);
      if (call) boundaries!.settle("Target.Queue.authorize", "return", call);
      if (!actual) return actual;
      return {
        ...actual,
        assertCurrent() {
          try {
            actual.assertCurrent();
          } catch (error) {
            failed("queueAdmission.assertCurrent", error);
          }
        },
      };
    } catch (error) {
      if (call)
        boundaries!.settle("Target.Queue.authorize", "throw", call, {
          errors: receivingBoundaryErrors(error),
        });
      return failed("queueAdmission.authorize", error);
    }
  });
  const prepare = hooks.prepareDispatchContext.bind(hooks);
  const preparing = vi
    .spyOn(hooks, "prepareDispatchContext")
    .mockImplementation(async (...args) => {
      const call =
        host.hostId === "target" && boundaries?.acceptsRequest(args[0].requestId)
          ? boundaries.enter("Target.Queue.prepareDispatchContext", {
              requestId: args[0].requestId,
            })
          : undefined;
      try {
        const context = await prepare(...args);
        if (call) boundaries!.settle("Target.Queue.prepareDispatchContext", "return", call);
        return {
          ...context,
          assertCurrent() {
            try {
              context.assertCurrent();
            } catch (error) {
              failed("dispatchContext.assertCurrent", error);
            }
          },
        };
      } catch (error) {
        if (call)
          boundaries!.settle("Target.Queue.prepareDispatchContext", "throw", call, {
            errors: receivingBoundaryErrors(error),
          });
        return failed("prepareDispatchContext", error);
      }
    });
  const associate = hooks.associateInitialized.bind(hooks);
  const associating = vi
    .spyOn(hooks, "associateInitialized")
    .mockImplementation(async (...args) => {
      const call = boundaries?.acceptsAgent(host.hostId, args[0].agentId)
        ? boundaries.enter("Target.Queue.associateInitialized", {
            agentId: args[0].agentId,
            requestId: args[0].requestId,
          })
        : undefined;
      try {
        const actual = await associate(...args);
        if (call) boundaries!.settle("Target.Queue.associateInitialized", "return", call);
        return actual;
      } catch (error) {
        if (call)
          boundaries!.settle("Target.Queue.associateInitialized", "throw", call, {
            errors: receivingBoundaryErrors(error),
          });
        return failed("associateInitialized", error);
      }
    });
  const recordExecution = hooks.recordExecution?.bind(hooks);
  const executionRecorder = recordExecution
    ? vi.spyOn(hooks, "recordExecution").mockImplementation(async (...args) => {
        const queueId = args[0].queueTaskId;
        terminalCounts.recordExecution++;
        if (terminalCalls.length < 64) terminalCalls.push({ port: "recordExecution", queueId });
        try {
          return await recordExecution(...args);
        } catch (error) {
          return failed("recordExecution", error, queueId);
        }
      })
    : undefined;
  const recordFailure = hooks.recordFailure?.bind(hooks);
  const failureRecorder = recordFailure
    ? vi.spyOn(hooks, "recordFailure").mockImplementation(async (...args) => {
        const queueId = args[0].queueTaskId;
        terminalCounts.recordFailure++;
        if (terminalCalls.length < 64) terminalCalls.push({ port: "recordFailure", queueId });
        try {
          return await recordFailure(...args);
        } catch (error) {
          return failed("recordFailure", error, queueId);
        }
      })
    : undefined;
  pair.ownObserverCleanup(() => {
    off();
    creating.mockRestore();
    resuming.mockRestore();
    cancelling.mockRestore();
    authorizing.mockRestore();
    preparing.mockRestore();
    associating.mockRestore();
    executionRecorder?.mockRestore();
    failureRecorder?.mockRestore();
  });
  return { failures, events, cancels, terminalCalls, terminalCounts };
}

function receivingMetadataChanges(initial: unknown, actual: unknown) {
  const paths: string[] = [];
  let truncated = false;
  const visit = (left: unknown, right: unknown, field: string): void => {
    if (managerDigest(left) === managerDigest(right)) return;
    if (paths.length >= 64) {
      truncated = true;
      return;
    }
    if (Array.isArray(left) && Array.isArray(right)) {
      for (let index = 0; index < Math.max(left.length, right.length); index++)
        visit(left[index], right[index], `${field}[${index}]`);
      return;
    }
    if (left && right && typeof left === "object" && typeof right === "object") {
      const before = left as Record<string, unknown>;
      const after = right as Record<string, unknown>;
      for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort())
        visit(before[key], after[key], field ? `${field}.${key}` : key);
      return;
    }
    paths.push(field || "$");
  };
  visit(initial, actual, "");
  return { paths, truncated };
}

function receivingMetadataStamp(actual: StoredManagerTask | null) {
  return {
    missing: actual === null,
    digest: actual ? managerDigest(actual) : undefined,
    revision: actual?.task.revision,
    resultRevision: actual?.task.resultRevision,
    generation: actual
      ? (actual.executionPlan?.generation ?? actual.task.executionGeneration ?? 0)
      : undefined,
    state: actual?.task.state,
    reviewStatus: actual?.task.review?.status,
    reviewAttemptId: actual?.task.review?.attemptId,
    failureCode: actual?.task.failure?.code,
    principalDigest: actual
      ? managerDigest({
          principalKey: actual.principalKey,
          durablePrincipal: actual.durablePrincipal,
          authorityKey: actual.authorityKey,
        })
      : undefined,
  };
}

function observeReceivingRepairMetadata(pair: ReceivingPair, taskId: string) {
  let baseline: StoredManagerTask | undefined;
  const stamps: Array<
    ReturnType<typeof receivingMetadataStamp> & {
      initial: boolean;
      principalEqualsInitial?: boolean;
      requestedPrincipalEqualsInitial?: boolean;
      changed: ReturnType<typeof receivingMetadataChanges>;
    }
  > = [];
  const counts = { controllerChecks: 0, truncated: false };
  const store = pair.source.host.store;
  const getTask = store.getTask.bind(store);
  const observer = vi.spyOn(store, "getTask").mockImplementation((...args) => {
    const stack = args[0] === taskId ? (new Error().stack ?? "") : "";
    const controllerCheck = /at check \([^\n]*features[\\/]manager[\\/]execution\.ts:/u.test(stack);
    if (controllerCheck) counts.controllerChecks++;
    const actual = getTask(...args);
    if (!controllerCheck) return actual;
    if (stamps.length >= 32) {
      counts.truncated = true;
      return actual;
    }
    const sample = actual && structuredClone(actual);
    const initial = baseline === undefined;
    if (sample && initial) baseline = sample;
    const stamp = receivingMetadataStamp(sample);
    const original = baseline && receivingMetadataStamp(baseline);
    stamps.push({
      ...stamp,
      initial,
      principalEqualsInitial: original
        ? stamp.principalDigest === original.principalDigest
        : undefined,
      requestedPrincipalEqualsInitial: baseline
        ? managerDigest(args[1]) === managerDigest(baseline.principalKey)
        : undefined,
      changed: receivingMetadataChanges(baseline, sample),
    });
    return actual;
  });
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    observer.mockRestore();
  };
  pair.ownObserverCleanup(dispose);
  return { stamps, counts, dispose };
}

function observeReceivingSourceExecution(pair: ReceivingPair) {
  const requests: Array<{ operation: string; requestId: string }> = [];
  const failures: Array<{ port: string; error: string; operation?: string; requestId?: string }> =
    [];
  const failed = (
    port: string,
    error: unknown,
    requested?: { operation: string; requestId: string },
  ): never => {
    failures.push({
      port,
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      ...requested,
    });
    throw error;
  };
  const source = pair.source.assembly.source;
  if (!source.remote.qualifyExecutionReview)
    throw new Error("Actual Source execution qualification port is absent");
  const qualify = source.remote.qualifyExecutionReview.bind(source.remote);
  const qualifying = vi
    .spyOn(source.remote, "qualifyExecutionReview")
    .mockImplementation(async (...args) => {
      try {
        return await qualify(...args);
      } catch (error) {
        return failed("Source.remote.qualifyExecutionReview", error);
      }
    });
  const read = source.remote.read.bind(source.remote);
  const reading = vi.spyOn(source.remote, "read").mockImplementation(async (...args) => {
    try {
      return await read(...args);
    } catch (error) {
      return failed("Source.remote.read", error);
    }
  });
  const request = source.connections.request.bind(source.connections);
  const requesting = vi.spyOn(source.connections, "request").mockImplementation(async (...args) => {
    requests.push({ operation: args[2].operation, requestId: args[1] });
    try {
      return await request(...args);
    } catch (error) {
      return failed("Source.connections.request", error, {
        operation: args[2].operation,
        requestId: args[1],
      });
    }
  });
  pair.ownObserverCleanup(() => {
    qualifying.mockRestore();
    reading.mockRestore();
    requesting.mockRestore();
  });
  return { failures, requests };
}

function observeReceivingInitialization(pair: ReceivingPair) {
  const boundaries = pair.boundaries;
  if (!boundaries) return;
  const remote = pair.source.assembly.source.remote;
  const cleanup: Array<() => void> = [];
  for (const method of ["startReview", "startExecutionReview"] as const) {
    const start = remote[method];
    if (!start) continue;
    const observed = async (...args: Parameters<typeof start>) => {
      boundaries.openReview(args[0].requestId);
      const port = `Source.remote.${method}`;
      const call = boundaries.enter(port, { requestId: args[0].requestId });
      try {
        const actual = (await Reflect.apply(start, remote, args)) as Awaited<
          ReturnType<typeof start>
        >;
        boundaries.settle(port, "return", call);
        return actual;
      } catch (error) {
        boundaries.settle(port, "throw", call, { errors: receivingBoundaryErrors(error) });
        throw error;
      }
    };
    // Preserve the earlier publication spy itself; spying on that same spy would replace it.
    Object.assign(remote, { [method]: observed });
    cleanup.push(() => {
      Object.assign(remote, { [method]: start });
    });
  }
  const source = pair.source.assembly.source;
  const review = source.connections.review;
  source.connections.review = async (...args) => {
    boundaries.openReview(args[1]);
    const port = "Source.connections.review";
    const call = boundaries.enter(port, { requestId: args[1], operation: args[2].operation });
    try {
      const actual = (await Reflect.apply(review, source.connections, args)) as Awaited<
        ReturnType<typeof review>
      >;
      boundaries.settle(port, "return", call, {
        requestId: actual.result.requestId,
        resultState: actual.result.state,
      });
      return actual;
    } catch (error) {
      boundaries.settle(port, "throw", call, { errors: receivingBoundaryErrors(error) });
      throw error;
    }
  };
  cleanup.push(() => {
    source.connections.review = review;
  });
  pair.ownObserverCleanup(() => {
    for (const restore of cleanup.toReversed()) restore();
  });
  observeReceivingSourceFailure(pair);
}

function receivingProgressStamp(task: StoredManagerTask["task"]) {
  return {
    revision: task.revision,
    resultRevision: task.resultRevision,
    generation: task.executionGeneration ?? 0,
    state: task.state,
    reviewAttemptId: task.review?.attemptId,
    failureCode: task.failure?.code,
  };
}

function observeReceivingSourceFailure(pair: ReceivingPair) {
  const boundaries = pair.boundaries!;
  // This is the EXISTING constructed Controller, not a test replacement or state inspection.
  const existing: unknown = Reflect.get(pair.source.host.service, "execution");
  if (
    !existing ||
    typeof existing !== "object" ||
    typeof Reflect.get(existing, "failure") !== "function"
  )
    throw new Error("Existing Source execution.failure method is unavailable");
  const controller = existing as {
    failure(taskId: string, error: unknown, proposalRevision?: number): void;
  };
  const nativeFailure = controller.failure.bind(controller);
  let failureInvocationId: number | undefined;
  const failure = vi.spyOn(controller, "failure").mockImplementation((...args) => {
    const port = "Source.execution.failure.originalThrowable";
    const call = boundaries.enter(
      port,
      { taskId: args[0], proposalRevision: args[2], errors: receivingBoundaryErrors(args[1]) },
      true,
    );
    const previous = failureInvocationId;
    failureInvocationId = call.callId;
    try {
      const actual = nativeFailure(...args);
      boundaries.settle(port, "return", call);
      return actual;
    } catch (error) {
      boundaries.settle(port, "throw", call, { errors: receivingBoundaryErrors(error) });
      throw error;
    } finally {
      failureInvocationId = previous;
    }
  });
  const store = pair.source.host.store;
  const mutate = store.mutateTask.bind(store);
  const mutation = vi.spyOn(store, "mutateTask").mockImplementation((...args) => {
    const operation = args[1] as {
      action?: unknown;
      taskId?: string;
      revision?: number;
      changes?: { failure?: unknown };
    } | null;
    if (operation?.action !== "progress" || !operation.changes?.failure) return mutate(...args);
    const port = "Source.store.mutateTask.progressCallsite";
    const call = boundaries.enter(
      port,
      {
        action: "progress",
        requestId: args[0].requestId,
        taskId: operation.taskId,
        revision: operation.revision,
        failureInvocationId,
        // A callsite stack is explicitly separate from the original Throwable above.
        callsiteFrames: receivingBoundaryFrames(new Error().stack ?? ""),
      },
      true,
    );
    try {
      const actual = mutate(...args); // SAME reducer; never inspect or invoke it separately.
      boundaries.settle(port, "return", call, {
        ...receivingProgressStamp(actual),
        failureInvocationId,
      });
      return actual;
    } catch (error) {
      boundaries.settle(port, "throw", call, {
        errors: receivingBoundaryErrors(error),
        failureInvocationId,
      });
      throw error;
    }
  });
  pair.ownObserverCleanup(() => {
    mutation.mockRestore();
    failure.mockRestore();
  });
}

function observeReceivingReviewOperation(pair: ReceivingPair) {
  const boundaries = pair.boundaries;
  if (!boundaries) throw new Error("Review preparation observation was not selected");
  const prototype = ManagerReviewService.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "operation");
  if (!descriptor || typeof descriptor.value !== "function")
    throw new Error("Existing review operation method is unavailable");
  type Run = (this: unknown, signal: AbortSignal) => Promise<unknown>;
  type Operation = (this: ManagerReviewService, run: Run) => Promise<unknown>;
  const original = descriptor.value as Operation;
  const diagnostic = {
    operationCalls: 0,
    runCalls: 0,
    pendingRuns: 0,
    observerFailures: 0,
    metadataDrops: 0,
  };
  let enabled = true;
  const observerFailure = () => {
    try {
      if (!enabled) return;
      diagnostic.observerFailures++;
      try {
        boundaries.record(
          "Review.operation.observerFailure",
          "throw",
          {
            errors: [{ name: "DiagnosticObserverFailure", frames: [] }],
          },
          true,
        );
      } catch {
        diagnostic.metadataDrops++;
      }
    } catch {
      /* Even failure recording cannot change native P/Q or reject a side chain. */
    }
  };
  const safely = (observe: () => void) => {
    if (!enabled) return;
    try {
      observe();
    } catch {
      observerFailure();
    }
  };
  const watchedRun = (run: Run) =>
    function (this: unknown, signal: AbortSignal) {
      diagnostic.runCalls++;
      diagnostic.pendingRuns++;
      let call: ReturnType<typeof boundaries.enter> | undefined;
      safely(() => {
        call = boundaries.enter(
          "Review.operation.runBeforeCatch",
          {
            callsiteFrames: receivingBoundaryFrames(new Error().stack ?? ""),
          },
          true,
        );
      });
      let actual: Promise<unknown>;
      try {
        actual = Reflect.apply(run, this, [signal]) as Promise<unknown>;
      } catch (error) {
        safely(() => {
          diagnostic.pendingRuns--;
          if (call)
            boundaries.settle("Review.operation.runBeforeCatch", "synchronousThrow", call, {
              errors: receivingBoundaryErrors(error),
            });
        });
        throw error; // SAME original Throwable; no native recovery.
      }
      try {
        const side = actual.then(
          () =>
            safely(() => {
              diagnostic.pendingRuns--;
              if (call) boundaries.settle("Review.operation.runBeforeCatch", "return", call);
            }),
          (error) =>
            safely(() => {
              diagnostic.pendingRuns--;
              if (call)
                boundaries.settle("Review.operation.runBeforeCatch", "reject", call, {
                  errors: receivingBoundaryErrors(error),
                });
            }),
        );
        // This catch owns diagnostic failures ONLY. The owner still awaits the original P.
        void side.catch(() => {
          try {
            observerFailure();
          } catch {
            /* Never reject a side observer. */
          }
        });
      } catch {
        observerFailure();
      }
      return actual; // EXACT original P tracked by native pending/active/close.
    };
  const operation: Operation = function (this: ManagerReviewService, run: Run) {
    diagnostic.operationCalls++;
    return Reflect.apply(original, this, [watchedRun(run)]) as Promise<unknown>; // EXACT native Q.
  };
  Object.defineProperty(prototype, "operation", { ...descriptor, value: operation });
  pair.ownObserverCleanup(() => {
    enabled = false;
    Object.defineProperty(prototype, "operation", descriptor);
  });
  return diagnostic;
}

function observeReceivingStatusRequests(
  pair: ReceivingPair,
  preparation: ReturnType<typeof observeReceivingReviewOperation> | undefined,
) {
  if (!preparation) return undefined;
  const boundaries = pair.boundaries!;
  const connections = pair.source.assembly.source.connections;
  const original = connections.request; // Preserve the EXISTING request/error observer as well.
  const descriptor = Object.getOwnPropertyDescriptor(connections, "request");
  let enabled = true;
  const diagnostic = { observerFailures: 0, selections: boundaries.statusSelection };
  const safely = (observe: () => void) => {
    if (!enabled) return;
    try {
      observe();
    } catch {
      diagnostic.observerFailures++;
    }
  };
  const observed: typeof original = function (this: typeof connections, ...args) {
    if (!enabled || args[2].operation !== "status" || preparation.pendingRuns === 0)
      return Reflect.apply(original, this, args) as ReturnType<typeof original>;
    const requestId = args[1];
    const port = "Source.connections.request.status";
    let release: (() => void) | undefined;
    let call: ReturnType<typeof boundaries.enter> | undefined;
    safely(() => {
      release = boundaries.selectStatusRequest(requestId);
      call = boundaries.enter(port, { operation: "status", requestId }, true);
    });
    let actual: ReturnType<typeof original>;
    try {
      actual = Reflect.apply(original, this, args) as ReturnType<typeof original>;
    } catch (error) {
      safely(() => {
        try {
          if (call)
            boundaries.settle(port, "synchronousThrow", call, {
              operation: "status",
              requestId,
              errors: receivingBoundaryErrors(error),
            });
        } finally {
          release?.();
        }
      });
      throw error;
    }
    try {
      const side = actual.then(
        (result) =>
          safely(() => {
            try {
              if (call)
                boundaries.settle(port, "return", call, {
                  operation: "status",
                  requestId,
                  resultState: result.result.state,
                  evidenceKind: result.result.evidence?.kind,
                });
            } finally {
              release?.();
            }
          }),
        (error) =>
          safely(() => {
            try {
              if (call)
                boundaries.settle(port, "reject", call, {
                  operation: "status",
                  requestId,
                  errors: receivingBoundaryErrors(error),
                });
            } finally {
              release?.();
            }
          }),
      );
      void side.catch(() =>
        safely(() => {
          diagnostic.observerFailures++;
          release?.();
        }),
      );
    } catch {
      safely(() => {
        diagnostic.observerFailures++;
        release?.();
      });
    }
    return actual; // EXACT original P; no recovery, extra await, native guard or wire/body changes.
  };
  Object.defineProperty(connections, "request", {
    configurable: true,
    enumerable: true,
    writable: true,
    ...descriptor,
    value: observed,
  });
  pair.ownObserverCleanup(() => {
    enabled = false;
    boundaries.clearStatusRequests();
    if (descriptor) Object.defineProperty(connections, "request", descriptor);
    else Reflect.deleteProperty(connections, "request");
  });
  return diagnostic;
}

interface ReceivingAwaitDetails {
  operation?: string;
  requestId?: string;
  issuedAt?: number;
  expiresAt?: number;
  callsiteFrames?: string[];
  generation?: number;
  terminalCount?: number;
  stepCount?: number;
  errors?: ReturnType<typeof receivingBoundaryErrors>;
}

function receivingAwaitTimeline(pair: ReceivingPair, port: string) {
  const started = performance.now();
  let enabled = true;
  const trace = {
    entries: [] as Array<
      ReceivingAwaitDetails & {
        sequence: number;
        atMs: number;
        port: string;
        stage: string;
        callId?: number;
        elapsedMs?: number;
        operationEntrySequence?: number;
      }
    >,
    total: 0,
    dropped: 0,
    truncated: false,
    observerFailures: 0,
  };
  const safely = (observe: () => void) => {
    if (!enabled) return;
    try {
      observe();
    } catch {
      trace.observerFailures++;
    }
  };
  const record = (
    stage: string,
    details: Omit<(typeof trace.entries)[number], "sequence" | "atMs" | "port" | "stage"> = {},
  ) => {
    const sequence = ++trace.total;
    if (trace.entries.length < 64)
      trace.entries.push({ sequence, atMs: performance.now() - started, port, stage, ...details });
    else {
      trace.dropped++;
      trace.truncated = true;
    }
    return sequence;
  };
  const enter = (details: ReceivingAwaitDetails = {}) => {
    const beginning = performance.now();
    let operationEntrySequence: number | undefined;
    let callId: number | undefined;
    safely(() => {
      operationEntrySequence = pair.boundaries?.trace.entries.findLast(
        (entry) => entry.port === "Review.operation.runBeforeCatch" && entry.stage === "enter",
      )?.sequence;
      callId = record("enter", { operationEntrySequence, ...details });
    });
    return { callId, beginning, operationEntrySequence };
  };
  const settle = (
    stage: string,
    call: ReturnType<typeof enter>,
    details: () => ReceivingAwaitDetails = () => ({}),
  ) => {
    safely(() => {
      record(stage, {
        callId: call.callId,
        elapsedMs: performance.now() - call.beginning,
        operationEntrySequence: call.operationEntrySequence,
        ...details(),
      });
    });
  };
  const follow = <T>(
    actual: Promise<T>,
    call: ReturnType<typeof enter>,
    summarize: (result: T) => ReceivingAwaitDetails,
  ): Promise<T> => {
    try {
      const side = actual.then(
        (result) => settle("return", call, () => summarize(result)),
        (error) => settle("reject", call, () => ({ errors: receivingBoundaryErrors(error) })),
      );
      void side.catch(() => {
        safely(() => {
          trace.observerFailures++;
        });
      });
    } catch {
      safely(() => {
        trace.observerFailures++;
      });
    }
    return actual; // Native caller receives its EXACT original P; side observers never recover it.
  };
  return {
    trace,
    enter,
    settle,
    follow,
    disable: () => {
      enabled = false;
    },
  };
}

/** Actual public proof and disconnect boundaries; no lease/map/socket internals are inspected. */
function observeReceivingLeaseLifetime(pair: ReceivingPair, failureCase?: ReceivingFailureCase) {
  if (failureCase && failureCase !== "failed-continue") return undefined;
  const proof = pair.source.assembly.peer.proof;
  const originalProof = proof.prove;
  const proofs = receivingAwaitTimeline(pair, "Source.peer.proof.prove");
  const proving = vi.spyOn(proof, "prove").mockImplementation(function (
    this: typeof proof,
    ...args
  ) {
    const challenge = args[0];
    const call = proofs.enter({
      operation: challenge.operation,
      requestId: challenge.requestId,
      generation: challenge.execution?.generation,
      issuedAt: challenge.issuedAt,
      expiresAt: challenge.expiresAt,
    });
    let actual: ReturnType<typeof originalProof>;
    try {
      actual = Reflect.apply(originalProof, this, args) as ReturnType<typeof originalProof>;
    } catch (error) {
      proofs.settle("synchronousThrow", call, () => ({ errors: receivingBoundaryErrors(error) }));
      throw error;
    }
    return proofs.follow(actual, call, () => ({}));
  });
  const target = pair.target.assembly.peer.service;
  const originalDisconnect = target.disconnect;
  const disconnects = receivingAwaitTimeline(pair, "Target.peer.service.disconnect");
  const disconnecting = vi.spyOn(target, "disconnect").mockImplementation(function (
    this: typeof target,
    ...args
  ) {
    const call = disconnects.enter();
    disconnects.settle("callsite", call, () => ({
      callsiteFrames: receivingBoundaryFrames(new Error().stack ?? ""),
    }));
    try {
      const result = Reflect.apply(originalDisconnect, this, args) as ReturnType<
        typeof originalDisconnect
      >;
      disconnects.settle("return", call);
      return result;
    } catch (error) {
      disconnects.settle("synchronousThrow", call, () => ({
        errors: receivingBoundaryErrors(error),
      }));
      throw error;
    }
  });
  pair.ownObserverCleanup(() => {
    proofs.disable();
    disconnects.disable();
    proving.mockRestore();
    disconnecting.mockRestore();
  });
  return { proofs: proofs.trace, disconnects: disconnects.trace };
}

function observeReceivingObservationAwaits(pair: ReceivingPair, failureCase: ReceivingFailureCase) {
  if (failureCase !== "failed-continue") return undefined;
  const service = pair.source.host.service;
  const remote = pair.source.assembly.source.remote;
  const api = service.readExecutionObservations;
  const read = remote.read;
  if (typeof api !== "function" || typeof read !== "function")
    throw new Error("Existing live native observation methods are unavailable");
  const apiDescriptor = Object.getOwnPropertyDescriptor(service, "readExecutionObservations");
  const readDescriptor = Object.getOwnPropertyDescriptor(remote, "read");
  const apiTimeline = receivingAwaitTimeline(pair, "Source.service.readExecutionObservations");
  const readTimeline = receivingAwaitTimeline(pair, "Source.remote.read.actual");
  const observedApi: typeof api = function (this: typeof service, ...args) {
    let callsiteFrames: string[] | undefined;
    try {
      callsiteFrames = receivingBoundaryFrames(new Error().stack ?? "")
        .filter((frame) => frame.includes("features/manager-suite/manager-review/"))
        .slice(0, 3);
    } catch {
      apiTimeline.trace.observerFailures++;
    }
    const call = apiTimeline.enter({ callsiteFrames });
    let actual: ReturnType<typeof api>;
    try {
      actual = Reflect.apply(api, this, args) as ReturnType<typeof api>;
    } catch (error) {
      apiTimeline.settle("synchronousThrow", call, () => ({
        errors: receivingBoundaryErrors(error),
      }));
      throw error;
    }
    return apiTimeline.follow(actual, call, (result) => ({
      terminalCount: result.producerTerminals.length,
      generation: result.execution.generation,
    }));
  };
  const observedRead: typeof read = function (this: typeof remote, ...args) {
    const call = readTimeline.enter();
    let actual: ReturnType<typeof read>;
    try {
      actual = Reflect.apply(read, this, args) as ReturnType<typeof read>;
    } catch (error) {
      readTimeline.settle("synchronousThrow", call, () => ({
        errors: receivingBoundaryErrors(error),
      }));
      throw error;
    }
    return readTimeline.follow(actual, call, (result) => ({
      stepCount: result?.snapshot.steps.length,
      generation: result?.snapshot.execution?.generation,
    }));
  };
  Object.defineProperty(service, "readExecutionObservations", {
    configurable: true,
    enumerable: true,
    writable: true,
    ...apiDescriptor,
    value: observedApi,
  });
  // Core's deferred forwarder resolves this live member by Reflect.get on EVERY actual call.
  Object.defineProperty(remote, "read", {
    configurable: true,
    enumerable: true,
    writable: true,
    ...readDescriptor,
    value: observedRead,
  });
  pair.ownObserverCleanup(() => {
    apiTimeline.disable();
    readTimeline.disable();
    if (apiDescriptor) Object.defineProperty(service, "readExecutionObservations", apiDescriptor);
    else Reflect.deleteProperty(service, "readExecutionObservations");
    if (readDescriptor) Object.defineProperty(remote, "read", readDescriptor);
    else Reflect.deleteProperty(remote, "read");
  });
  return { api: apiTimeline.trace, read: readTimeline.trace };
}

function observeReceivingTargetEvidence(pair: ReceivingPair) {
  const boundaries = pair.boundaries;
  const failures: Array<{ port: string; error: string }> = [];
  const failed = (port: string, error: unknown): never => {
    failures.push({
      port,
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
    });
    throw error;
  };
  const guardObservers: Array<() => void> = [];
  const guard = (actual: { assertCurrent(): void }, port: string) => {
    const assert = actual.assertCurrent.bind(actual);
    const observed = vi.spyOn(actual, "assertCurrent").mockImplementation((...args) => {
      try {
        return assert(...args);
      } catch (error) {
        return failed(`${port}.assertCurrent`, error);
      }
    });
    guardObservers.push(() => observed.mockRestore());
  };
  const service = pair.target.host.service;
  const task = service.readDelegatedTask.bind(service);
  const taskRead = vi.spyOn(service, "readDelegatedTask").mockImplementation(async (...args) => {
    const call = boundaries?.acceptsRequest(args[0].requestId)
      ? boundaries.enter("Target.service.readDelegatedTask", { requestId: args[0].requestId })
      : undefined;
    try {
      const actual = await task(...args);
      if (call)
        boundaries!.settle("Target.service.readDelegatedTask", "return", call, {
          revision: actual.task.revision,
        });
      return actual;
    } catch (error) {
      if (call)
        boundaries!.settle("Target.service.readDelegatedTask", "throw", call, {
          errors: receivingBoundaryErrors(error),
        });
      return failed("Target.service.readDelegatedTask", error);
    }
  });
  const review = service.readDelegatedExecutionReview.bind(service);
  const reviewRead = vi
    .spyOn(service, "readDelegatedExecutionReview")
    .mockImplementation(async (...args) => {
      try {
        return await review(...args);
      } catch (error) {
        return failed("Target.service.readDelegatedExecutionReview", error);
      }
    });
  const effective = service.getEffectiveExecution.bind(service);
  const executionRead = vi.spyOn(service, "getEffectiveExecution").mockImplementation((...args) => {
    try {
      const actual = effective(...args);
      guard(actual, "Target.service.getEffectiveExecution");
      return actual;
    } catch (error) {
      return failed("Target.service.getEffectiveExecution", error);
    }
  });
  const terminal = service.getProducerTerminal.bind(service);
  const terminalRead = vi.spyOn(service, "getProducerTerminal").mockImplementation((...args) => {
    try {
      return terminal(...args);
    } catch (error) {
      return failed("Target.service.getProducerTerminal", error);
    }
  });
  const files = pair.target.host.files;
  const capture = files.capturePlacement.bind(files);
  const placementCapture = boundaries
    ? vi.spyOn(files, "capturePlacement").mockImplementation(async (...args) => {
        const call = boundaries?.acceptsRequest(args[1].requestId)
          ? boundaries.enter("Target.files.capturePlacement", { requestId: args[1].requestId })
          : undefined;
        try {
          const actual = await capture(...args);
          if (call) boundaries!.settle("Target.files.capturePlacement", "return", call);
          return actual;
        } catch (error) {
          if (call)
            boundaries!.settle("Target.files.capturePlacement", "throw", call, {
              errors: receivingBoundaryErrors(error),
            });
          throw error;
        }
      })
    : undefined;
  const nativeReadFile = files.readFile.bind(files);
  const fileRead = vi.spyOn(files, "readFile").mockImplementation(async (...args) => {
    const call = boundaries?.acceptsRequest(args[1].requestId)
      ? boundaries.enter("Target.files.readFile", { requestId: args[1].requestId })
      : undefined;
    try {
      const actual = await nativeReadFile(...args);
      if (call) boundaries!.settle("Target.files.readFile", "return", call);
      return actual;
    } catch (error) {
      if (call)
        boundaries!.settle("Target.files.readFile", "throw", call, {
          errors: receivingBoundaryErrors(error),
        });
      return failed("Target.files.readFile", error);
    }
  });
  const assertFile = files.assertFile.bind(files);
  const fileAssert = vi.spyOn(files, "assertFile").mockImplementation((...args) => {
    try {
      return assertFile(...args);
    } catch (error) {
      return failed("Target.files.assertFile", error);
    }
  });
  pair.ownObserverCleanup(() => {
    taskRead.mockRestore();
    reviewRead.mockRestore();
    executionRead.mockRestore();
    terminalRead.mockRestore();
    fileRead.mockRestore();
    placementCapture?.mockRestore();
    fileAssert.mockRestore();
    for (const dispose of guardObservers.toReversed()) dispose();
  });
  return { failures };
}

type ReceivingRemoteRecord = ReturnType<ReceivingPair["source"]["host"]["store"]["remote"]["get"]>;

function receivingPublicationRecord(record: ReceivingRemoteRecord) {
  return record
    ? {
        recordId: record.id,
        role: record.role,
        phase: record.phase,
        requestId: record.requestId,
        stepIds: record.stepIds,
      }
    : undefined;
}

function receivingPublicationSnapshot(snapshot: ManagerRemoteSnapshot | undefined) {
  return snapshot
    ? {
        taskRevision: snapshot.taskRevision,
        resultRevision: snapshot.resultRevision,
        generation: snapshot.execution?.generation,
        steps: snapshot.steps.map(({ stepId, state }) => ({ stepId, state })),
        hasReviewer: snapshot.reviewer !== undefined,
        hasReviewerWitness: snapshot.reviewerWitness !== undefined,
        hasReview: snapshot.review !== undefined,
      }
    : undefined;
}

function receivingPublicationPacket(packet: unknown) {
  if (typeof packet !== "object" || packet === null) return {};
  return {
    packetKind:
      "kind" in packet && typeof packet.kind === "string" ? packet.kind.slice(0, 64) : undefined,
    packetDigest:
      "packetDigest" in packet && typeof packet.packetDigest === "string"
        ? packet.packetDigest.slice(0, 64)
        : undefined,
  };
}

function receivingPublicationError(error: unknown) {
  if (!(error instanceof Error)) return { name: typeof error, frames: [] };
  return {
    name: error.name.slice(0, 64),
    code: "code" in error && typeof error.code === "string" ? error.code.slice(0, 64) : undefined,
    frames: (error.stack ?? "")
      .split("\n")
      .filter((line) => /^\s*at /.test(line))
      .slice(0, 8)
      .map((line) => line.trim().slice(0, 300)),
  };
}

interface ReceivingPublicationDetails {
  callId?: number;
  recordId?: string;
  requestId?: string;
  attemptId?: string;
  operation?: string;
  packetKind?: string;
  packetDigest?: string;
  before?: ReturnType<typeof receivingPublicationRecord>;
  after?: ReturnType<typeof receivingPublicationRecord>;
  cas?: boolean;
  resultState?: string;
  evidenceKind?: string;
  snapshot?: ReturnType<typeof receivingPublicationSnapshot>;
  error?: ReturnType<typeof receivingPublicationError>;
}
type ReceivingPublicationRecorder = (
  port: string,
  stage: string,
  details?: ReceivingPublicationDetails,
) => number;

function observeReceivingReviewPublication(pair: ReceivingPair) {
  const trace = {
    entries: [] as Array<
      ReceivingPublicationDetails & { sequence: number; port: string; stage: string }
    >,
    total: 0,
    dropped: 0,
    truncated: false,
  };
  const record: ReceivingPublicationRecorder = (port, stage, details = {}) => {
    const sequence = ++trace.total;
    if (trace.entries.length < 128) trace.entries.push({ sequence, port, stage, ...details });
    else {
      trace.dropped++;
      trace.truncated = true;
    }
    return sequence;
  };
  const failed = (port: string, callId: number, error: unknown): never => {
    record(port, "throw", { callId, error: receivingPublicationError(error) });
    throw error;
  };
  const source = pair.source.assembly.source;
  const remote = source.remote;
  const store = pair.source.host.store.remote;
  const get = store.get.bind(store);
  const associate = remote.associate!.bind(remote);
  const associating = vi.spyOn(remote, "associate").mockImplementation(async (...args) => {
    const port = "Source.remote.associate";
    const callId = record(port, "enter", {
      recordId: args[0].recordId,
      requestId: args[0].requestId,
      before: args[0].recordId ? receivingPublicationRecord(get(args[0].recordId)) : undefined,
    });
    try {
      const actual = await associate(...args);
      record(port, "return", { callId, snapshot: receivingPublicationSnapshot(actual.snapshot) });
      return actual;
    } catch (error) {
      return failed(port, callId, error);
    }
  });
  const start = remote.startExecutionReview!.bind(remote);
  const starting = vi.spyOn(remote, "startExecutionReview").mockImplementation(async (...args) => {
    const port = "Source.remote.startExecutionReview";
    const callId = record(port, "enter", {
      recordId: args[0].recordId,
      requestId: args[0].requestId,
      ...receivingPublicationPacket(args[0].packet),
    });
    try {
      const actual = await start(...args);
      record(port, "return", { callId, snapshot: receivingPublicationSnapshot(actual.snapshot) });
      return actual;
    } catch (error) {
      return failed(port, callId, error);
    }
  });
  const review = source.connections.review.bind(source.connections);
  const reviewing = vi.spyOn(source.connections, "review").mockImplementation(async (...args) => {
    const port = "Source.connections.review";
    const callId = record(port, "enter", {
      requestId: args[1],
      operation: args[2].operation,
      ...receivingPublicationPacket(args[3]),
    });
    try {
      const actual = await review(...args);
      record(port, "return", {
        callId,
        requestId: actual.result.requestId,
        operation: actual.result.operation,
        resultState: actual.result.state,
        evidenceKind: actual.result.evidence?.kind,
      });
      return actual;
    } catch (error) {
      return failed(port, callId, error);
    }
  });
  const execution = source.connections.execution.bind(source.connections);
  const executing = vi
    .spyOn(source.connections, "execution")
    .mockImplementation(async (...args) => {
      const port = "Source.connections.execution";
      const callId = record(port, "enter", {
        requestId: args[1],
        operation: args[2].operation,
        ...receivingPublicationPacket(args[3]),
      });
      try {
        const actual = await execution(...args);
        record(port, "return", {
          callId,
          requestId: actual.result.requestId,
          operation: actual.result.operation,
          resultState: actual.result.state,
          evidenceKind: actual.result.evidence?.kind,
        });
        return actual;
      } catch (error) {
        return failed(port, callId, error);
      }
    });
  const begin = store.beginDispatch.bind(store);
  const beginning = vi.spyOn(store, "beginDispatch").mockImplementation((...args) => {
    const port = "Source.store.remote.beginDispatch";
    const callId = record(port, "enter", {
      recordId: args[0],
      before: receivingPublicationRecord(get(args[0])),
    });
    try {
      const actual = begin(...args);
      record(port, "return", {
        callId,
        cas: actual,
        after: receivingPublicationRecord(get(args[0])),
      });
      return actual;
    } catch (error) {
      return failed(port, callId, error);
    }
  });
  const observe = store.observe.bind(store);
  const observing = vi.spyOn(store, "observe").mockImplementation((...args) => {
    const port = "Source.store.remote.observe";
    const callId = record(port, "enter", {
      recordId: args[0],
      before: receivingPublicationRecord(get(args[0])),
      snapshot: receivingPublicationSnapshot(args[1]),
    });
    try {
      const actual = observe(...args);
      record(port, "return", { callId, after: receivingPublicationRecord(actual) });
      return actual;
    } catch (error) {
      return failed(port, callId, error);
    }
  });
  const target = pair.target.host.service;
  const accept = target.acceptDelegatedExecutionReview.bind(target);
  const accepting = vi
    .spyOn(target, "acceptDelegatedExecutionReview")
    .mockImplementation(async (...args) => {
      const port = "Target.host.service.acceptDelegatedExecutionReview";
      const callId = record(port, "enter", {
        ...receivingPublicationPacket(args[0]),
        attemptId: args[0].attemptId,
        requestId: args[1].requestId,
      });
      try {
        const actual = await accept(...args);
        record(port, "return", { callId, snapshot: receivingPublicationSnapshot(actual) });
        return actual;
      } catch (error) {
        return failed(port, callId, error);
      }
    });
  pair.ownObserverCleanup(() => {
    associating.mockRestore();
    starting.mockRestore();
    reviewing.mockRestore();
    executing.mockRestore();
    beginning.mockRestore();
    observing.mockRestore();
    accepting.mockRestore();
  });
  return { trace, record };
}

function observeReceivingPeerLayer(
  pair: ReceivingPair,
  publication?: ReceivingPublicationRecorder,
) {
  const failures: Array<{ port: string; error: string }> = [];
  const completed: Array<{ state: string; operation: string; requestId: string }> = [];
  const counts = { challenges: 0, admissions: 0, executions: 0 };
  const failed = (port: string, error: unknown): never => {
    failures.push({
      port,
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
    });
    throw error;
  };
  const service = pair.target.assembly.peer.service;
  const issue = service.issueChallenge.bind(service);
  const issuing = vi.spyOn(service, "issueChallenge").mockImplementation((...args) => {
    try {
      const actual = issue(...args);
      counts.challenges++;
      return actual;
    } catch (error) {
      return failed("Target.peer.service.issueChallenge", error);
    }
  });
  const admit = service.admit.bind(service);
  const admitting = vi.spyOn(service, "admit").mockImplementation(async (...args) => {
    try {
      const actual = await admit(...args);
      counts.admissions++;
      return actual;
    } catch (error) {
      return failed("Target.peer.service.admit", error);
    }
  });
  const execute = service.execute.bind(service);
  const executing = vi.spyOn(service, "execute").mockImplementation(async (...args) => {
    const port = "Target.peer.service.execute";
    const payload = args[1];
    const callId = publication?.(port, "enter", {
      operation:
        typeof payload === "object" &&
        payload !== null &&
        "operation" in payload &&
        typeof payload.operation === "string"
          ? payload.operation.slice(0, 64)
          : undefined,
      ...receivingPublicationPacket(args[2]),
    });
    try {
      const actual = await execute(...args);
      publication?.(port, "return", {
        callId,
        operation: actual.operation,
        requestId: actual.requestId,
        resultState: actual.state,
        evidenceKind: actual.evidence?.kind,
      });
      counts.executions++;
      completed.push({
        state: actual.state,
        operation: actual.operation,
        requestId: actual.requestId,
      });
      if (completed.length > 64) completed.shift();
      return actual;
    } catch (error) {
      publication?.(port, "throw", { callId, error: receivingPublicationError(error) });
      return failed("Target.peer.service.execute", error);
    }
  });
  pair.ownObserverCleanup(() => {
    issuing.mockRestore();
    admitting.mockRestore();
    executing.mockRestore();
  });
  return { failures, counts, completed };
}

function observeReceivingContinuationPeer(pair: ReceivingPair, failureCase: ReceivingFailureCase) {
  if (failureCase !== "failed-continue")
    return { publicationObserved: undefined, targetPeerObserved: undefined };
  const publication = observeReceivingReviewPublication(pair);
  return {
    publicationObserved: publication.trace,
    targetPeerObserved: observeReceivingPeerLayer(pair, publication.record),
  };
}

async function holdReceivingUnassociatedTarget(
  pair: ReceivingPair,
  taskId: string,
  binding: Awaited<ReturnType<typeof enrollReceivingTask>>["binding"],
  sourceObserved: ReturnType<typeof observeReceivingExecution>,
  sourceRequests: ReturnType<typeof observeReceivingSourceExecution>,
  peerObserved: ReturnType<typeof observeReceivingPeerLayer>,
) {
  await vi.waitFor(
    () => {
      const producer = executionReceivingProducer(pair.source, taskId, "a1");
      const call = pair.source.calls.find((entry) =>
        entry.prompt.startsWith("Collect A1 approved year prerequisites"),
      );
      expect(producer.row.phase).toBe("running");
      expect(call).toBeDefined();
      expect(
        sourceObserved.events.some(
          ({ agentId, event }) =>
            agentId === producer.row.agentId &&
            event.type === "turn_started" &&
            event.turnId === call!.turnId,
        ),
      ).toBe(true);
    },
    { timeout: 12000, interval: 50 },
  );
  const accepted = executionReceivingProducer(pair.source, taskId, "a1");
  const assertNoTarget = () => {
    expect(pair.target.host.store.getTask(binding.targetTaskId, "owner")).toBeNull();
    expect(pair.target.queue.store.list().flatMap((batch) => batch.tasks)).toEqual([]);
    expect(pair.target.calls).toEqual([]);
  };
  assertNoTarget();
  const firstRequest = sourceRequests.requests.length;
  const link = pair.source.assembly.peer.links.get(binding.grantId);
  if (!link) throw new Error("Actual saved task-bound peer link is absent");
  // Start only the existing narrow lease transport; no task/status/worker allocation occurs here.
  const lease = await pair.source.assembly.source.connections.request(
    link,
    `causal-unassociated-lease:${randomUUID()}`,
    { operation: "issuerLease" },
  );
  expect(lease.result.state).toBe("completed");
  expect(lease.result.evidence?.kind).toBe("issuerLease");
  lease.assertCurrent();
  const leases = peerObserved.completed.filter((entry) => entry.operation === "issuerLease").length;
  const started = performance.now();
  // The native poll interval is 1000ms and existing issuer renewal is 1500ms.
  await delay(1800);
  expect(performance.now() - started).toBeGreaterThanOrEqual(1100);
  lease.assertCurrent();
  assertNoTarget();
  expect(
    sourceRequests.requests
      .slice(firstRequest)
      .filter((entry) => entry.operation === "status" && entry.requestId.startsWith("poll:")),
    JSON.stringify({ sourceRequests, peerObserved }),
  ).toEqual([]);
  expect(
    peerObserved.completed.filter((entry) => entry.operation === "issuerLease").length,
  ).toBeGreaterThan(leases);
  const actual = executionReceivingProducer(pair.source, taskId, "a1");
  expect(actual.row).toMatchObject({
    id: accepted.row.id,
    agentId: accepted.row.agentId,
    messageId: accepted.row.messageId,
    phase: "running",
  });
  expect(
    pair.source.host.store.execution.getExecutionFailureReceipt(
      actual.row.id,
      actual.row.messageId!,
      actual.graph.principal.principalKey,
    ),
  ).toBeNull();
}

function observeReceivingInterruption(
  pair: ReceivingPair,
  accepted: ReturnType<typeof executionReceivingProducer>,
) {
  const agent = pair.source.agents.getAgent(accepted.row.agentId);
  if (!agent?.session || agent.lifecycle !== "running")
    throw new Error("Actual accepted native SDK session is absent");
  const session = agent.session;
  const interrupts: Array<{
    agentId: string;
    sessionId: string;
    messageId?: string;
    turnId?: string;
    sameSession: boolean;
  }> = [];
  const events: Array<{
    type: string;
    provider: string;
    turnId?: string;
    duringInterrupt: boolean;
  }> = [];
  let interrupting = false;
  const off = session.subscribe((event) => {
    if (["turn_started", "turn_completed", "turn_failed", "turn_canceled"].includes(event.type))
      events.push({
        type: event.type,
        provider: event.provider,
        turnId: "turnId" in event ? event.turnId : undefined,
        duringInterrupt: interrupting,
      });
  });
  const interrupt = session.interrupt.bind(session);
  const observer = vi.spyOn(session, "interrupt").mockImplementation(async (...args) => {
    const actual = pair.source.agents.getAgent(accepted.row.agentId);
    interrupts.push({
      agentId: accepted.row.agentId,
      sessionId: session.id,
      messageId: actual?.restartRecovery?.clientMessageId,
      turnId: actual?.activeForegroundTurnId ?? undefined,
      sameSession: actual?.session === session,
    });
    interrupting = true;
    try {
      return await interrupt(...args);
    } finally {
      interrupting = false;
    }
  });
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    off();
    observer.mockRestore();
  };
  pair.ownObserverCleanup(dispose);
  return { sessionId: session.id, interrupts, events, dispose };
}

function receivingCancellationState(
  pair: ReceivingPair,
  taskId: string,
  accepted: ReturnType<typeof executionReceivingProducer>,
  sdk: ReturnType<typeof observeReceivingInterruption>,
  observed: ReturnType<typeof observeReceivingExecution>,
) {
  const actual = executionReceivingProducer(pair.source, taskId, "a1");
  const key = accepted.graph.principal.principalKey;
  return {
    taskId,
    taskState: pair.source.host.store.getTask(taskId, "owner")!.task.state,
    graphId: actual.graph.id,
    graphPhase: actual.graph.phase,
    batch: { parentId: actual.graph.parentId, requestId: actual.graph.requestId },
    row: {
      id: actual.row.id,
      agentId: actual.row.agentId,
      messageId: actual.row.messageId,
      phase: actual.row.phase,
      reason: actual.row.reason,
    },
    nativeSuccess: !!pair.source.host.store.execution.getExecutionWitness(
      accepted.row.id,
      accepted.row.messageId!,
      key,
    ),
    nativeFailure: !!pair.source.host.store.execution.getExecutionFailureReceipt(
      accepted.row.id,
      accepted.row.messageId!,
      key,
    ),
    rawSdk: {
      sessionId: sdk.sessionId,
      interrupts: sdk.interrupts.slice(0, 4),
      events: sdk.events.slice(0, 8),
    },
    managerCancels: observed.cancels
      .filter((entry) => entry.agentId === accepted.row.agentId)
      .slice(0, 4),
    managerTerminals: observed.events
      .filter(
        ({ agentId, event }) =>
          agentId === accepted.row.agentId &&
          ["turn_completed", "turn_failed", "turn_canceled"].includes(event.type),
      )
      .map(({ event }) => ({
        type: event.type,
        turnId: "turnId" in event ? event.turnId : undefined,
      }))
      .slice(0, 8),
    targetCalls: pair.target.calls.length,
    reviewers: pair.target.host.store.execution
      .list()
      .filter((record) => record.role === "reviewer").length,
    outcomes: pair.source.host.store.execution.listOutcomeAttempts(taskId, "owner").length,
    ordinary: {
      source: pair.source.ordinary.slice(0, 4),
      target: pair.target.ordinary.slice(0, 4),
    },
  };
}

function receivingOutcomeCall(call: { prompt: string }) {
  return call.prompt.startsWith("Check whether this reviewed result");
}

async function prepareReceivingProjectOutcome(
  pair: Awaited<ReturnType<typeof createReceivingPair>>,
  agentId: string,
  context: ReturnType<Awaited<ReturnType<typeof createReceivingPair>>["source"]["humanContext"]>,
) {
  const source = pair.source;
  const placement = {
    hostId: source.hostId,
    projectId: source.projectId,
    workspaceId: source.workspaceId,
  };
  const resolved = await source.control(
    {
      action: "resolve",
      scope: {
        kind: "project",
        projectId: source.projectId,
        workspaceId: source.workspaceId,
        agentId,
      },
    },
    context,
  );
  const managerId = resolved.manager.id;
  const configured = await source.control(
    {
      action: "setProjectContext",
      managerId,
      ...placement,
      expectedRevision: 0,
      description: "Outcome creator/current issuer control",
      sources: [
        {
          ...placement,
          kind: "local",
          id: "selected-years",
          title: "Approved year data",
          selectionRevision: 0,
          path: "selected.md",
          format: "md",
        },
      ],
    },
    context,
  );
  const selected = configured.projects
    ?.flatMap((project) => project.sources)
    .filter((selectedSource) => selectedSource.id === "selected-years");
  if (selected?.length !== 1) throw new Error("Actual project source selection is absent");
  const teams = await source.control(
    {
      action: "saveTeam",
      managerId,
      team: {
        id: "project-outcome-team",
        name: "Project report specialists",
        purpose: "Report",
        scope: { kind: "project", hostId: source.hostId, projectId: source.projectId },
        members: ["writer", "reviewer"].map((id) => ({
          id,
          role: id,
          purpose: "Stored report correctness",
          resource: receivingResource,
          placements: [],
        })),
      },
    },
    context,
  );
  const team = teams.teams.find((savedTeam) => savedTeam.id === "project-outcome-team");
  if (!team) throw new Error("Actual project team is absent");
  const proposed = await source.control(
    {
      action: "propose",
      managerId,
      request: "Save the project year report",
      proposal: {
        title: "Project year report",
        outcome: "Report contains both approved year values",
        projects: [{ ...placement, name: "Project report", hostName: source.hostId }],
        teamId: team.id,
        teamName: team.name,
        teamPurpose: team.purpose,
        sources: selected,
        sourceEvidence: [],
        manifestRevision: 0,
        steps: [
          {
            ...placement,
            id: "write",
            specialistId: "writer",
            title: "Save report",
            objective: `Save report.txt containing these approved values:\n${receivingReport}`,
            resource: receivingResource,
            dependencyIds: [],
            dependencyFailure: "block",
            expectedOutputs: ["report.txt"],
            completionCriteria: ["Both actual selected years"],
          },
        ],
        reviewer: {
          ...placement,
          specialistId: "reviewer",
          role: "Reviewer",
          resource: receivingResource,
          criteria: ["Saved values match selected source"],
        },
        limits: { maxConcurrentWorkers: 2, runningSeconds: null, reportedCostUsd: null },
        output: { ...placement, path: "report.txt" },
      },
    },
    context,
  );
  const task = proposed.tasks.find(
    (proposedTask) => proposedTask.request === "Save the project year report",
  );
  if (!task) throw new Error("Actual project task is absent");
  await source.control(
    {
      action: "approve",
      taskId: task.id,
      expectedRevision: task.revision,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    },
    context,
  );
  return source.host.store.getTask(task.id, "owner")!.task;
}

function receivingTaskState(
  pair: Awaited<ReturnType<typeof createReceivingPair>>,
  taskId: string,
  targetTaskId: string,
) {
  return {
    remote: pair.source.host.store.remote.list(taskId).map((record) => ({
      role: record.role,
      phase: record.phase,
      snapshot: record.snapshot?.steps,
    })),
    target: pair.target.host.store.getTask(targetTaskId, "owner")?.task.state,
    execution: pair.target.host.store.execution.list().map((record) => ({
      role: record.role,
      phase: record.phase,
      steps: record.steps,
    })),
    queue: pair.target.queue.store.list().map((batch) =>
      batch.tasks.map((queued) => ({
        phase: queued.phase,
        reason: queued.reason,
      })),
    ),
    nativeCalls: pair.target.calls.length,
  };
}

function receivingProducer(pair: Awaited<ReturnType<typeof createReceivingPair>>, taskId: string) {
  return pair.target.host.store.execution.list(taskId).find((record) => record.role === "producer");
}

async function completeReceivingTask(pair: Awaited<ReturnType<typeof createReceivingPair>>) {
  const task = await prepareReceivingTask(pair);
  const enrolled = await enrollReceivingTask(pair, task);
  pair.source.queue.start();
  pair.target.queue.start();
  pair.releaseWork();
  await vi.waitFor(
    () => {
      expect(
        pair.source.host.store.getTask(task.id, "owner")!.task.state,
        JSON.stringify(receivingTaskState(pair, task.id, enrolled.binding.targetTaskId)),
      ).toBe("complete");
    },
    { timeout: 15000, interval: 100 },
  );
  return { task: pair.source.host.store.getTask(task.id, "owner")!.task, enrolled };
}

function receivingGraphForContracts(
  pair: Awaited<ReturnType<typeof createReceivingPair>>,
  parentId: string,
  contracts: readonly { id: string }[],
) {
  const ids = new Set(contracts.map((contract) => contract.id));
  return pair.target.host.store.execution
    .list()
    .find(
      (candidate) =>
        candidate.parentId === parentId &&
        candidate.steps.some((step) => ids.has(step.queueTaskId)),
    );
}

function holdReceivingReviewerAfterProducer(pair: Awaited<ReturnType<typeof createReceivingPair>>) {
  const hooks = pair.target.queue.getManagerHooks();
  if (!hooks?.recordExecution)
    throw new Error("Actual native Manager queue witness hooks are absent");
  const record = hooks.recordExecution.bind(hooks);
  const authorize = hooks.authorize.bind(hooks);
  let producerCompleted = false;
  let reviewerHeld = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(hooks, "recordExecution").mockImplementation(async (witness) => {
    await record(witness);
    const graph = receivingGraphForContracts(pair, witness.parentId, [{ id: witness.queueTaskId }]);
    if (graph?.role === "producer") producerCompleted = true;
  });
  vi.spyOn(hooks, "authorize").mockImplementation(async (...args) => {
    const graph = receivingGraphForContracts(pair, args[0], args[1]);
    const enqueued = graph && pair.target.queue.store.get(graph.parentId, graph.requestId);
    const unstarted = enqueued?.tasks.some((task) => ["queued", "leased"].includes(task.phase));
    if (producerCompleted && graph?.role === "reviewer" && unstarted) {
      reviewerHeld = true;
      await gate;
    }
    return authorize(...args);
  });
  pair.ownObserverCleanup(() => {
    pair.target.queue.stop();
    release();
  });
  return {
    release,
    get held() {
      return reviewerHeld;
    },
  };
}

describe("Receiving approved execution extensions with deterministic SDK native boundary", () => {
  it.each(["failed-continue", "failed-block", "unresolved-terminal", "cancelled-turn"] as const)(
    "exec-native-failure: %s",
    async (failureCase) => {
      const pair = await createReceivingPair({
        failureCase,
        observeSdk: failureCase === "failed-continue",
        observeInitialization: failureCase === "failed-continue",
      });
      const { publicationObserved, targetPeerObserved } = observeReceivingContinuationPeer(
        pair,
        failureCase,
      );
      const sourceObserved = observeReceivingExecution(pair.source, pair);
      const targetObserved = observeReceivingExecution(pair.target, pair);
      const sourceExecutionObserved = observeReceivingSourceExecution(pair);
      const targetEvidenceObserved = observeReceivingTargetEvidence(pair);
      observeReceivingInitialization(pair);
      const reviewPreparationObserved =
        failureCase === "failed-continue" ? observeReceivingReviewOperation(pair) : undefined;
      const statusRequestsObserved = observeReceivingStatusRequests(
        pair,
        reviewPreparationObserved,
      );
      const observationAwaitObserved = observeReceivingObservationAwaits(pair, failureCase);
      const leaseLifetimeObserved = observeReceivingLeaseLifetime(pair, failureCase);
      const task = await prepareReceivingTask(pair, {
        failurePolicy: failureCase === "failed-block" ? "block" : "continue",
      });
      const enrolled = await enrollReceivingTask(pair, task);
      pair.source.closeMain();
      pair.target.closeMain();
      pair.source.queue.start();
      pair.target.queue.start();
      if (failureCase === "failed-continue") {
        if (!targetPeerObserved) throw new Error("Actual peer-layer observation is absent");
        await holdReceivingUnassociatedTarget(
          pair,
          task.id,
          enrolled.binding,
          sourceObserved,
          sourceExecutionObserved,
          targetPeerObserved,
        );
      }
      pair.releaseWork();
      const held = failureCase === "unresolved-terminal" || failureCase === "cancelled-turn";
      await vi.waitFor(
        () => {
          expect(
            executionReceivingProducer(pair.source, task.id, "a1").row.phase,
            JSON.stringify(sourceObserved),
          ).toBe(held ? "running" : "failed");
        },
        { timeout: 12000, interval: 50 },
      );
      const a1 = executionReceivingProducer(pair.source, task.id, "a1");
      const a1Call = pair.source.calls.find((call) =>
        call.prompt.startsWith("Collect A1 approved year prerequisites"),
      );
      expect(a1Call).toBeDefined();
      const committed = await pair.source.agents.readCommittedTimeline(a1.row.agentId);
      const user = committed.rows.find(
        (row) =>
          row.turnId === a1Call!.turnId &&
          row.item.type === "user_message" &&
          row.item.clientMessageId === a1.row.messageId,
      );
      expect(user).toBeDefined();
      expect(
        committed.rows.filter(
          (row) => row.turnId === a1Call!.turnId && row.item.type === "assistant_message",
        ),
      ).toEqual([]);
      const failure = pair.source.host.store.execution.getExecutionFailureReceipt(
        a1.row.id,
        a1.row.messageId!,
        a1.graph.principal.principalKey,
      );
      expect(
        pair.source.host.store.execution.getExecutionWitness(
          a1.row.id,
          a1.row.messageId!,
          a1.graph.principal.principalKey,
        ),
      ).toBeNull();
      if (held) {
        expect(failure).toBeNull();
        expect(
          pair.source.host.service.getProducerTerminal(
            task.id,
            "a1",
            pair.source.nativeAuthority(),
          ),
        ).toBeUndefined();
        expect(pair.source.agents.getAgent(a1.row.agentId)?.activeForegroundTurnId).toBe(
          a1Call!.turnId,
        );
        expect(
          pair.target.calls.filter((call) => call.prompt.startsWith("Save report.txt")),
        ).toEqual([]);
        const sdk = observeReceivingInterruption(pair, a1);
        try {
          expect(sdk.sessionId).toBe(a1Call!.sessionId);
          await cancelExecutionReceivingTask(pair, task.id);
          const actual = receivingCancellationState(pair, task.id, a1, sdk, sourceObserved);
          const diagnostic = JSON.stringify(actual);
          expect(actual.rawSdk.interrupts, diagnostic).toEqual([
            {
              agentId: a1.row.agentId,
              sessionId: a1Call!.sessionId,
              messageId: a1.row.messageId,
              turnId: a1Call!.turnId,
              sameSession: true,
            },
          ]);
          expect(actual.rawSdk.events, diagnostic).toEqual([
            {
              type: "turn_canceled",
              provider: "claude",
              turnId: a1Call!.turnId,
              duringInterrupt: true,
            },
          ]);
          expect(actual.managerCancels, diagnostic).toEqual([
            {
              agentId: a1.row.agentId,
              messageId: a1.row.messageId,
              turnId: a1Call!.turnId,
              status: "settled",
            },
          ]);
          expect(actual.managerTerminals, diagnostic).toEqual([
            { type: "turn_canceled", turnId: a1Call!.turnId },
          ]);
          expect(actual.taskState, diagnostic).toBe("cancelled");
          expect(actual.graphPhase, diagnostic).toBe("cancelled");
          expect(actual.nativeSuccess, diagnostic).toBe(false);
          expect(actual.nativeFailure, diagnostic).toBe(false);
          pair.releaseFailureTurn();
          await vi.waitFor(
            () => {
              const after = receivingCancellationState(pair, task.id, a1, sdk, sourceObserved);
              const observed = JSON.stringify(after);
              expect(after.graphId, observed).toBe(a1.graph.id);
              expect(after.batch, observed).toEqual({
                parentId: a1.graph.parentId,
                requestId: a1.graph.requestId,
              });
              expect(after.row, observed).toMatchObject({
                id: a1.row.id,
                agentId: a1.row.agentId,
                messageId: a1.row.messageId,
              });
              expect(after.nativeSuccess, observed).toBe(false);
              expect(after.nativeFailure, observed).toBe(false);
              expect(after.targetCalls, observed).toBe(0);
              expect(after.reviewers, observed).toBe(0);
              expect(after.outcomes, observed).toBe(0);
              expect(after.ordinary, observed).toEqual({ source: [], target: [] });
              // Native cancellation of an admitted running turn uses the existing unsuccessful finish mapping.
              expect(after.row.phase, observed).toBe("failed");
              expect(after.row.reason, observed).toBe("dispatch_failed");
            },
            { timeout: 5000 },
          );
          const finalTimeline = await pair.source.agents.readCommittedTimeline(a1.row.agentId);
          expect(finalTimeline.rows.find((row) => row.seq === user!.seq)).toEqual(user);
          expect(
            finalTimeline.rows.filter(
              (row) => row.turnId === a1Call!.turnId && row.item.type === "assistant_message",
            ),
          ).toEqual([]);
          expect(sdk.events).toEqual(actual.rawSdk.events);
          expect(
            pair.source.host.service.getProducerTerminal(
              task.id,
              "a1",
              pair.source.nativeAuthority(),
            ),
          ).toBeUndefined();
        } finally {
          sdk.dispose();
        }
      } else {
        expect(failure?.turnId).toBe(a1Call!.turnId);
        expect(failure?.terminal).toEqual({
          turnId: a1Call!.turnId,
          status: "failed",
          category: "native_turn_failed",
        });
        expect(failure?.user.epoch).toBe(committed.epoch);
        expect(failure?.user.sequence).toBe(user!.seq);
        expect(failure?.user.textDigest).toBe(
          receivingByteDigest(user!.item.type === "user_message" ? user!.item.text : ""),
        );
        expect(
          pair.source.host.service.getProducerTerminal(task.id, "a1", pair.source.nativeAuthority())
            ?.terminal,
        ).toEqual({ kind: "failed", receipt: failure });
      }
      if (failureCase !== "failed-continue") {
        if (!held) {
          await vi.waitFor(
            () =>
              expect(["failed", "needs_input"]).toContain(
                pair.source.host.store.getTask(task.id, "owner")!.task.state,
              ),
            { timeout: 5000 },
          );
          await cancelExecutionReceivingTask(pair, task.id);
        }
        expect(
          pair.target.calls.filter((call) => call.prompt.startsWith("Save report.txt")),
        ).toEqual([]);
        expect(
          pair.target.calls.filter((call) => call.prompt.includes("REFERENCE DATA:\n")),
        ).toEqual([]);
        expect(pair.source.host.store.execution.listOutcomeAttempts(task.id, "owner")).toEqual([]);
        await expect(readReceivingOutput(pair)).rejects.toMatchObject({ code: "ENOENT" });
        return;
      }
      await vi.waitFor(
        () =>
          expect(
            pair.source.host.store.getTask(task.id, "owner")!.task.state,
            JSON.stringify({
              ...receivingTaskState(pair, task.id, enrolled.binding.targetTaskId),
              sourceObserved,
              targetObserved,
              sourceExecutionObserved,
              targetEvidenceObserved,
              targetPeerObserved,
              rawSdkObserved: pair.sdkObserved,
              modernReviewPublication: publicationObserved,
              initializationObserved: pair.boundaries?.trace,
              reviewPreparationObserved,
              statusRequestsObserved,
              observationAwaitObserved,
              leaseLifetimeObserved,
            }),
          ).toBe("complete"),
        { timeout: 40_000, interval: 100 },
      );
      const completed = pair.source.host.store.getTask(task.id, "owner")!.task;
      expect(await readReceivingOutput(pair)).toBe(receivingReport);
      const b1 = executionReceivingProducer(pair.target, enrolled.binding.targetTaskId, "b1");
      const context = pair.target.host.store.execution.getDispatchContext(
        b1.graph.id,
        b1.row.id,
        b1.graph.principal.principalKey,
      );
      expect(context).toBeTruthy();
      expect(context!.digest).toBe(receivingByteDigest(context!.text));
      expect(JSON.parse(context!.text)).toEqual([
        { stepId: "a1", title: task.proposal.steps[0]!.title, status: "failed" },
      ]);
      expect(context!.text).not.toContain(failure!.conversation.nativeId);
      expect(context!.text).not.toContain("Receiving certified native failure");
      const b1Witness = pair.target.host.store.execution.getExecutionWitness(
        b1.row.id,
        b1.row.messageId!,
        b1.graph.principal.principalKey,
      )!;
      const b1Timeline = await pair.target.agents.readCommittedTimeline(b1.row.agentId);
      const b1User = b1Timeline.rows.find((row) => row.seq === b1Witness.user.sequence)!;
      expect(b1User.item.type).toBe("user_message");
      if (b1User.item.type !== "user_message") throw new Error("Actual B1 user dispatch is absent");
      expect(b1User.item.text).toBe(
        managerExecutionDispatchPrompt(
          pair.target.calls
            .find((call) => call.turnId === b1Witness.turnId)!
            .prompt.split("\n\nApproved dependency observations:\n")[0]!,
          context!.text,
        ),
      );
      expect(receivingByteDigest(b1User.item.text)).toBe(b1Witness.promptDigest);
      const reviewer = pair.target.host.store.execution
        .list(enrolled.binding.targetTaskId)
        .find((record) => record.role === "reviewer")!;
      expect(
        reviewer.executionReviewDispatch!.producerTerminals.map((entry) => [
          entry.stepId,
          entry.terminal.kind,
        ]),
      ).toEqual([
        ["a1", "failed"],
        ["b1", "completed"],
      ]);
      expect(reviewer.executionReviewDispatch!.sourceTask.id).toBe(task.id);
      const reviewedRow = pair.target.queue.store.get(reviewer.parentId, reviewer.requestId)!
        .tasks[0]!;
      const reviewWitness = pair.target.host.store.execution.getExecutionWitness(
        reviewedRow.id,
        reviewedRow.messageId!,
        reviewer.principal.principalKey,
      )!;
      expect(reviewWitness.conversation.nativeId).not.toBe(failure!.conversation.nativeId);
      expect(reviewWitness.conversation.nativeId).not.toBe(b1Witness.conversation.nativeId);
      expect(completed.review?.status).toBe("passed");
      expect(pair.source.host.store.execution.listOutcomeAttempts(task.id, "owner")[0]?.state).toBe(
        "completed",
      );
      expect(pair.source.ordinary).toEqual([]);
      expect(pair.target.ordinary).toEqual([]);
    },
    75_000,
  );

  it("exec-native-repair: original approval, target history and fresh content", async () => {
    const pair = await createReceivingPair({ repair: true, observeInitialization: true });
    const sourceExecutionObserved = observeReceivingSourceExecution(pair);
    const targetEvidenceObserved = observeReceivingTargetEvidence(pair);
    observeReceivingInitialization(pair);
    const reviewPreparationObserved = observeReceivingReviewOperation(pair);
    const statusRequestsObserved = observeReceivingStatusRequests(pair, reviewPreparationObserved);
    const leaseLifetimeObserved = observeReceivingLeaseLifetime(pair);
    const plans = observeReceivingPlans(pair);
    const task = await prepareReceivingTask(pair);
    const enrolled = await enrollReceivingTask(pair, task);
    pair.source.queue.start();
    pair.target.queue.start();
    pair.releaseWork();
    await vi.waitFor(
      () =>
        expect(
          pair.source.host.store.getTask(task.id, "owner")!.task.review?.status,
          JSON.stringify({
            ...receivingTaskState(pair, task.id, enrolled.binding.targetTaskId),
            sourceExecutionObserved,
            targetEvidenceObserved,
            initializationObserved: pair.boundaries?.trace,
            reviewPreparationObserved,
            statusRequestsObserved,
            leaseLifetimeObserved,
          }),
        ).toBe("needs_rework"),
      { timeout: 40_000, interval: 100 },
    );
    const before = structuredClone(pair.source.host.store.getTask(task.id, "owner")!.task);
    const originalTarget = pair.target.host.store.getTask(enrolled.binding.targetTaskId, "owner")!;
    const first = executionReceivingProducer(pair.target, originalTarget.task.id, "write");
    const firstWitness = pair.target.host.store.execution.getExecutionWitness(
      first.row.id,
      first.row.messageId!,
      first.graph.principal.principalKey,
    )!;
    const firstTimeline = await pair.target.agents.readCommittedTimeline(first.row.agentId);
    const firstBytes = await readReceivingOutput(pair);
    expect(firstBytes).toBe("Year 2024: 210\n");
    const zero = pair.source.host.service.getEffectiveExecution(
      task.id,
      pair.source.nativeAuthority(),
    );
    zero.assertCurrent();
    const main = pair.source.host.store.requireManager(task.managerId, "owner").identity;
    const messageId = randomUUID();
    const admission = await pair.source.host.control.prepareTurn?.(
      main.agentId,
      messageId,
      true,
      pair.source.main,
    );
    if (!admission) throw new Error("Actual native Coordinator admission is unavailable");
    let toolResult: unknown;
    let acceptedRepairTurn: string | undefined;
    const repairObserved: {
      callbackErrors: string[];
      tool?: { ok?: boolean; code?: string };
      metadata?: ReturnType<typeof observeReceivingRepairMetadata>;
    } = {
      callbackErrors: [],
    };
    pair.onRepairTurn(async () => {
      const metadata = observeReceivingRepairMetadata(pair, task.id);
      repairObserved.metadata = metadata;
      try {
        const actual = await executeReceivingRepair(pair, task.id, main.agentId, messageId);
        acceptedRepairTurn = actual.turnId;
        toolResult = actual.result;
        if (actual.result && typeof actual.result === "object")
          repairObserved.tool = {
            ok:
              "ok" in actual.result && typeof actual.result.ok === "boolean"
                ? actual.result.ok
                : undefined,
            code:
              "code" in actual.result && typeof actual.result.code === "string"
                ? actual.result.code
                : undefined,
          };
      } catch (error) {
        repairObserved.callbackErrors.push(
          error instanceof Error ? (error.stack ?? error.message) : String(error),
        );
        throw error;
      } finally {
        metadata.dispose();
      }
    });
    let nativeCompleted = false;
    for await (const event of pair.source.agents.streamAgent(main.agentId, receivingRepairPrompt, {
      clientMessageId: messageId,
      taskMode: "manager",
      restartPrincipalId: pair.source.main.principalId,
      assertCanRun: admission.assertCurrent,
      assertAdmissionCurrent: async () => admission.assertCurrent(),
    })) {
      if (event.type === "turn_completed") {
        expect(event.turnId).toBe(acceptedRepairTurn);
        nativeCompleted = true;
        continue;
      }
      if (event.type === "turn_failed" || event.type === "turn_canceled")
        throw new Error(
          `Actual repair turn failed: ${JSON.stringify({ type: event.type, turnId: event.turnId, error: event.type === "turn_failed" ? event.error : undefined, repairObserved, sourceExecutionObserved, targetEvidenceObserved, initializationObserved: pair.boundaries?.trace })}`,
        );
    }
    expect(nativeCompleted).toBe(true);
    expect(toolResult).toBeDefined();
    pair.source.main.assertCurrent();
    const currentActor = pair.source.nativeAuthority();
    currentActor.assertCurrent();
    const repairTimeline = await pair.source.agents.readCommittedTimeline(main.agentId);
    currentActor.assertCurrent();
    expect(
      repairTimeline.rows.some(
        (row) =>
          row.turnId === acceptedRepairTurn &&
          row.item.type === "user_message" &&
          row.item.clientMessageId === messageId &&
          row.item.text === receivingRepairPrompt,
      ),
    ).toBe(true);
    expect(
      repairTimeline.rows.some(
        (row) => row.turnId === acceptedRepairTurn && row.item.type === "assistant_message",
      ),
    ).toBe(true);
    expect(pair.source.agents.isManagerCoordinator(main.agentId)).toBe(true);
    const one = pair.source.host.service.getEffectiveExecution(task.id, currentActor);
    one.assertCurrent();
    expect(one.execution.generation).toBe(1);
    expect(one.approvedEnvelope).toEqual(before.proposal);
    expect(one.task.approved).toEqual(before.approved);
    expect(() => zero.assertCurrent()).toThrow();
    const link = pair.source.assembly.peer.links.get(enrolled.binding.grantId)!;
    const nativeCalls = pair.target.calls.length;
    await expect(
      pair.source.assembly.source.connections.request(link, randomUUID(), {
        operation: "status",
        execution: zero.execution,
      }),
    ).rejects.toThrow();
    expect(pair.target.calls).toHaveLength(nativeCalls);
    pair.source.closeMain();
    pair.target.closeMain();
    pair.releaseRepairWrite();
    await vi.waitFor(
      () =>
        expect(
          pair.source.host.store.getTask(task.id, "owner")!.task.state,
          JSON.stringify({
            ...receivingTaskState(pair, task.id, enrolled.binding.targetTaskId),
            sourceExecutionObserved,
            targetEvidenceObserved,
          }),
        ).toBe("complete"),
      { timeout: 40_000, interval: 100 },
    );
    const completed = pair.source.host.store.getTask(task.id, "owner")!.task;
    const second = executionReceivingProducer(pair.target, originalTarget.task.id, "write", 1);
    // Source applies the repaired plan once per record it keeps on the target: the plan-only
    // projection, then the producer and the reviewer before each is dispatched. Applying a
    // generation the target already has changes nothing there.
    const applied = plans.filter((packet) => packet.execution.generation === 1);
    expect(applied).toHaveLength(
      pair.source.host.store.remote
        .list(task.id)
        .filter((record) => record.execution?.generation === 1).length,
    );
    expect(applied).toHaveLength(3);
    for (const packet of applied) {
      expect(packet.execution).toEqual(applied[0]!.execution);
      expect(packet.plan).toEqual(applied[0]!.plan);
      expect(packet.dependencies).toEqual([]);
      expect(packet.stepIds).toEqual(["write"]);
      expect(packet.sourceTask.proposal).toEqual(before.proposal);
      expect(packet.association.coreTaskId).toBe(originalTarget.task.id);
    }
    expect(second.graph.parentId).toBe(first.graph.parentId);
    expect(second.row.id).not.toBe(first.row.id);
    expect(pair.target.host.store.getTask(enrolled.binding.targetTaskId, "owner")!.task.id).toBe(
      originalTarget.task.id,
    );
    expect(
      pair.target.host.store.getTask(enrolled.binding.targetTaskId, "owner")!.delegation?.binding,
    ).toEqual(originalTarget.delegation!.binding);
    const retained = await pair.target.agents.readCommittedTimeline(first.row.agentId);
    expect(retained.epoch).toBe(firstTimeline.epoch);
    for (const row of firstTimeline.rows)
      expect(retained.rows.find((current) => current.seq === row.seq)).toEqual(row);
    expect(pair.target.agents.getAgent(first.row.agentId)?.persistence?.sessionId).toBe(
      firstWitness.conversation.nativeId,
    );
    expect(await readReceivingOutput(pair)).toBe(receivingReport);
    expect(receivingByteDigest(await readReceivingOutput(pair))).not.toBe(
      receivingByteDigest(firstBytes),
    );
    expect(completed.proposal).toEqual(before.proposal);
    expect(completed.approved).toEqual(before.approved);
    expect(completed.executionGeneration).toBe(1);
    expect(completed.review?.status).toBe("passed");
    expect(completed.review?.attemptId).not.toBe(before.review!.attemptId);
    expect(completed.resultRevision).toBeGreaterThan(before.resultRevision);
    const reviewer = pair.target.host.store.execution
      .list(enrolled.binding.targetTaskId)
      .find((record) => record.role === "reviewer" && record.executionGeneration === 1)!;
    expect(reviewer.executionReviewDispatch!.inspection.inspectionDigest).not.toBe(
      pair.target.host.store.execution
        .list(enrolled.binding.targetTaskId)
        .find((record) => record.role === "reviewer" && (record.executionGeneration ?? 0) === 0)!
        .inspectionDigest,
    );
    expect(reviewer.executionReviewDispatch!.execution).toEqual(one.execution);
    expect(reviewer.executionReviewDispatch!.sourceTask.id).toBe(task.id);
    expect(pair.source.calls.filter(receivingOutcomeCall)).toHaveLength(1);
    expect(pair.source.host.store.execution.listOutcomeAttempts(task.id, "owner")[0]?.state).toBe(
      "completed",
    );
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 100_000);
});

describe("Receiving Manager peer composition with deterministic SDK provider boundary", () => {
  it.each(["unchanged", "mutated"] as const)(
    "revalidates actual remote output after a long native outcome with %s bytes",
    async (content) => {
      const pair = await createReceivingPair({ holdOutcome: true });
      const nativeFailures: string[] = [];
      const remoteReviewCurrent = pair.source.assembly.peers.assertRemoteReviewCurrent.bind(
        pair.source.assembly.peers,
      );
      vi.spyOn(pair.source.assembly.peers, "assertRemoteReviewCurrent").mockImplementation(
        (...args) => {
          try {
            return remoteReviewCurrent(...args);
          } catch (error) {
            nativeFailures.push(
              error instanceof Error ? (error.stack ?? String(error)) : String(error),
            );
            throw error;
          }
        },
      );
      const producerReceipt = pair.source.host.service.getCompletedProducerReceipt.bind(
        pair.source.host.service,
      );
      vi.spyOn(pair.source.host.service, "getCompletedProducerReceipt").mockImplementation(
        (...args) => {
          try {
            return producerReceipt(...args);
          } catch (error) {
            nativeFailures.push(
              error instanceof Error ? (error.stack ?? String(error)) : String(error),
            );
            throw error;
          }
        },
      );
      const task = await prepareReceivingTask(pair);
      const enrolled = await enrollReceivingTask(pair, task);
      const mainId = pair.source.host.store.requireManager(task.managerId, "owner").identity
        .agentId;
      pair.source.closeMain();
      pair.target.closeMain();
      pair.source.queue.start();
      pair.target.queue.start();
      pair.releaseWork();
      await vi.waitFor(
        () => {
          const actual = pair.source.agents.getAgent(mainId)!;
          expect(actual.activeForegroundTurnId).toBeTruthy();
          expect(actual.restartRecovery?.principalId).toBe(pair.source.main.principalId);
          expect(pair.source.calls.some(receivingOutcomeCall)).toBe(true);
        },
        { timeout: 12000, interval: 50 },
      );
      const accepted = pair.source.agents.getAgent(mainId)!;
      const messageId = accepted.restartRecovery!.clientMessageId!;
      const canonical = await pair.source.agents.readCommittedTimeline(mainId);
      expect(
        canonical.rows.some(
          (row) =>
            row.turnId === accepted.activeForegroundTurnId &&
            row.item.type === "user_message" &&
            row.item.clientMessageId === messageId,
        ),
      ).toBe(true);
      expect(pair.source.host.store.execution.getOutcomeWitness(messageId, "owner")?.state).toBe(
        "dispatching",
      );
      expect(pair.source.host.store.getTask(task.id, "owner")!.task.state).toBe("in_review");
      await delay(6500);
      if (content === "mutated")
        writeFileSync(
          path.join(pair.target.projectRoot, "report.txt"),
          "Changed during actual Manager outcome\n",
        );
      pair.releaseOutcome();
      if (content === "unchanged") {
        await vi.waitFor(
          () =>
            expect(
              pair.source.host.store.getTask(task.id, "owner")!.task.state,
              JSON.stringify({
                nativeFailures,
                failure: pair.source.host.store.getTask(task.id, "owner")!.task.failure,
                outcome: pair.source.host.store.execution.getOutcomeWitness(messageId, "owner")
                  ?.state,
                ...receivingTaskState(pair, task.id, enrolled.binding.targetTaskId),
              }),
            ).toBe("complete"),
          { timeout: 12000, interval: 100 },
        );
        expect(await readReceivingOutput(pair)).toBe(receivingReport);
        expect(pair.source.host.store.execution.getOutcomeWitness(messageId, "owner")?.state).toBe(
          "completed",
        );
      } else {
        await vi.waitFor(
          () =>
            expect(
              pair.source.host.store.execution.getOutcomeWitness(messageId, "owner")?.state,
            ).toBe("completed"),
          { timeout: 6000, interval: 50 },
        );
        await vi.waitFor(
          () =>
            expect(pair.source.host.store.getTask(task.id, "owner")!.task.state).toBe(
              "needs_input",
            ),
          { timeout: 6000, interval: 50 },
        );
        expect(pair.source.host.store.getTask(task.id, "owner")!.task.failure).toBeDefined();
        expect(pair.source.host.store.getTask(task.id, "owner")!.task.state).not.toBe("complete");
        expect(await readReceivingOutput(pair)).toBe("Changed during actual Manager outcome\n");
      }
      expect(pair.source.calls.filter(receivingOutcomeCall)).toHaveLength(1);
      expect(pair.source.ordinary).toEqual([]);
      expect(pair.target.ordinary).toEqual([]);
    },
    35000,
  );
  it.each(["creator", "approver"] as const)(
    "preserves only the exact current approved outcome when revoking its %s",
    async (revoked) => {
      const pair = await createReceivingPair({ holdOutcome: true });
      const source = pair.source;
      const creatorId = source.main.principalId!;
      const approverId = "source-approver-B";
      source.principals.set(approverId, {
        permissions: ["workspace.read", "workspace.write", "workspace.manage", "daemon.manage"],
      });
      const parent = await source.createProjectManager();
      expect(parent.owner).toEqual({ kind: "device", principalId: creatorId });
      const nativeFailures: string[] = [];
      const handle = source.host.service.handle.bind(source.host.service);
      vi.spyOn(source.host.service, "handle").mockImplementation(async (...args) => {
        try {
          return await handle(...args);
        } catch (error) {
          nativeFailures.push(
            error instanceof Error ? (error.stack ?? String(error)) : String(error),
          );
          throw error;
        }
      });
      const task = await prepareReceivingProjectOutcome(
        pair,
        parent.id,
        source.humanContext(approverId),
      ).catch((error) => {
        throw new Error(`${String(error)}\n${nativeFailures.join("\n")}`, { cause: error });
      });
      source.closeMain();
      pair.target.closeMain();
      source.queue.start();
      pair.releaseWork();
      await vi.waitFor(
        () => {
          const actual = source.agents.getAgent(parent.id)!;
          expect(actual.activeForegroundTurnId).toBeTruthy();
          expect(actual.restartRecovery?.principalId).toBe(approverId);
          expect(actual.restartRecovery?.clientMessageId).toBeTruthy();
          expect(source.calls.some(receivingOutcomeCall)).toBe(true);
        },
        { timeout: 12000, interval: 50 },
      );
      const accepted = source.agents.getAgent(parent.id)!;
      expect(accepted.owner).toEqual({ kind: "device", principalId: creatorId });
      const messageId = accepted.restartRecovery!.clientMessageId!;
      const canonical = await source.agents.readCommittedTimeline(parent.id);
      expect(
        canonical.rows.some(
          (row) =>
            row.turnId === accepted.activeForegroundTurnId &&
            row.item.type === "user_message" &&
            row.item.clientMessageId === messageId,
        ),
      ).toBe(true);
      expect(source.host.store.execution.getOutcomeWitness(messageId, "owner")?.state).toBe(
        "dispatching",
      );
      expect(source.host.service.shouldPreserveRunOnCreatorRevocation(parent.id, creatorId)).toBe(
        false,
      );
      expect(source.shouldPreserveOutcomeOnCreatorRevocation(parent.id, creatorId)).toBe(true);
      const principalId = revoked === "creator" ? creatorId : approverId;
      source.principals.delete(principalId);
      source.assembly.revokePrincipal(principalId);
      const actual = source.agents.getAgent(parent.id)!;
      const preserve = (agentId: string, revokedPrincipalId: string) =>
        source.shouldPreserveOutcomeOnCreatorRevocation(agentId, revokedPrincipalId) ||
        source.host.service.shouldPreserveRunOnCreatorRevocation(agentId, revokedPrincipalId);
      const shouldCancel = cancelOnPrincipalRevocation(actual, principalId, preserve);
      expect(shouldCancel).toBe(revoked === "approver");
      if (shouldCancel) await source.agents.cancelAgentRun(parent.id);
      pair.releaseOutcome();
      if (revoked === "creator") {
        await vi.waitFor(
          () => expect(source.host.store.getTask(task.id, "owner")!.task.state).toBe("complete"),
          { timeout: 12000, interval: 100 },
        );
        expect(source.host.store.execution.getOutcomeWitness(messageId, "owner")?.state).toBe(
          "completed",
        );
        expect(await readFile(path.join(source.projectRoot, "report.txt"), "utf8")).toBe(
          receivingReport,
        );
      } else {
        await vi.waitFor(
          () =>
            expect(source.host.store.execution.getOutcomeWitness(messageId, "owner")?.state).toBe(
              "uncertain",
            ),
          { timeout: 4000, interval: 50 },
        );
        expect(source.host.store.getTask(task.id, "owner")!.task.state).not.toBe("complete");
      }
      expect(source.shouldPreserveOutcomeOnCreatorRevocation(parent.id, creatorId)).toBe(false);
      expect(source.ordinary).toEqual([]);
      expect(pair.target.calls).toEqual([]);
      expect(pair.target.ordinary).toEqual([]);
    },
    30000,
  );
  it("enrolls actual immutable host approval through native human challenge/proof and retains exact issuer references", async () => {
    const pair = await createReceivingPair();
    const task = await prepareReceivingTask(pair);
    expect(task.state).toBe("needs_input");
    const enrolled = await enrollReceivingTask(pair, task);
    const grant = pair.target.assembly.peer.grants.get(enrolled.binding.grantId)!;
    expect(grant.enrollment.task.id).toBe(task.id);
    expect(grant.binding.envelopeDigest).toBe(managerPeerEnvelopeDigest(enrolled.proof.enrollment));
    expect(grant.receipt.sourceIssuer.principalId).toBe("source-human");
    expect(grant.receipt.targetPrincipal.principalId).toBe("target-human");
    expect(await pair.target.manage({ action: "enroll", proof: enrolled.proof })).toMatchObject({
      kind: "denied",
    });
    expect(pair.source.calls).toEqual([]);
    expect(pair.target.calls).toEqual([]);
    pair.source.closeMain();
    pair.target.closeMain();
    const read = await pair.source.assembly.source.connections.request(
      pair.source.assembly.peer.links.get(enrolled.binding.grantId)!,
      "headless-discovery",
      { operation: "discover" },
    );
    expect(read.result.state).toBe("completed");
    read.assertCurrent();
    expect(read.result.evidence?.kind).toBe("discovery");
    const associated = pair.target.host.store.getTask(enrolled.binding.targetTaskId, "owner");
    // Link arrival may already stage the approved work; every native target remains actually associated.
    if (associated) {
      expect(associated.delegation?.binding).toEqual(enrolled.binding);
      expect(associated.delegation?.enrollment.task.id).toBe(task.id);
    }
    expect(pair.target.calls).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
    pair.source.principals.delete("source-human");
    await expect(
      pair.source.assembly.source.connections.request(
        pair.source.assembly.peer.links.get(enrolled.binding.grantId)!,
        "revoked-source-issuer",
        { operation: "issuerLease" },
      ),
    ).rejects.toMatchObject({ code: "MANAGER_ACCESS_DENIED" });
    expect(pair.source.calls).toEqual([]);
    expect(pair.target.calls).toEqual([]);
  }, 20000);
  it("uses actual queue/native timeline/output bytes and separate global review after Main-like admission closes", async () => {
    const pair = await createReceivingPair();
    const nativeFailures: Array<{ operation: string; error: string }> = [];
    const resolve = pair.target.host.service.resolve.bind(pair.target.host.service);
    vi.spyOn(pair.target.host.service, "resolve").mockImplementation(async (...args) => {
      try {
        return await resolve(...args);
      } catch (error) {
        nativeFailures.push({ operation: "resolve", error: String(error) });
        throw error;
      }
    });
    const associate = pair.target.host.service.associateDelegatedTask.bind(
      pair.target.host.service,
    );
    vi.spyOn(pair.target.host.service, "associateDelegatedTask").mockImplementation(
      async (...args) => {
        try {
          return await associate(...args);
        } catch (error) {
          nativeFailures.push({ operation: "associate", error: String(error) });
          throw error;
        }
      },
    );
    const accept = pair.target.host.service.acceptDelegatedSubgraph.bind(pair.target.host.service);
    vi.spyOn(pair.target.host.service, "acceptDelegatedSubgraph").mockImplementation(
      async (...args) => {
        try {
          return await accept(...args);
        } catch (error) {
          nativeFailures.push({
            operation: "acceptSubgraph",
            error: error instanceof Error ? (error.stack ?? String(error)) : String(error),
          });
          throw error;
        }
      },
    );
    const enqueue = pair.target.queue.enqueue.bind(pair.target.queue);
    vi.spyOn(pair.target.queue, "enqueue").mockImplementation(async (...args) => {
      try {
        return await enqueue(...args);
      } catch (error) {
        nativeFailures.push({
          operation: "queue.enqueue",
          error: error instanceof Error ? (error.stack ?? String(error)) : String(error),
        });
        throw error;
      }
    });
    const nativeResults: Array<{ operation: unknown; state: string }> = [];
    const execute = pair.target.assembly.peer.service.execute.bind(
      pair.target.assembly.peer.service,
    );
    vi.spyOn(pair.target.assembly.peer.service, "execute").mockImplementation(async (...args) => {
      try {
        const result = await execute(...args);
        nativeResults.push({ operation: result.operation, state: result.state });
        return result;
      } catch (error) {
        const payload = args[1];
        const operation =
          payload && typeof payload === "object" && "operation" in payload
            ? String(payload.operation)
            : "unknown";
        nativeFailures.push({
          operation: `peer.execute:${operation}`,
          error: error instanceof Error ? (error.stack ?? String(error)) : String(error),
        });
        throw error;
      }
    });
    const task = await prepareReceivingTask(pair);
    const enrolled = await enrollReceivingTask(pair, task);
    pair.source.closeMain();
    pair.target.closeMain();
    pair.source.queue.start();
    pair.target.queue.start();
    pair.releaseWork();
    // saveLink wakes the actual controller. No parallel manual dispatch is needed.
    await vi.waitFor(
      () => {
        const current = pair.source.host.store.getTask(task.id, "owner")!.task;
        expect(
          current.state,
          JSON.stringify({
            state: current.state,
            nativeFailures,
            nativeResults,
            failure: current.failure,
            review: current.review,
            ...receivingTaskState(pair, task.id, enrolled.binding.targetTaskId),
          }),
        ).toBe("complete");
      },
      { timeout: 12000, interval: 100 },
    );
    const completed = pair.source.host.store.getTask(task.id, "owner")!.task;
    expect(await readReceivingOutput(pair)).toBe(receivingReport);
    expect(completed.review?.status).toBe("passed");
    expect(completed.review?.reviewer?.hostId).toBe(pair.target.hostId);
    const nativeTarget = await pair.target.assembly.peer.grants.get(enrolled.binding.grantId);
    expect(nativeTarget?.binding.sourceTaskId).toBe(completed.id);
    const review = pair.target.host.store.execution
      .list()
      .find((record) => record.role === "reviewer")!;
    expect(review.reviewDispatch?.sourceTask.id).toBe(completed.id);
    expect(review.reviewDispatch?.producerStepIds).toEqual(["write"]);
    const queuedReview = pair.target.queue.store
      .get(review.parentId, review.requestId)!
      .tasks.find((queued) => queued.id === review.steps[0]!.queueTaskId)!;
    const reviewerWitness = pair.target.host.store.execution.getExecutionWitness(
      queuedReview.id,
      queuedReview.messageId!,
      review.principal.principalKey,
    )!;
    expect(reviewerWitness.terminal).toEqual({
      turnId: reviewerWitness.turnId,
      status: "completed",
    });
    for (const producer of review.reviewDispatch!.producerWitnesses) {
      expect(producer.conversation.provider).toBe("claude");
      expect(producer.conversation.nativeId).not.toBe(reviewerWitness.conversation.nativeId);
      const committed = await pair.target.agents.readCommittedTimeline(producer.agentId);
      expect(committed.epoch).toBe(producer.user.epoch);
      expect(committed.rows.find((row) => row.seq === producer.user.sequence)?.turnId).toBe(
        producer.turnId,
      );
    }
    const outcome = pair.source.host.store.execution.listOutcomeAttempts(completed.id, "owner");
    expect(outcome).toHaveLength(1);
    expect(outcome[0]!.state).toBe("completed");
    expect(outcome[0]!.witness?.hostId).toBe(pair.source.hostId);
    expect(outcome[0]!.witness?.conversation.nativeId).not.toBe(
      reviewerWitness.conversation.nativeId,
    );
    expect(
      pair.source.calls.some(
        (call) => call.coordinator && call.prompt.startsWith("Check whether this reviewed result"),
      ),
    ).toBe(true);
    expect(
      pair.target.calls.some(
        (call) =>
          !call.coordinator &&
          call.prompt.includes("REFERENCE DATA:") &&
          call.prompt.includes("320"),
      ),
    ).toBe(true);
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 20000);

  it("routes actual A1 to B1 to A2 partial outputs and attributes different same-workspace producers", async () => {
    const pair = await createReceivingPair({ holdFinalStep: true });
    const task = await prepareReceivingTask(pair, { dependencyGraph: true });
    const enrolled = await enrollReceivingTask(pair, task);
    pair.source.closeMain();
    pair.target.closeMain();
    pair.source.queue.start();
    pair.target.queue.start();
    pair.releaseWork();
    await vi.waitFor(
      () => {
        expect(
          pair.workEvents,
          JSON.stringify(receivingTaskState(pair, task.id, enrolled.binding.targetTaskId)),
        ).toContainEqual({ filename: "a2.txt", phase: "started" });
      },
      { timeout: 14000, interval: 100 },
    );
    expect(pair.workEvents).toEqual([
      { filename: "a1.txt", phase: "started" },
      { filename: "a1.txt", phase: "completed" },
      { filename: "b1.txt", phase: "started" },
      { filename: "b1.txt", phase: "completed" },
      { filename: "a2.txt", phase: "started" },
    ]);
    const partial = pair.target.host.store.getTask(enrolled.binding.targetTaskId, "owner")!.task;
    expect(partial.deliverables.map((output) => output.path)).toEqual(["b1.txt"]);
    expect(await readFile(path.join(pair.source.projectRoot, "a1.txt"), "utf8")).toBe(
      receivingReport,
    );
    expect(await readFile(path.join(pair.target.projectRoot, "b1.txt"), "utf8")).toBe(
      receivingReport,
    );
    await expect(readFile(path.join(pair.source.projectRoot, "a2.txt"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(pair.source.host.store.getTask(task.id, "owner")!.task.state).not.toBe("complete");
    expect(pair.target.calls.some((call) => call.prompt.includes("REFERENCE DATA:\n"))).toBe(false);
    pair.releaseFinalStep();
    await vi.waitFor(
      () => {
        expect(
          pair.source.host.store.getTask(task.id, "owner")!.task.state,
          JSON.stringify(receivingTaskState(pair, task.id, enrolled.binding.targetTaskId)),
        ).toBe("complete");
      },
      { timeout: 14000, interval: 100 },
    );
    const completed = pair.source.host.store.getTask(task.id, "owner")!.task;
    expect(completed.deliverables.map((output) => output.path).sort()).toEqual([
      "a1.txt",
      "a2.txt",
      "b1.txt",
    ]);
    const sourceProducers = pair.source.host.store.execution
      .list(task.id)
      .filter((record) => record.role === "producer")
      .flatMap((record) => record.steps);
    const a1 = sourceProducers.find((step) => step.expectedOutputs.includes("a1.txt"))!;
    const a2 = sourceProducers.find((step) => step.expectedOutputs.includes("a2.txt"))!;
    expect(a1.inspection!.placement.agentId).not.toBe(a2.inspection!.placement.agentId);
    expect(completed.deliverables.find((output) => output.path === "a1.txt")!.agentId).toBe(
      a1.inspection!.placement.agentId,
    );
    expect(completed.deliverables.find((output) => output.path === "a2.txt")!.agentId).toBe(
      a2.inspection!.placement.agentId,
    );
    for (const output of completed.deliverables) {
      const owner = output.hostId === pair.source.hostId ? pair.source : pair.target;
      expect(await readFile(path.join(owner.projectRoot, output.path), "utf8")).toBe(
        receivingReport,
      );
    }
    const review = pair.target.host.store.execution
      .list(enrolled.binding.targetTaskId)
      .find((record) => record.role === "reviewer")!;
    expect(review.reviewDispatch!.sourceTask.id).toBe(task.id);
    expect(review.reviewDispatch!.producerStepIds).toEqual(["a1", "b1", "a2"]);
    expect(review.reviewDispatch!.producerWitnesses).toHaveLength(3);
    expect(completed.review?.status).toBe("passed");
    expect(completed.review?.outputDigests).toHaveLength(3);
    expect(pair.source.host.store.execution.listOutcomeAttempts(task.id, "owner")[0]?.state).toBe(
      "completed",
    );
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 35000);

  it("retires actual issuer A peer channels synchronously while issuer B continues headlessly", async () => {
    const pair = await createReceivingPair();
    const a = await prepareReceivingTask(pair);
    pair.source.principals.set("source-other-human", {
      permissions: ["workspace.read", "workspace.write", "workspace.manage", "daemon.manage"],
    });
    const other = pair.source.humanContext("source-other-human");
    const b = await prepareReceivingTask(pair, {
      sourceContext: other,
      request: "Save issuer B report",
    });
    const linkA = await enrollReceivingTask(pair, a);
    const linkB = await enrollReceivingTask(pair, b, other);
    expect(linkA.binding.grantId).not.toBe(linkB.binding.grantId);
    expect(
      pair.target.assembly.peer.grants.get(linkB.binding.grantId)!.receipt.sourceIssuer.principalId,
    ).toBe("source-other-human");
    pair.source.closeMain();
    pair.target.closeMain();
    const connectionA = pair.source.assembly.peer.links.get(linkA.binding.grantId)!;
    const connectionB = pair.source.assembly.peer.links.get(linkB.binding.grantId)!;
    const readA = await pair.source.assembly.source.connections.request(
      connectionA,
      "issuer-a-read",
      { operation: "discover" },
    );
    const readB = await pair.source.assembly.source.connections.request(
      connectionB,
      "issuer-b-read",
      { operation: "discover" },
    );
    readA.assertCurrent();
    readB.assertCurrent();
    pair.source.principals.delete("source-human");
    pair.source.assembly.revokePrincipal("source-human");
    expect(pair.source.assembly.peer.links.get(linkA.binding.grantId)!.state).toBe("withdrawn");
    expect(pair.source.assembly.peer.links.get(linkB.binding.grantId)!.state).toBe("active");
    expect(() => readA.assertCurrent()).toThrow("MANAGER_PEER_REVOKED");
    readB.assertCurrent();
    const freshB = await pair.source.assembly.source.connections.request(
      connectionB,
      "issuer-b-new-lease",
      { operation: "issuerLease" },
    );
    expect(freshB.result.state).toBe("completed");
    freshB.assertCurrent();
    expect(pair.source.calls).toEqual([]);
    expect(pair.target.calls).toEqual([]);
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 20000);

  it("denies a native task proof when actual selected source bytes change during real key derivation", async () => {
    const pair = await createReceivingPair();
    const task = await prepareReceivingTask(pair);
    const enrolled = await enrollReceivingTask(pair, task);
    const payload = { operation: "discover" as const };
    const socket = {};
    const validChallenge = pair.target.assembly.peer.service.issueChallenge(
      socket,
      receivingChallengeRequest(pair, enrolled.binding, "current-source-proof", payload),
    );
    const valid = await pair.source.assembly.peer.proof.prove(validChallenge);
    const admitted = await pair.target.assembly.peer.service.admit(socket, valid);
    expect((await pair.target.assembly.peer.service.execute(admitted, payload)).state).toBe(
      "completed",
    );
    let observed = 0;
    pair.source.observeProofDerivation(() => {
      observed++;
      pair.source.observeProofDerivation(undefined);
      writeFileSync(path.join(pair.source.projectRoot, "selected.md"), "Changed year data: 999\n");
    });
    const staleChallenge = pair.target.assembly.peer.service.issueChallenge(
      {},
      receivingChallengeRequest(pair, enrolled.binding, "source-changed-during-proof", payload),
    );
    await expect(pair.source.assembly.peer.proof.prove(staleChallenge)).rejects.toThrow();
    expect(observed).toBe(1);
    expect(await readFile(path.join(pair.source.projectRoot, "selected.md"), "utf8")).toBe(
      "Changed year data: 999\n",
    );
    expect(pair.source.calls).toEqual([]);
    expect(pair.target.calls).toEqual([]);
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 20000);

  it("denies a human enrollment proof when actual selected source bytes change during real key derivation", async () => {
    const pair = await createReceivingPair();
    const task = await prepareReceivingTask(pair);
    const issueChallenge = async () => {
      const result = await pair.target.manage({
        action: "challenge",
        sourceHostId: pair.source.hostId,
        sourcePin: pair.source.publicPin,
        sourceTaskId: task.id,
        proposalDigest: task.proposal.digest,
        targetProjectId: pair.target.projectId,
        targetWorkspaceId: pair.target.workspaceId,
      });
      if (result.kind !== "challenge")
        throw new Error(`Actual human target challenge failed: ${JSON.stringify(result)}`);
      return result.challenge;
    };
    const baseline = await pair.source.assembly.peer.enrollment.prove(await issueChallenge());
    expect(await pair.target.manage({ action: "enroll", proof: baseline })).toMatchObject({
      kind: "binding",
    });
    let observed = 0;
    pair.source.observeProofDerivation(() => {
      observed++;
      pair.source.observeProofDerivation(undefined);
      writeFileSync(
        path.join(pair.source.projectRoot, "selected.md"),
        "Changed enrollment input\n",
      );
    });
    await expect(
      pair.source.assembly.peer.enrollment.prove(await issueChallenge()),
    ).rejects.toThrow();
    expect(observed).toBe(1);
    expect(await readFile(path.join(pair.source.projectRoot, "selected.md"), "utf8")).toBe(
      "Changed enrollment input\n",
    );
    expect(pair.source.calls).toEqual([]);
    expect(pair.target.calls).toEqual([]);
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 20000);

  it("preserves an unrelated input-free task B proof when task A selected bytes change during derivation", async () => {
    const pair = await createReceivingPair();
    const a = await prepareReceivingTask(pair);
    const b = await prepareReceivingTask(pair, {
      request: "Save explicitly approved task B values without a selected source",
      includeSelectedSource: false,
    });
    expect(a.proposal.sources).toHaveLength(1);
    expect(b.proposal.sources).toEqual([]);
    expect(b.proposal.sourceEvidence).toEqual([]);
    const grantA = await enrollReceivingTask(pair, a);
    const grantB = await enrollReceivingTask(pair, b);
    const payload = { operation: "discover" as const };
    const challengeA = pair.target.assembly.peer.service.issueChallenge(
      {},
      receivingChallengeRequest(pair, grantA.binding, "task-a-file-race", payload),
    );
    let observed = 0;
    pair.source.observeProofDerivation(() => {
      observed++;
      pair.source.observeProofDerivation(undefined);
      writeFileSync(path.join(pair.source.projectRoot, "selected.md"), "Task A input changed\n");
    });
    await expect(pair.source.assembly.peer.proof.prove(challengeA)).rejects.toThrow();
    expect(observed).toBe(1);
    const socketB = {};
    const challengeB = pair.target.assembly.peer.service.issueChallenge(
      socketB,
      receivingChallengeRequest(pair, grantB.binding, "task-b-current-source-free-proof", payload),
    );
    const proofB = await pair.source.assembly.peer.proof.prove(challengeB);
    const admittedB = await pair.target.assembly.peer.service.admit(socketB, proofB);
    expect((await pair.target.assembly.peer.service.execute(admittedB, payload)).state).toBe(
      "completed",
    );
    expect(pair.source.assembly.peer.links.get(grantB.binding.grantId)?.state).toBe("active");
    expect(pair.source.calls).toEqual([]);
    expect(pair.target.calls).toEqual([]);
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 20000);

  it("resumes only actual disconnect-proven unstarted work with the same native queue identity", async () => {
    const pair = await createReceivingPair();
    const task = await prepareReceivingTask(pair);
    const enrolled = await enrollReceivingTask(pair, task);
    pair.source.closeMain();
    pair.target.closeMain();
    await vi.waitFor(
      () => {
        const producer = receivingProducer(pair, enrolled.binding.targetTaskId);
        expect(producer?.phase).toBe("published");
      },
      { timeout: 10000, interval: 50 },
    );
    const producer = receivingProducer(pair, enrolled.binding.targetTaskId)!;
    const before = pair.target.queue.store.get(producer.parentId, producer.requestId)!;
    const row = before.tasks[0]!;
    expect(row.phase).toBe("queued");
    expect(row.messageId).toBeUndefined();
    expect(pair.target.calls).toEqual([]);
    pair.target.setPeerAvailability(false);
    await vi.waitFor(
      () =>
        expect(pair.target.host.store.suspensions.list(producer.id)[0]?.state).toBe(
          "cancelled-proven",
        ),
      { timeout: 10000, interval: 50 },
    );
    const suspended = pair.target.queue.store.get(producer.parentId, producer.requestId)!;
    expect(suspended.tasks[0]).toMatchObject({
      id: row.id,
      agentId: row.agentId,
      phase: "cancelled",
      attempts: row.attempts,
    });
    expect(suspended.tasks[0]?.messageId).toBeUndefined();
    expect(pair.target.calls).toEqual([]);
    pair.target.setPeerAvailability(true);
    await vi.waitFor(
      () => expect(pair.target.host.store.suspensions.list(producer.id)[0]?.state).toBe("resumed"),
      { timeout: 12000, interval: 100 },
    );
    const resumed = pair.target.queue.store.get(producer.parentId, producer.requestId)!;
    expect(resumed.id).toBe(before.id);
    expect(resumed.digest).toBe(before.digest);
    expect(resumed.tasks[0]).toMatchObject({
      id: row.id,
      agentId: row.agentId,
      phase: "queued",
      attempts: row.attempts,
    });
    expect(resumed.tasks[0]?.messageId).toBeUndefined();
    pair.source.queue.start();
    pair.target.queue.start();
    pair.releaseWork();
    await vi.waitFor(
      () => {
        expect(
          pair.source.host.store.getTask(task.id, "owner")!.task.state,
          JSON.stringify(receivingTaskState(pair, task.id, enrolled.binding.targetTaskId)),
        ).toBe("complete");
      },
      { timeout: 15000, interval: 100 },
    );
    expect(await readReceivingOutput(pair)).toBe(receivingReport);
    expect(
      pair.target.host.store.execution
        .list(enrolled.binding.targetTaskId)
        .filter((record) => record.role === "producer"),
    ).toHaveLength(1);
    expect(
      pair.target.calls.filter((call) => call.prompt.startsWith("Save report.txt")),
    ).toHaveLength(1);
    const finished = pair.target.queue.store.get(producer.parentId, producer.requestId)!;
    expect(finished.tasks[0]?.id).toBe(row.id);
    expect(finished.tasks[0]?.agentId).toBe(row.agentId);
    expect(finished.tasks[0]?.phase).toBe("completed");
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 45000);

  it("does not renew completed foreign output metadata freshness merely by issuer heartbeat", async () => {
    const pair = await createReceivingPair();
    const { task, enrolled } = await completeReceivingTask(pair);
    const before = await pair.source.control({ action: "snapshot", managerId: task.managerId });
    const healthy = before.tasks.find((current) => current.id === task.id)!;
    expect(
      healthy.deliverables[0]?.availability,
      JSON.stringify({
        global: task.deliverables,
        target: pair.target.host.store.getTask(enrolled.binding.targetTaskId, "owner")?.task
          .deliverables,
      }),
    ).toBe("available");
    expect(healthy.review?.status).toBe("passed");
    expect(await readReceivingOutput(pair)).toBe(receivingReport);
    writeFileSync(
      path.join(pair.target.projectRoot, "report.txt"),
      "Actual owning output changed\n",
    );
    // This exceeds the five-second proof/issuer window while real heartbeat channels remain active.
    await delay(5500);
    const staleSnapshot = await pair.source.control({
      action: "snapshot",
      managerId: task.managerId,
    });
    const stale = staleSnapshot.tasks.find((current) => current.id === task.id)!;
    expect(stale.deliverables[0]?.availability).toBe("stale");
    expect(stale.review?.status).toBe("stale");
    pair.source.assembly.peer.links.withdrawGrant(enrolled.binding.grantId);
    const withdrawnSnapshot = await pair.source.control({
      action: "snapshot",
      managerId: task.managerId,
    });
    const withdrawn = withdrawnSnapshot.tasks.find((current) => current.id === task.id)!;
    expect(withdrawn.deliverables[0]?.availability).toBe("stale");
    expect(withdrawn.review?.status).toBe("stale");
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 30000);

  it("denies an actual owning output change after the last target metadata await", async () => {
    const pair = await createReceivingPair();
    const { task, enrolled } = await completeReceivingTask(pair);
    const record = pair.source.host.store.remote
      .list(task.id)
      .find((graph) => graph.role === "producer")!;
    const input = {
      task,
      manager: pair.source.host.store.requireManager(task.managerId, "owner").identity,
      principal: record.principal,
      hostId: record.hostId,
      projectId: record.projectId,
      workspaceId: record.workspaceId,
      stepIds: record.stepIds,
      requestId: record.requestId,
      dependencies: [],
    };
    const authority = pair.source.nativeAuthority();
    const baseline = await pair.source.assembly.source.remote.read(input, authority);
    expect(baseline?.snapshot.deliverables[0]?.availability).toBe("available");
    baseline!.assertCurrent();
    const read = pair.target.host.service.readDelegatedTask.bind(pair.target.host.service);
    let count = 0;
    vi.spyOn(pair.target.host.service, "readDelegatedTask").mockImplementation(async (...args) => {
      const actual = await read(...args);
      count++;
      if (count === 2)
        writeFileSync(
          path.join(pair.target.projectRoot, "report.txt"),
          "Changed after native metadata await\n",
        );
      return actual;
    });
    const changed = await pair.source.assembly.source.remote
      .read(input, authority)
      .catch(() => undefined);
    expect(count).toBe(2);
    expect(changed).toBeUndefined();
    expect(await readReceivingOutput(pair)).toBe("Changed after native metadata await\n");
    expect(pair.target.assembly.peer.grants.get(enrolled.binding.grantId)?.state).toBe("active");
    const snapshot = await pair.source.control({ action: "snapshot", managerId: task.managerId });
    const retained = snapshot.tasks.find((current) => current.id === task.id)!;
    expect(retained.deliverables[0]?.availability).toBe("stale");
    expect(retained.review?.status).toBe("stale");
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 25000);

  it("resumes a disconnect-proven unstarted reviewer with the exact original global packet and attempt", async () => {
    const pair = await createReceivingPair();
    const hold = holdReceivingReviewerAfterProducer(pair);
    const nativeFailures: Array<{ operation: string; error: string }> = [];
    const nativeReads: Array<{ stepIds: string[]; resumableReviewAttemptId?: string }> = [];
    const qualifyReview = pair.source.assembly.source.remote.qualifyReview;
    if (!qualifyReview) throw new Error("Actual native Manager review qualifier is absent");
    vi.spyOn(pair.source.assembly.source.remote, "qualifyReview").mockImplementation(
      async (...args) => {
        try {
          return await qualifyReview(...args);
        } catch (error) {
          nativeFailures.push({
            operation: "source.qualifyReview",
            error: error instanceof Error ? (error.stack ?? String(error)) : String(error),
          });
          throw error;
        }
      },
    );
    const read = pair.source.assembly.source.remote.read.bind(pair.source.assembly.source.remote);
    vi.spyOn(pair.source.assembly.source.remote, "read").mockImplementation(async (...args) => {
      try {
        const current = await read(...args);
        nativeReads.push({
          stepIds: args[0].stepIds,
          resumableReviewAttemptId: current?.snapshot.resumableReviewAttemptId,
        });
        return current;
      } catch (error) {
        nativeFailures.push({
          operation: "source.remote.read",
          error: error instanceof Error ? (error.stack ?? String(error)) : String(error),
        });
        throw error;
      }
    });
    const resume = pair.source.assembly.source.remote.resume;
    if (!resume) throw new Error("Actual native Manager peer resume adapter is absent");
    vi.spyOn(pair.source.assembly.source.remote, "resume").mockImplementation(async (...args) => {
      try {
        return await resume(...args);
      } catch (error) {
        nativeFailures.push({
          operation: "source.remote.resume",
          error: error instanceof Error ? (error.stack ?? String(error)) : String(error),
        });
        throw error;
      }
    });
    const resumeReview = pair.target.host.service.resumeDelegatedReview.bind(
      pair.target.host.service,
    );
    vi.spyOn(pair.target.host.service, "resumeDelegatedReview").mockImplementation(
      async (...args) => {
        try {
          return await resumeReview(...args);
        } catch (error) {
          nativeFailures.push({
            operation: "target.resumeDelegatedReview",
            error: error instanceof Error ? (error.stack ?? String(error)) : String(error),
          });
          throw error;
        }
      },
    );
    const task = await prepareReceivingTask(pair);
    const enrolled = await enrollReceivingTask(pair, task);
    pair.source.closeMain();
    pair.target.closeMain();
    pair.source.queue.start();
    pair.target.queue.start();
    pair.releaseWork();
    await vi.waitFor(() => expect(hold.held).toBe(true), { timeout: 12000, interval: 50 });
    const reviewer = pair.target.host.store.execution
      .list(enrolled.binding.targetTaskId)
      .find((graph) => graph.role === "reviewer")!;
    const originalPacket = structuredClone(reviewer.reviewDispatch!);
    const batch = pair.target.queue.store.get(reviewer.parentId, reviewer.requestId)!;
    const row = batch.tasks[0]!;
    expect(["queued", "leased"]).toContain(row.phase);
    expect(row.messageId).toBeUndefined();
    expect(pair.target.calls.some((call) => call.prompt.includes("REFERENCE DATA:\n"))).toBe(false);
    pair.target.setPeerAvailability(false);
    await vi.waitFor(
      () =>
        expect(pair.target.host.store.suspensions.list(reviewer.id)[0]?.state).toBe(
          "cancelled-proven",
        ),
      { timeout: 10000, interval: 50 },
    );
    await vi.waitFor(
      () =>
        expect(pair.source.host.store.getTask(task.id, "owner")!.task.state).toBe("needs_input"),
      { timeout: 10000, interval: 100 },
    );
    expect(pair.source.host.store.getTask(task.id, "owner")!.task.revision).toBeGreaterThan(
      originalPacket.sourceTask.revision,
    );
    const cancelled = pair.target.queue.store.get(reviewer.parentId, reviewer.requestId)!;
    expect(cancelled.tasks[0]).toMatchObject({
      id: row.id,
      agentId: row.agentId,
      phase: "cancelled",
    });
    expect(cancelled.tasks[0]?.messageId).toBeUndefined();
    pair.target.setPeerAvailability(true);
    await vi.waitFor(
      () =>
        expect(
          pair.target.host.store.suspensions.list(reviewer.id)[0]?.state,
          JSON.stringify({
            nativeFailures,
            nativeReads,
            source: pair.source.host.store.getTask(task.id, "owner")!.task,
            ...receivingTaskState(pair, task.id, enrolled.binding.targetTaskId),
          }),
        ).toBe("resumed"),
      { timeout: 12000, interval: 100 },
    );
    const resumed = pair.target.queue.store.get(reviewer.parentId, reviewer.requestId)!;
    expect(resumed.id).toBe(batch.id);
    expect(resumed.digest).toBe(batch.digest);
    expect(resumed.tasks[0]?.id).toBe(row.id);
    expect(resumed.tasks[0]?.agentId).toBe(row.agentId);
    expect(resumed.tasks[0]?.messageId).toBeUndefined();
    expect(pair.target.host.store.execution.get(reviewer.id)?.reviewDispatch).toEqual(
      originalPacket,
    );
    hold.release();
    await vi.waitFor(
      () =>
        expect(
          pair.source.host.store.getTask(task.id, "owner")!.task.state,
          JSON.stringify({
            nativeFailures,
            nativeReads,
            source: pair.source.host.store.getTask(task.id, "owner")!.task.state,
            failure: pair.source.host.store.getTask(task.id, "owner")!.task.failure,
            ...receivingTaskState(pair, task.id, enrolled.binding.targetTaskId),
          }),
        ).toBe("complete"),
      { timeout: 16000, interval: 100 },
    );
    const completed = pair.source.host.store.getTask(task.id, "owner")!.task;
    expect(completed.review?.attemptId).toBe(reviewer.requestId);
    expect(completed.review?.status).toBe("passed");
    expect(
      pair.target.calls.filter((call) => call.prompt.includes("REFERENCE DATA:\n")),
    ).toHaveLength(1);
    expect(
      pair.target.host.store.execution
        .list(enrolled.binding.targetTaskId)
        .filter((graph) => graph.role === "reviewer"),
    ).toHaveLength(1);
    const finished = pair.target.queue.store.get(reviewer.parentId, reviewer.requestId)!;
    expect(finished.tasks[0]?.id).toBe(row.id);
    expect(finished.tasks[0]?.agentId).toBe(row.agentId);
    expect(finished.tasks[0]?.phase).toBe("completed");
    expect(await readReceivingOutput(pair)).toBe(receivingReport);
    expect(pair.source.ordinary).toEqual([]);
    expect(pair.target.ordinary).toEqual([]);
  }, 50000);
});
