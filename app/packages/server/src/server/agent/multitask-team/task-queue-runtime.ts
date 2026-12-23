import type { Logger } from "pino";
import {
  isManagerQueueGraph,
  managerConversationBinding,
  createManagerTurnWitness,
  createManagerFailedTurnReceipt,
  managerExecutionDispatchPrompt,
  managerDispatchContextDigest,
} from "../../../features/manager-suite/manager/index.js";
import type {
  AgentInitializationAdmission,
  AgentInitializationContext,
  AgentManager,
  ManagedAgent,
} from "../agent-manager.js";
import type { AgentStorage, StoredAgentRecord } from "../agent-storage.js";
import type {
  ManagerQueueAdmission,
  ManagerQueueHooks,
} from "../../../features/manager-suite/manager/index.js";
import type { AgentOwner } from "../agent-owner.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../workspace-registry.js";
import { ensureUnarchivedAgentLoaded } from "../agent-loading.js";
import { toStoredAgentRecord } from "../agent-projections.js";
import type { AgentSubscriptions } from "../agent-subscriptions/index.js";
import { isPaseoToolEnabled } from "../paseo-tool-policy.js";
import {
  authorizeRestartRecovery,
  type RestartRecoveryAuthority,
  type RestartRecoveryGuard,
} from "../restart-recovery/index.js";
import { configuredWorkerLimit, reserveDispatch } from "../multitask-dispatch/index.js";
import { teamAssignmentDigest } from "./assignments.js";
import {
  TaskQueueStore,
  QueuedTaskContractSchema,
  type QueuedTaskContract,
  type QueuedTaskBatch,
  type QueuedTask,
} from "./task-queue-store.js";
import { TaskQueueBusy, TaskQueueService } from "./task-queue-service.js";

interface TaskQueueRuntimeOptions {
  file: string;
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  workspaces: WorkspaceRegistry;
  projects: ProjectRegistry;
  authority: RestartRecoveryAuthority;
  /** Finish-notification registry; without it queued workers do not notify their parent. */
  agentSubscriptions?: AgentSubscriptions;
  orchestration(): { maxWorkers?: number; maxConcurrentWorkers?: number | null } | undefined;
  logger: Logger;
}
function denied(): never {
  throw new Error(
    "AGENT_MULTITASK_DISPATCH_INVALID: Saved task authority is unavailable or changed.",
  );
}
type ManagerDispatchContext = Awaited<
  ReturnType<NonNullable<ManagerQueueHooks["prepareDispatchContext"]>>
>;
function assertManagerContext(context: ManagerDispatchContext | undefined): void {
  context?.assertCurrent();
}
function dispatchPrompt(prompt: string, context: ManagerDispatchContext | undefined): string {
  assertManagerContext(context);
  return context ? managerExecutionDispatchPrompt(prompt, context.text) : prompt;
}
function requireSingleManagerTurn(
  turnId: string | undefined,
  previous: string | undefined,
): string {
  if (!turnId || previous) denied();
  return turnId;
}
function requireQueueParent(record: StoredAgentRecord | null): StoredAgentRecord {
  if (
    !record ||
    record.archivedAt ||
    record.internal ||
    record.restartRecovery?.requiresLiveSession
  )
    denied();
  return record;
}
function requireQueueWorker(
  record: StoredAgentRecord | null,
  parent: StoredAgentRecord,
  manager: ManagerQueueAdmission | null | undefined,
): StoredAgentRecord {
  const worker = requireQueueParent(record);
  if (
    worker.labels["paseo.parent-agent-id"] !== parent.id ||
    JSON.stringify(worker.owner) !== JSON.stringify(parent.owner)
  )
    denied();
  if (
    manager &&
    !manager.admitsWorker(
      worker.id,
      worker.workspaceId,
      worker.provider,
      worker.config?.model,
      worker.config?.modeId,
      worker.config?.thinkingOptionId,
    )
  )
    denied();
  return worker;
}
function restartActor(
  manager: ManagerQueueAdmission | null | undefined,
  owner: AgentOwner | undefined,
): string | undefined {
  if (manager) return manager.actor.kind === "principal" ? manager.actor.principalId : undefined;
  return owner?.kind === "device" ? owner.principalId : undefined;
}
function reference(
  record: Pick<
    StoredAgentRecord,
    | "id"
    | "owner"
    | "provider"
    | "cwd"
    | "workspaceId"
    | "config"
    | "labels"
    | "crossHostLocalWorker"
  >,
) {
  return {
    id: record.id,
    owner: record.owner ?? null,
    provider: record.provider,
    workspaceId: record.workspaceId ?? null,
    cwd: record.cwd,
    configuredCwd: record.config && "cwd" in record.config ? record.config.cwd : record.cwd,
    model: record.config?.model ?? null,
    modeId: record.config?.modeId ?? null,
    thinkingOptionId: record.config?.thinkingOptionId ?? null,
    remote: Boolean(record.config?.remoteInference),
    crossHostLocalWorker: Boolean(record.crossHostLocalWorker),
    parent: record.labels["paseo.parent-agent-id"] ?? null,
  };
}

function initializationExecution(input: AgentInitializationContext) {
  return {
    workspaceId: input.workspaceId,
    cwd: input.launchConfig.cwd,
    config: { cwd: input.config.cwd },
  };
}

function assertPersistedExecution(persisted: StoredAgentRecord | null, worker: ManagedAgent): void {
  const expected = toStoredAgentRecord(worker);
  if (
    !persisted ||
    persisted.archivedAt ||
    persisted.internal ||
    teamAssignmentDigest(reference(persisted)) !== teamAssignmentDigest(reference(expected)) ||
    teamAssignmentDigest(persisted.config ?? null) !==
      teamAssignmentDigest(expected.config ?? null) ||
    teamAssignmentDigest(persisted.persistence ?? null) !==
      teamAssignmentDigest(expected.persistence ?? null)
  )
    denied();
}

/** Bind the durable queue to the same manager, storage and restart authority used by host continuation. */
export function createTaskQueueRuntime(
  options: TaskQueueRuntimeOptions,
): TaskQueueService | undefined {
  if (!options.workspaces.subscribeToMutations || !options.projects.subscribeToMutations)
    return undefined;
  const { agentManager, agentStorage, logger } = options;
  let store: TaskQueueStore;
  try {
    store = new TaskQueueStore(options.file);
  } catch {
    logger.warn(
      { code: "AGENT_MULTITASK_DISPATCH_INVALID" },
      "Durable task queue is unavailable; saved storage is preserved",
    );
    return undefined;
  }
  let generation = 0;
  let managerGeneration = 0;
  const workspaceGenerations = new Map<string, number>();
  const projectGenerations = new Map<string, number>();
  let queue: TaskQueueService;
  const managerReservations = new Map<string, number>();
  const assertPolicy = (parentId: string) => {
    const policy = agentManager.getPaseoToolPolicy(parentId);
    if (
      !isPaseoToolEnabled(policy, "create_agent") ||
      !isPaseoToolEnabled(policy, "send_agent_prompt") ||
      !isPaseoToolEnabled(policy, "queue_agent_tasks")
    )
      denied();
  };
  const initializationAdmission = (
    record: StoredAgentRecord,
    guard: RestartRecoveryGuard,
    assertCurrent: (input: AgentInitializationContext) => void,
  ): AgentInitializationAdmission => {
    const expected = teamAssignmentDigest(reference(record));
    const assertIdentity = (input: AgentInitializationContext) => {
      assertCurrent(input);
      for (const config of [input.config, input.launchConfig]) {
        if (
          config.internal ||
          teamAssignmentDigest(
            reference({
              id: input.agentId,
              provider: config.provider,
              cwd: config.cwd,
              config,
              workspaceId: input.workspaceId,
              owner: input.owner,
              labels: input.labels ?? {},
              crossHostLocalWorker: input.crossHostLocalWorker,
            }),
          ) !== expected
        )
          denied();
      }
    };
    return {
      async recheck(input) {
        assertIdentity(input);
        const saved = await agentStorage.get(record.id);
        assertIdentity(input);
        if (!saved || saved.archivedAt || teamAssignmentDigest(reference(saved)) !== expected)
          denied();
        // This is the original captured guard, never a fresh grant for a retargeted workspace.
        await guard.assertInitializationPlacement(initializationExecution(input));
        assertIdentity(input);
      },
      assertCurrent(input) {
        guard.assertInitializationCurrent(initializationExecution(input));
        // No await after the current queue generation/lease/policy/principal check.
        assertIdentity(input);
      },
    };
  };
  const authorize = async (
    parentId: string,
    tasks: QueuedTaskContract[],
    assertOperationCurrent: () => void,
  ) => {
    assertOperationCurrent();
    const observedGeneration = generation;
    const observedManagerGeneration = managerGeneration;
    const observedWorkspaces = new Map(workspaceGenerations);
    const observedProjects = new Map(projectGenerations);
    const hooks = queue?.getManagerHooks();
    const managerGraph = isManagerQueueGraph(tasks);
    const manager = managerGraph
      ? await hooks?.authorize(
          parentId,
          tasks.map((task) => QueuedTaskContractSchema.parse(task)),
          assertOperationCurrent,
        )
      : null;
    if (managerGraph && !manager) denied();
    const assertManager = () => {
      if (!manager) return;
      if (queue.getManagerHooks() !== hooks) denied();
      manager.assertCurrent();
    };
    assertManager();
    const parentRecord = await agentStorage.get(parentId);
    assertOperationCurrent();
    const parent = requireQueueParent(parentRecord);
    const parentGuard = await authorizeRestartRecovery(
      parent,
      options.authority,
      () => agentManager.getAgent(parent.id),
      manager ? { actor: manager.actor, assertCurrent: assertManager } : undefined,
    );
    assertOperationCurrent();
    parentGuard();
    // Authorization computes the saved key without native initialization. A restored
    // parent must not launch under a new placement before the batch key is compared.
    if (agentManager.getAgent(parent.id)) await parentGuard.assertExecutionPlacement();
    assertOperationCurrent();
    parentGuard();
    if (!manager) assertPolicy(parentId);
    const records = await Promise.all(tasks.map((task) => agentStorage.get(task.agentId)));
    assertOperationCurrent();
    const guards = [parentGuard];
    const snapshots = [parent];
    for (const pendingRecord of records) {
      const record = requireQueueWorker(pendingRecord, parent, manager);
      guards.push(
        await authorizeRestartRecovery(
          record,
          options.authority,
          () => agentManager.getAgent(record.id),
          manager ? { actor: manager.actor, assertCurrent: assertManager } : undefined,
        ),
      );
      assertOperationCurrent();
      snapshots.push(record);
    }
    const expected = snapshots.map((record) => teamAssignmentDigest(reference(record)));
    const assertAuthority = (initialization?: AgentInitializationContext) => {
      if (manager) {
        if (observedManagerGeneration !== managerGeneration) denied();
        for (const guard of guards) {
          if (
            (observedWorkspaces.get(guard.placement.workspaceId) ?? 0) !==
              (workspaceGenerations.get(guard.placement.workspaceId) ?? 0) ||
            (observedProjects.get(guard.placement.projectId) ?? 0) !==
              (projectGenerations.get(guard.placement.projectId) ?? 0)
          )
            denied();
        }
      } else if (observedGeneration !== generation) denied();
      assertManager();
      if (!manager) assertPolicy(parentId);
      guards.forEach((guard, index) => {
        // History promotion closes the target's inert runtime before native
        // initialization. Only that concrete candidate uses the prospective port.
        // Every other observed execution retains the ordinary disappearance fence.
        if (initialization?.agentId === snapshots[index].id)
          guard.assertInitializationCurrent(initializationExecution(initialization));
        else guard();
      });
      for (let index = 0; index < snapshots.length; index++) {
        const live = agentManager.getAgent(snapshots[index].id);
        if (live && teamAssignmentDigest(reference(live)) !== expected[index]) denied();
      }
    };
    const assertCanRun = () => assertAuthority();
    assertCanRun();
    return {
      key: teamAssignmentDigest({
        references: expected,
        placements: guards.map((guard) => guard.placement),
        ...(manager ? { managerKey: manager.key } : {}),
      }),
      assertCanRun,
      manager,
      hooks,
      restoreParent: async () => {
        await ensureUnarchivedAgentLoaded(parentId, {
          agentManager,
          agentStorage,
          logger,
          initializationAdmission: initializationAdmission(parent, parentGuard, (input) => {
            assertOperationCurrent();
            assertAuthority(input);
          }),
        });
        await parentGuard.assertExecutionPlacement();
        assertOperationCurrent();
        assertCanRun();
      },
      initializationAdmission: (agentId: string, assertCurrent: () => void) => {
        const index = snapshots.findIndex((record) => record.id === agentId);
        if (index < 0) denied();
        return initializationAdmission(snapshots[index], guards[index], (input) => {
          assertCurrent();
          assertAuthority(input);
        });
      },
      assertExecutionPlacement: async (agentId: string) => {
        const index = snapshots.findIndex((record) => record.id === agentId);
        const live = agentManager.getAgent(agentId);
        if (index < 0 || !live) denied();
        await guards[index].assertExecutionPlacement();
        assertCanRun();
      },
    };
  };
  const reserveManagerCapacity = (
    manager: ManagerQueueAdmission | null | undefined,
  ): (() => void) => {
    if (manager) {
      const admitted = managerReservations.get(manager.taskId) ?? 0;
      const limit = manager.maxConcurrentWorkers;
      if (limit !== null && admitted >= limit) throw new TaskQueueBusy();
      const id = manager.taskId;
      managerReservations.set(id, admitted + 1);
      let held = true;
      return () => {
        if (!held) return;
        held = false;
        const remaining = (managerReservations.get(id) ?? 1) - 1;
        if (remaining) managerReservations.set(id, remaining);
        else managerReservations.delete(id);
        queue.wake();
      };
    }
    return () => {};
  };
  const prepareManagerContext = async (
    authority: Awaited<ReturnType<typeof authorize>>,
    batch: QueuedTaskBatch,
    task: QueuedTask,
    assertCurrent: () => void,
  ) => {
    if (!authority.manager) return;
    const context = await authority.hooks?.prepareDispatchContext?.(
      { parentId: batch.parentId, requestId: batch.requestId, queueTaskId: task.id },
      assertCurrent,
    );
    if (context && managerDispatchContextDigest(context.text) !== context.digest) denied();
    assertManagerContext(context);
    return context;
  };
  const recordManagerSuccess = async (input: {
    authority: Awaited<ReturnType<typeof authorize>>;
    worker: ManagedAgent;
    batch: QueuedTaskBatch;
    task: QueuedTask;
    prompt: string;
    messageId: string;
    turnId?: string;
    terminalTurnId?: string;
    native: ReturnType<typeof managerConversationBinding>;
    assertCanRun(): void;
  }): Promise<void> => {
    const {
      authority,
      worker,
      batch,
      task,
      prompt,
      messageId,
      turnId,
      terminalTurnId,
      native,
      assertCanRun,
    } = input;
    if (!authority.manager) return;
    assertCanRun();
    const currentNative = managerConversationBinding(agentManager.getAgent(worker.id)?.persistence);
    if (
      !turnId ||
      !terminalTurnId ||
      !native ||
      teamAssignmentDigest(native) !== teamAssignmentDigest(currentNative) ||
      !authority.hooks?.recordExecution
    )
      denied();
    const committed = await agentManager.readCommittedTimeline(worker.id);
    assertCanRun();
    if (
      teamAssignmentDigest(native) !==
      teamAssignmentDigest(
        managerConversationBinding(agentManager.getAgent(worker.id)?.persistence),
      )
    )
      denied();
    await authority.hooks.recordExecution(
      createManagerTurnWitness({
        batch,
        task: { ...task, messageId },
        hostId: authority.manager.hostId,
        messageId,
        turnId,
        terminalTurnId,
        prompt,
        conversation: native,
        committed,
      }),
    );
    assertCanRun();
  };
  const recordManagerFailure = async (
    input: Parameters<typeof recordManagerSuccess>[0],
  ): Promise<void> => {
    const {
      authority,
      worker,
      batch,
      task,
      prompt,
      messageId,
      turnId,
      terminalTurnId,
      native,
      assertCanRun,
    } = input;
    if (!authority.manager) return;
    assertCanRun();
    if (
      !turnId ||
      !terminalTurnId ||
      !native ||
      !authority.hooks?.recordFailure ||
      teamAssignmentDigest(native) !==
        teamAssignmentDigest(
          managerConversationBinding(agentManager.getAgent(worker.id)?.persistence),
        )
    )
      denied();
    const committed = await agentManager.readCommittedTimeline(worker.id);
    assertCanRun();
    if (
      teamAssignmentDigest(native) !==
      teamAssignmentDigest(
        managerConversationBinding(agentManager.getAgent(worker.id)?.persistence),
      )
    )
      denied();
    await authority.hooks.recordFailure(
      createManagerFailedTurnReceipt({
        batch,
        task: { ...task, messageId },
        hostId: authority.manager.hostId,
        messageId,
        turnId,
        terminalTurnId,
        prompt,
        conversation: native,
        committed,
      }),
    );
    assertCanRun();
  };
  const associateInitializedManager = async (
    authority: Awaited<ReturnType<typeof authorize>>,
    worker: ManagedAgent,
    batch: QueuedTaskBatch,
    task: QueuedTask,
    assertCurrent: () => void,
  ): Promise<void> => {
    if (!authority.manager) return;
    const conversation = managerConversationBinding(worker.persistence);
    if (!conversation || !authority.hooks?.associateInitialized) denied();
    await authority.hooks.associateInitialized({
      parentId: batch.parentId,
      requestId: batch.requestId,
      queueTaskId: task.id,
      agentId: worker.id,
      conversation,
    });
    assertCurrent();
    authority.assertCanRun();
  };
  queue = new TaskQueueService(store, {
    authorize,
    onManagerHooksChanged: () => {
      generation++;
      managerGeneration++;
    },
    prepare: async (batch, task, assertCurrent, initialization) => {
      const progress = (stage: string) =>
        logger.debug({ agentId: task.agentId, stage }, "Multitask queued dispatch boundary");
      progress("reading_saved_worker");
      assertCurrent();
      const storedWorker = await agentStorage.get(task.agentId);
      assertCurrent();
      if (!storedWorker) denied();
      if (storedWorker?.restartRecovery || storedWorker?.lastStatus === "running")
        throw new TaskQueueBusy();
      progress("authorizing_saved_batch");
      const authority = await authorize(batch.parentId, batch.tasks, assertCurrent);
      if (authority.key !== batch.authorityKey) denied();
      authority.assertCanRun();
      const managerContext = await prepareManagerContext(authority, batch, task, assertCurrent);
      progress("loading_parent");
      // Manager reconciliation has no native parent prompt. Metadata and restart
      // authority still gate its immutable parent without initializing that chat.
      if (!authority.manager) await authority.restoreParent();
      assertCurrent();
      if (
        agentManager.hasInFlightRun(task.agentId) ||
        agentManager.getAgent(task.agentId)?.pendingPermissions.size
      )
        throw new TaskQueueBusy();
      progress("reading_saved_parent");
      const parent = await agentStorage.get(batch.parentId);
      assertCurrent();
      if (!parent || parent.archivedAt) denied();
      authority.assertCanRun();
      let release: () => void;
      let releaseManagerReservation = () => {};
      try {
        releaseManagerReservation = reserveManagerCapacity(authority.manager);
        release = reserveDispatch({
          owner: agentManager,
          parent: { ...parent, lifecycle: parent.lastStatus, config: parent.config ?? undefined },
          workers: agentManager.listAgents().filter((agent) => agent.id !== task.agentId),
          labels: storedWorker.labels,
          cwd: storedWorker.cwd,
          workspaceId: storedWorker.workspaceId,
          maxWorkers: configuredWorkerLimit(options.orchestration()),
        });
      } catch (error) {
        releaseManagerReservation();
        if (
          error instanceof Error &&
          /AGENT_MULTITASK_(DISPATCH_LIMIT_REACHED|OWNERSHIP_CONFLICT)/.test(error.message)
        )
          throw new TaskQueueBusy();
        throw error;
      }
      let worker: ManagedAgent;
      try {
        // Reserve before the existing loader can initialize a provider session.
        // Persisted initial records and restored conversations share this owner.
        assertCurrent();
        authority.assertCanRun();
        initialization.begin();
        progress("loading_worker");
        worker = await ensureUnarchivedAgentLoaded(task.agentId, {
          agentManager,
          agentStorage,
          logger,
          initializationAdmission: authority.initializationAdmission(task.agentId, assertCurrent),
        });
        assertCurrent();
        progress("checking_loaded_placement");
        await authority.assertExecutionPlacement(worker.id);
        authority.assertCanRun();
        // Native registration already awaits persistence. Verify that saved
        // identity instead of scheduling a second snapshot ahead of every prompt.
        progress("reading_persisted_execution");
        const persisted = await agentStorage.get(worker.id);
        assertCurrent();
        authority.assertCanRun();
        assertPersistedExecution(persisted, worker);
        if (agentManager.hasInFlightRun(worker.id) || worker.pendingPermissions.size)
          throw new TaskQueueBusy();
        await associateInitializedManager(authority, worker, batch, task, assertCurrent);
        progress("prepared");
      } catch (error) {
        release();
        releaseManagerReservation();
        throw error;
      }
      const releaseReservation = () => {
        release();
      };
      return {
        assertCanRun: () => {
          authority.assertCanRun();
          assertManagerContext(managerContext);
        },
        dispose: () => {
          releaseReservation();
          releaseManagerReservation();
        },
        run: async (prompt, messageId, assertCanRun) => {
          prompt = dispatchPrompt(prompt, managerContext);
          // Host continuation uses the existing manager iterator; it owns prompt admission,
          // persistence, native tools, permissions and event delivery throughout this turn.
          progress("checking_prompt_placement");
          await authority.assertExecutionPlacement(worker.id);
          assertCanRun();
          progress("requesting_manager_prompt");
          const stream = agentManager.streamAgent(worker.id, prompt, {
            clientMessageId: messageId,
            multitaskWorkerFollowup: true,
            assertCanRun,
            restartPrincipalId: restartActor(authority.manager, parent.owner),
          });
          let result = "";
          let success: boolean | undefined;
          let turnId: string | undefined;
          let terminalTurnId: string | undefined;
          let failedTerminalTurnId: string | undefined;
          let failedTerminals = 0;
          let otherTerminal = false;
          let native: ReturnType<typeof managerConversationBinding>;
          try {
            for await (const event of stream) {
              if (event.type === "turn_started") {
                progress("manager_turn_started");
                if (authority.manager) {
                  turnId = requireSingleManagerTurn(event.turnId, turnId);
                  native = managerConversationBinding(
                    agentManager.getAgent(worker.id)?.persistence,
                  );
                  const activeTurn = turnId;
                  const activeNative = native;
                  authority.hooks?.executionStarted?.({
                    parentId: batch.parentId,
                    requestId: batch.requestId,
                    queueTaskId: task.id,
                    agentId: worker.id,
                    messageId,
                    turnId: activeTurn,
                    assertCurrent: () => {
                      assertCanRun();
                      const live = agentManager.getAgent(worker.id);
                      if (
                        live?.activeForegroundTurnId !== activeTurn ||
                        teamAssignmentDigest(managerConversationBinding(live.persistence)) !==
                          teamAssignmentDigest(activeNative)
                      )
                        denied();
                    },
                  });
                }
                releaseReservation();
                if (task.notifyOnFinish && options.agentSubscriptions)
                  void options.agentSubscriptions
                    .subscribe({
                      targetAgentId: worker.id,
                      subscriberAgentId: batch.parentId,
                      boundToParent: true,
                      initiallyActive: true,
                      awaitingInitialRun: true,
                    })
                    .catch((error) =>
                      logger.error(
                        { err: error, childAgentId: worker.id },
                        "Failed to register queued worker finish notification",
                      ),
                    );
              }
              if (event.type === "timeline" && event.item.type === "assistant_message")
                result = event.item.text.slice(0, 16_000);
              if (event.type === "turn_completed") {
                success = true;
                terminalTurnId = event.turnId;
                otherTerminal = true;
              }
              if (event.type === "turn_failed") {
                success = false;
                failedTerminalTurnId = event.turnId;
                failedTerminals++;
              }
              if (event.type === "turn_canceled") {
                success = false;
                otherTerminal = true;
              }
            }
            if (success === undefined)
              throw new Error(
                "AGENT_MULTITASK_DISPATCH_INVALID: Task outcome requires inspection.",
              );
            if (success)
              await recordManagerSuccess({
                authority,
                worker,
                batch,
                task,
                prompt,
                messageId,
                turnId,
                terminalTurnId,
                native,
                assertCanRun,
              });
            else if (failedTerminals === 1 && !otherTerminal)
              await recordManagerFailure({
                authority,
                worker,
                batch,
                task,
                prompt,
                messageId,
                turnId,
                terminalTurnId: failedTerminalTurnId,
                native,
                assertCanRun,
              });
            return { success, result };
          } finally {
            authority.hooks?.executionFinished?.(worker.id, messageId);
          }
        },
      };
    },
    subscribe: (wake) => {
      const changed = () => {
        generation++;
        wake();
      };
      const unsubscribeWorkspace = options.workspaces.subscribeToMutations?.((mutation) => {
        if (mutation?.workspaceId)
          workspaceGenerations.set(
            mutation.workspaceId,
            (workspaceGenerations.get(mutation.workspaceId) ?? 0) + 1,
          );
        else managerGeneration++;
        changed();
      });
      const unsubscribeProject = options.projects.subscribeToMutations?.((mutation) => {
        if (mutation?.projectId)
          projectGenerations.set(
            mutation.projectId,
            (projectGenerations.get(mutation.projectId) ?? 0) + 1,
          );
        else managerGeneration++;
        changed();
      });
      const states = new Map<string, string>();
      const unsubscribeAgents = agentManager.subscribe((event) => {
        if (event.type !== "agent_state") return;
        const value = `${event.agent.lifecycle}:${event.agent.pendingPermissions.size}`;
        if (states.get(event.agent.id) === value) return;
        states.set(event.agent.id, value);
        wake();
      });
      return () => {
        unsubscribeAgents();
        unsubscribeWorkspace?.();
        unsubscribeProject?.();
        states.clear();
      };
    },
    warn: () =>
      logger.warn(
        { code: "AGENT_MULTITASK_DISPATCH_INVALID" },
        "Durable task queue requires inspection",
      ),
  });
  return queue;
}
