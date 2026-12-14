import type { ManagerIdentity, ManagerProposal, ManagerTask } from "@getpaseo/protocol/manager";
import { createHash } from "node:crypto";
import { managerPeerEnvelopeDigest, ManagerPeerError } from "../manager-peer/index.js";
import type {
  QueuedTaskBatch,
  QueuedTaskContract,
  QueuedTask,
} from "../../../server/agent/multitask-team/index.js";
import { QueuedTaskContractSchema } from "../../../server/agent/multitask-team/index.js";
import type { ManagerAuthority, ManagerPlacementInspection } from "./service.js";
import type {
  ManagerExecutionPorts,
  ManagerQueueHooks,
  ManagerRunningExecution,
  ManagerFailedProducerReceipt,
} from "./execution-types.js";
import type {
  ManagerExecutionRecord,
  ManagerExecutionReservation,
  ManagerExecutionStep,
  ManagerExecutionWitness,
} from "./execution-store.js";
import type { ManagerExecutionFailureReceipt } from "./native-evidence/index.js";
import { ManagerStore, type StoredManagerTask } from "./store.js";
import { ManagerError } from "./errors.js";
import { prepareReviewWithRetry } from "./review-preparation.js";
import { managerDigest } from "./digest.js";
import { progressTask, requireTask } from "./task-mutations.js";
import { managerGraphGroups } from "./graph.js";
import { managerNativeConversationKey } from "../manager-review/index.js";
import { managerPeerTaskWorkDigest } from "../manager-peer-evidence/index.js";
import { assertManagerDelegation, managerDelegatedProjection } from "./delegation.js";
import {
  managerEffectiveExecution,
  managerOutputContentDigest,
  type ManagerEffectiveExecution,
} from "./effective-execution.js";
import {
  ManagerPeerTerminalSchema,
  sealManagerPeerExecutionPacket,
  assertManagerPeerTerminal,
  createManagerPeerExecutionReviewContext,
  type ManagerPeerTerminal,
  type ManagerPeerExecutionDispatch,
  type ManagerPeerExecutionPlanPacket,
  type ManagerPeerExecutionReviewDispatch,
} from "../manager-peer-execution/index.js";
import type {
  ManagerRemoteSnapshot,
  ManagerRemoteInput,
  ManagerRemoteRecord,
  ManagerRemoteResumeInput,
  ManagerCurrentRemoteSnapshot,
  ManagerAdaptationObservationGuard,
} from "./remote-execution.js";
import type { ManagerSuspension, ManagerResumeOperation } from "./suspension-store.js";
import type { ManagerPeerReviewDispatch } from "../manager-peer-evidence/index.js";
import { assertManagerAdaptation } from "./adaptation.js";
import type { ManagerExecutionPlan } from "./execution-plan/index.js";
import { managerProducerQueueTaskId } from "./queue-identity.js";
import { managerDependencyContext, managerDispatchContextDigest } from "./dispatch-context.js";
import {
  assertAdaptationSuccessor,
  type ManagerAdaptationAdmission,
} from "./adaptation-admission.js";
import {
  captureReservedNegativeReview,
  negativeReviewOwnerDigest,
  type NegativeReviewOwner,
  type ReservedNegativeReview,
  type ReviewProgress,
} from "./negative-review-progress.js";
import {
  ManagerExecutionObservations,
  type ManagerExecutionObservationCapture,
  type ManagerExecutionObservationState,
} from "./execution-observations.js";

interface AdaptationClaim {
  taskId: string;
  job: Promise<void>;
  active: boolean;
  appliedFence: boolean;
  wake?: number;
  cancel(error: unknown): void;
  negative?: ReservedNegativeReview;
  assertOriginalCurrent(): void;
  assertMetadataCurrent(task: ManagerTask): "before" | "applied";
  prepareApplied(successor: StoredManagerTask): void;
  nativeDigest: string;
  plan?: ManagerExecutionPlan;
  observations?: ReadonlyMap<string, ManagerAdaptationObservationGuard>;
}

const terminal = new Set(["completed", "failed", "blocked", "cancelled", "recovery_required"]);
const retired = new Set(["complete", "cancelled", "failed", "uncertain"]);
const textDigest = (text: string) => createHash("sha256").update(text).digest("hex");
function queueId(...values: unknown[]): string {
  return `manager:${managerDigest(values)}`;
}
function sameNative(a: ManagerPlacementInspection, b: ManagerPlacementInspection): boolean {
  const key = managerNativeConversationKey(a);
  return (
    (a.placement.hostId === b.placement.hostId && a.placement.agentId === b.placement.agentId) ||
    (key !== undefined && key === managerNativeConversationKey(b))
  );
}

/** Coordinates immutable task envelopes through the sole existing queue. It never runs a provider. */
export class ManagerExecutionController {
  private stopped = false;
  private readonly pending = new Map<string, Promise<void>>();
  private readonly distributing = new Map<string, Promise<void>>();
  private readonly adaptationClaims = new Map<string, AdaptationClaim>();
  private readonly ownedAdmissions = new WeakMap<ManagerAdaptationAdmission, AdaptationClaim>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly running = new Map<string, ManagerRunningExecution>();
  private readonly suspendedMessages = new Map<string, string>();
  private readonly remoteGuards = new Map<string, () => void>();
  // A finished terminal keeps its identity guard but not the 5 s capture age (owner decision).
  private readonly remoteTerminalGuards = new Map<string, () => void>();
  private readonly observations: ManagerExecutionObservations;
  private unsubscribeRemote?: () => void;
  readonly hooks: ManagerQueueHooks;

  constructor(
    private readonly store: ManagerStore,
    private readonly ports: ManagerExecutionPorts,
    private readonly inspect: (
      placement: ManagerPlacementInspection["placement"],
      authority: ManagerAuthority,
    ) => Promise<ManagerPlacementInspection>,
    private readonly validate: (task: ManagerTask, authority: ManagerAuthority) => Promise<void>,
    private readonly resumeApproved: (taskId: string, principalKey: string) => Promise<void>,
  ) {
    this.observations = new ManagerExecutionObservations({
      capture: (stored, authority) => this.captureExecutionObservations(stored, authority),
      read: (record, stored, terminals, authority) => {
        if (!this.ports.remote) throw new ManagerError("MANAGER_UNAVAILABLE");
        return this.ports.remote.read(
          this.remoteObservationInput(record, stored, terminals),
          authority,
        );
      },
      validate: (snapshot, stored, record) => this.validateRemote(snapshot, stored, record),
      install: (observations) => {
        for (const [id, guard] of observations) {
          this.remoteGuards.set(id, guard);
          this.remoteTerminalGuards.set(id, guard);
        }
      },
      currentTerminals: (stored, authority, state) => {
        for (const record of state.records) {
          const guard = this.remoteGuards.get(record.id);
          if (!guard) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
          guard();
        }
        const claim = this.adaptationClaims.get(stored.task.id);
        if (claim?.negative) this.assertNegativeProgressCurrent(claim, claim.negative, authority);
        return this.negativeProducerTerminals(stored);
      },
    });
    this.hooks = {
      authorize: (parentId, tasks, assertCurrent) => this.authorize(parentId, tasks, assertCurrent),
      onTransition: (batch) => this.observed(batch),
      recordExecution: (witness) => this.recordWitness(witness),
      recordFailure: (receipt) => this.recordFailure(receipt),
      associateInitialized: (input) => this.associateInitialized(input),
      prepareDispatchContext: (input, guard) => this.prepareDispatchContext(input, guard),
      executionStarted: (input) => {
        input.assertCurrent();
        this.suspendedMessages.delete(input.agentId);
        this.running.set(input.agentId, input);
      },
      executionFinished: (agentId, messageId) => {
        if (this.running.get(agentId)?.messageId === messageId) this.running.delete(agentId);
      },
    };
  }

  private subscribeRemote(): void {
    if (this.stopped) throw new ManagerError("MANAGER_UNAVAILABLE");
    if (this.unsubscribeRemote || !this.ports.remote) return;
    // Composition may bind the peer assembly after metadata construction, before restore/pumps.
    this.unsubscribeRemote = this.ports.remote.subscribe((event) =>
      this.schedule(event.taskId, event.proposalRevision),
    );
  }

  async validateLimits(proposal: ManagerProposal, authority: ManagerAuthority): Promise<void> {
    if (proposal.limits.reportedCostUsd === null) return;
    const support = await this.ports.getActualLimits?.(proposal, authority);
    authority.assertCurrent();
    if (!support?.reportedCost || !this.ports.readReportedCost)
      throw new ManagerError("MANAGER_UNAVAILABLE");
  }

  private current(authority: ManagerAuthority): void {
    if (this.stopped) throw new ManagerError("MANAGER_UNAVAILABLE");
    authority.signal?.throwIfAborted();
    authority.assertCurrent();
  }

  /** Capture validators, never their results. Every assertion rereads the live owners. */
  private composeAuthority(
    root: ManagerAuthority,
    validators: readonly { assertCurrent(): void }[],
  ): ManagerAuthority {
    const captured = [...validators];
    return {
      ...root,
      assertCurrent: () => {
        this.current(root);
        for (const validator of captured) validator.assertCurrent();
      },
    };
  }

  private generation(task: ManagerTask): number {
    return this.effective(task).execution.generation;
  }
  private effective(task: ManagerTask) {
    const manager = this.store.getManager(task.managerId);
    if (!manager) throw new ManagerError("MANAGER_ACCESS_DENIED");
    return managerEffectiveExecution(requireTask(this.store, task.id, manager.principalKey));
  }
  private steps(task: ManagerTask): ManagerProposal["steps"] {
    return this.effective(task).steps;
  }
  private producerId(task: ManagerTask, stepId: string): string {
    return managerProducerQueueTaskId(
      task.id,
      task.proposal.revision,
      stepId,
      this.generation(task),
    );
  }
  private activeRemote(record: ManagerRemoteRecord, task: ManagerTask): boolean {
    const execution = this.effective(task).execution;
    return (
      record.proposalRevision === task.proposal.revision &&
      record.proposalDigest === task.proposal.digest &&
      (record.execution
        ? managerDigest(record.execution) === managerDigest(execution)
        : execution.generation === 0)
    );
  }
  private active(record: ManagerExecutionRecord, task: ManagerTask): boolean {
    return (
      record.proposalRevision === task.proposal.revision &&
      (record.executionGeneration ?? 0) === this.generation(task)
    );
  }

  private async adaptationAuthority(
    record: ManagerExecutionRecord,
    stored: StoredManagerTask,
    authority: ManagerAuthority,
  ): Promise<ManagerAuthority> {
    if (!stored.executionPlan) return authority;
    if (stored.delegation) return authority;
    if (!this.ports.adaptation) throw new ManagerError("MANAGER_UNAVAILABLE");
    assertManagerAdaptation(stored.approvedEnvelope!, stored.executionPlan);
    const guard = await this.ports.adaptation.validate(
      { task: stored.task, plan: stored.executionPlan },
      authority,
    );
    return {
      ...authority,
      assertCurrent: () => {
        authority.assertCurrent();
        guard.assertCurrent();
        this.store.execution.assertApproved(
          record.taskId,
          record.principal.principalKey,
          record.proposalRevision,
          record.proposalDigest,
          record.principal.authorityKey,
          record.executionGeneration ?? 0,
        );
      },
    };
  }

  private async authority(record: ManagerExecutionRecord) {
    const stored = this.store.execution.assertApproved(
      record.taskId,
      record.principal.principalKey,
      record.proposalRevision,
      record.proposalDigest,
      record.principal.authorityKey,
      record.executionGeneration ?? 0,
    );
    const { identity } = this.store.requireManager(record.managerId, record.principal.principalKey);
    let authority = stored.delegation
      ? await this.delegatedAuthority(stored)
      : await this.ports.restoreAuthority(record.principal, identity, stored.approvedEnvelope!);
    this.current(authority);
    if (
      !authority.durablePrincipal ||
      managerDigest(authority.durablePrincipal) !== managerDigest(record.principal)
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    await this.validate(stored.task, authority);
    const restored = await this.adaptationAuthority(record, stored, authority);
    const rootAuthority = this.composeAuthority(restored, [
      {
        assertCurrent: () => {
          this.store.execution.assertApproved(
            record.taskId,
            record.principal.principalKey,
            record.proposalRevision,
            record.proposalDigest,
            record.principal.authorityKey,
            record.executionGeneration ?? 0,
          );
        },
      },
    ]);
    this.current(rootAuthority);
    const validators = await this.delegatedFrameValidators(record, stored, rootAuthority);
    authority = this.composeAuthority(rootAuthority, validators);
    const dependencyStepIds: string[] = [];
    if (record.role === "producer" && (stored.delegation || this.distributed(stored.task))) {
      const steps = this.steps(stored.task).filter((step) =>
        record.steps.some((queued) => queued.queueTaskId === this.producerId(stored.task, step.id)),
      );
      this.current(authority);
      const dependencies = await this.dependencyGuard(stored, steps, rootAuthority);
      this.current(authority);
      validators.push(dependencies);
      dependencyStepIds.push(...steps.map((step) => step.id));
      authority = this.composeAuthority(rootAuthority, validators);
      this.current(authority);
    }
    this.store.execution.assertApproved(
      record.taskId,
      record.principal.principalKey,
      record.proposalRevision,
      record.proposalDigest,
      record.principal.authorityKey,
      record.executionGeneration ?? 0,
    );
    return { authority, rootAuthority, dependencyStepIds, task: stored.task, identity };
  }

  private async delegatedFrameValidators(
    record: ManagerExecutionRecord,
    stored: StoredManagerTask,
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }[]> {
    const validators: { assertCurrent(): void }[] = [];
    if (record.executionDispatch) {
      if (!stored.delegation || !this.ports.delegated?.validateExecution)
        throw new ManagerError("MANAGER_UNAVAILABLE");
      const frame = await this.ports.delegated.validateExecution(
        stored.delegation,
        record.executionDispatch,
        authority,
      );
      validators.push(frame);
      this.current(this.composeAuthority(authority, validators));
    }
    if (record.reviewDispatch || record.executionReviewDispatch) {
      if (!stored.delegation || !this.ports.delegated)
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      this.current(this.composeAuthority(authority, validators));
      const packet = record.executionReviewDispatch
        ? await this.ports.delegated.validateExecutionReview?.(
            stored.delegation,
            record.executionReviewDispatch,
            authority,
          )
        : await this.ports.delegated.validateReview(
            stored.delegation,
            record.reviewDispatch!,
            authority,
          );
      if (!packet) throw new ManagerError("MANAGER_UNAVAILABLE");
      validators.push(packet);
      this.current(this.composeAuthority(authority, validators));
      const reviewer = record.steps[0]?.inspection;
      if (reviewer && packet.producers.some((producer) => sameNative(producer, reviewer)))
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    }
    return validators;
  }

  private async delegatedAuthority(stored: StoredManagerTask): Promise<ManagerAuthority> {
    if (!stored.delegation || !stored.durablePrincipal || !this.ports.delegated)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    assertManagerDelegation(stored.delegation, this.store.hostId);
    const { identity } = this.store.requireManager(stored.task.managerId, stored.principalKey);
    const authority = await this.ports.delegated.restoreAuthority(
      stored.delegation,
      stored.durablePrincipal,
      identity,
    );
    this.current(authority);
    if (
      authority.origin !== "delegated" ||
      managerDigest(authority.durablePrincipal) !== managerDigest(stored.durablePrincipal)
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    this.ports.delegated.assertCurrent(stored.delegation, authority);
    return authority;
  }

  private async authorize(
    parentId: string,
    contracts: QueuedTaskContract[],
    assertCurrent: () => void,
  ) {
    assertCurrent();
    const record = this.store.execution.byGraph(parentId, contracts);
    if (!record) return null;
    if (
      record.phase === "uncertain" ||
      record.phase === "cancelled" ||
      managerDigest(record.contracts) !== managerDigest(contracts)
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const { authority, rootAuthority, task } = await this.authority(record);
    const stored = requireTask(this.store, task.id, authority.principalKey);
    const delegated = stored.delegation;
    assertCurrent();
    await this.checkCost(task, authority);
    const guard = () => {
      assertCurrent();
      this.current(authority);
      if (delegated) this.ports.delegated!.assertCurrent(delegated, rootAuthority);
      this.store.execution.assertApproved(
        task.id,
        authority.principalKey,
        record.proposalRevision,
        record.proposalDigest,
        record.principal.authorityKey,
        record.executionGeneration ?? 0,
      );
      const deadline = this.deadline(task.id);
      if (deadline !== undefined && Date.now() >= deadline)
        throw new ManagerError("MANAGER_ACCESS_DENIED");
    };
    guard();
    return {
      key: managerDigest([task.id, record.proposalDigest, record.principal]),
      taskId: task.id,
      hostId: this.store.hostId,
      actor:
        record.principal.principalId &&
        !(
          delegated &&
          authority.origin === "delegated" &&
          record.principal.principalId === "local-owner"
        )
          ? { kind: "principal" as const, principalId: record.principal.principalId }
          : { kind: "local-owner" as const },
      maxConcurrentWorkers: task.proposal.limits.maxConcurrentWorkers,
      assertCurrent: guard,
      admitsWorker: (
        agentId: string,
        workspaceId: string | undefined,
        provider: string,
        model: string | null | undefined,
        modeId?: string | null,
        thinkingOptionId?: string | null,
      ) =>
        record.steps.some(
          (step) =>
            step.inspection?.placement.agentId === agentId &&
            step.workspaceId === workspaceId &&
            step.resource.provider === provider &&
            step.resource.model === model &&
            (!step.resource.modeId || step.resource.modeId === modeId) &&
            (!step.resource.thinkingOptionId ||
              step.resource.thinkingOptionId === thinkingOptionId),
        ),
    };
  }

  async dispatch(taskId: string, principalKey: string): Promise<void> {
    this.assertNoAdaptationNativeWork(taskId);
    const record = requireTask(this.store, taskId, principalKey);
    if (!record.task.approved || !record.durablePrincipal)
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    if (retired.has(record.task.state)) return;
    if (record.delegation) throw new ManagerError("MANAGER_ACCESS_DENIED");
    this.subscribeRemote();
    if (
      this.steps(record.task).some((step) => step.hostId !== this.store.hostId) ||
      record.task.proposal.reviewer.hostId !== this.store.hostId
    ) {
      await this.dispatchDistributed(record);
      return;
    }
    const existing = this.store.execution
      .list(taskId)
      .filter((item) => item.role === "producer" && this.active(item, record.task));
    if (existing.length) {
      for (const graph of existing) await this.publish(graph);
      return;
    }
    const { identity } = this.store.requireManager(record.task.managerId, principalKey);
    const authority = await this.ports.restoreAuthority(
      record.durablePrincipal,
      identity,
      record.approvedEnvelope!,
    );
    await this.validate(record.task, authority);
    this.current(authority);
    const inputs: ManagerExecutionReservation[] = [];
    const generation = this.generation(record.task);
    for (const group of managerGraphGroups(this.steps(record.task))) {
      const parentId = await this.chooseParent(group, identity, authority);
      const steps = group.map((step) => ({
        queueTaskId: managerProducerQueueTaskId(
          taskId,
          record.task.proposal.revision,
          step.id,
          generation,
        ),
        specialistId: step.specialistId,
        title: step.title,
        hostId: step.hostId,
        projectId: step.projectId,
        workspaceId: step.workspaceId,
        resource: step.resource,
        objective: step.objective,
        expectedOutputs: step.expectedOutputs,
        completionCriteria: step.completionCriteria,
        dependsOn: step.dependencyIds.map((id) =>
          managerProducerQueueTaskId(taskId, record.task.proposal.revision, id, generation),
        ),
        dependencyFailure: step.dependencyFailure,
        state: "prepared" as const,
      }));
      inputs.push({
        taskId,
        managerId: identity.id,
        principal: record.durablePrincipal,
        proposalRevision: record.task.proposal.revision,
        proposalDigest: record.task.proposal.digest,
        role: "producer",
        resultRevision: record.task.resultRevision,
        executionGeneration: generation,
        execution: this.effective(record.task).execution,
        parentId,
        requestId: queueId(
          taskId,
          record.task.proposal.revision,
          "producer",
          group.map((step) => step.id),
          ...(generation ? ["execution-generation", generation] : []),
        ),
        steps,
      });
    }
    this.current(authority);
    const graphs = this.store.execution.reserveMany(inputs);
    for (const graph of graphs) await this.publish(graph);
  }

  async dispatchDelegated(taskId: string, principalKey: string, stepIds: string[]): Promise<void> {
    const stored = requireTask(this.store, taskId, principalKey);
    if (!stored.delegation || !stored.durablePrincipal || retired.has(stored.task.state))
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const authority = await this.delegatedAuthority(stored);
    await this.validate(stored.task, authority);
    const steps = managerDelegatedProjection(stored.delegation).steps.filter((step) =>
      stepIds.includes(step.id),
    );
    if (steps.length !== stepIds.length) throw new ManagerError("MANAGER_SCOPE_INVALID");
    const dependencies = await this.ports.delegated!.dependencies(
      stored.delegation,
      stepIds,
      authority,
    );
    this.current(authority);
    dependencies.assertCurrent();
    for (const step of steps) {
      dependencies.assertCurrent();
      this.ports.delegated!.assertCurrent(stored.delegation, authority);
      await this.dispatchStep(stored, step, authority);
    }
  }

  async dispatchDelegatedReview(
    taskId: string,
    principalKey: string,
    packet: ManagerPeerReviewDispatch | ManagerPeerExecutionReviewDispatch,
  ): Promise<void> {
    const stored = requireTask(this.store, taskId, principalKey);
    const association = stored.delegation;
    if (
      !association ||
      !this.ports.delegated ||
      !stored.durablePrincipal ||
      packet.association.coreTaskId !== taskId ||
      packet.association.aliasTargetTaskId !== taskId ||
      packet.association.coreProposalRevision !== stored.task.proposal.revision ||
      packet.association.coreProposalDigest !== stored.task.proposal.digest ||
      packet.association.associationRevision !== association.revision ||
      packet.association.operationReservationId !== association.operationReservationId
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    const authority = await this.delegatedAuthority(stored);
    const modern = packet.kind === "execution-review-dispatch";
    const evidence = modern
      ? await this.ports.delegated.validateExecutionReview?.(association, packet, authority)
      : await this.ports.delegated.validateReview(association, packet, authority);
    if (!evidence) throw new ManagerError("MANAGER_UNAVAILABLE");
    evidence.assertCurrent();
    this.current(authority);
    const allocation = packet.sourceTask.proposal.reviewer;
    if (
      allocation.hostId !== this.store.hostId ||
      allocation.projectId !== association.binding.targetProjectId ||
      allocation.workspaceId !== association.binding.targetWorkspaceId
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const { identity } = this.store.requireManager(stored.task.managerId, principalKey);
    const parentId = await this.chooseParent([allocation], identity, authority);
    evidence.assertCurrent();
    this.current(authority);
    const record = this.store.execution.reserve({
      taskId,
      managerId: identity.id,
      principal: stored.durablePrincipal,
      proposalRevision: stored.task.proposal.revision,
      proposalDigest: stored.task.proposal.digest,
      role: "reviewer",
      resultRevision: packet.sourceTask.resultRevision,
      executionGeneration: this.generation(stored.task),
      execution: this.effective(stored.task).execution,
      parentId,
      requestId: packet.attemptId,
      inspectionDigest: packet.inspection.inspectionDigest,
      inspectionReceipt: packet.inspection,
      reviewDispatch: modern ? undefined : packet,
      executionReviewDispatch: modern ? packet : undefined,
      steps: [
        {
          queueTaskId: packet.attemptId,
          specialistId: allocation.specialistId,
          title: allocation.role,
          hostId: allocation.hostId,
          projectId: allocation.projectId,
          workspaceId: allocation.workspaceId,
          resource: allocation.resource,
          objective: packet.objective,
          expectedOutputs: [],
          completionCriteria: allocation.criteria,
          dependsOn: [],
          dependencyFailure: "block",
          state: "prepared",
        },
      ],
    });
    await this.publish(record);
  }

  async resumeDelegated(
    taskId: string,
    principalKey: string,
    stepIds: string[],
    operation: ManagerResumeOperation,
    packet?: ManagerPeerExecutionDispatch | ManagerPeerExecutionReviewDispatch,
  ): Promise<void> {
    const attemptId = operation.attemptId;
    const stored = requireTask(this.store, taskId, principalKey);
    if (
      !stored.delegation ||
      !this.ports.delegated ||
      !stored.task.approved ||
      retired.has(stored.task.state)
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const ids = stepIds.map((id) =>
      managerProducerQueueTaskId(
        taskId,
        stored.task.proposal.revision,
        id,
        this.generation(stored.task),
      ),
    );
    const graphs = this.store.execution
      .list(taskId)
      .filter(
        (graph) =>
          this.active(graph, stored.task) &&
          (attemptId
            ? graph.role === "reviewer" && graph.requestId === attemptId
            : graph.role === "producer" &&
              graph.steps.some((step) => ids.includes(step.queueTaskId))),
      );
    if (
      !graphs.length ||
      (!attemptId &&
        !ids.every((id) =>
          graphs.some((graph) => graph.steps.some((step) => step.queueTaskId === id)),
        ))
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    for (const graph of graphs) {
      if (
        packet &&
        managerDigest(graph.executionDispatch ?? graph.executionReviewDispatch) !==
          managerDigest(packet)
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      await this.resumeGraph(graph, operation);
    }
  }

  async dispatchDelegatedExecution(
    stored: StoredManagerTask,
    packet: ManagerPeerExecutionDispatch,
  ): Promise<void> {
    if (
      !stored.delegation ||
      !this.ports.delegated?.validateExecution ||
      !this.ports.delegated.executionDependencies
    )
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const authority = await this.delegatedAuthority(stored);
    const current = await this.ports.delegated.validateExecution(
      stored.delegation,
      packet,
      authority,
    );
    const steps = managerDelegatedProjection(stored.delegation).steps.filter((step) =>
      packet.stepIds.includes(step.id),
    );
    if (steps.length !== packet.stepIds.length) throw new ManagerError("MANAGER_SCOPE_INVALID");
    const dependencies = await this.ports.delegated.executionDependencies(
      stored.delegation,
      packet.stepIds,
      packet.dependencies,
      authority,
    );
    const guarded = {
      ...authority,
      assertCurrent: () => {
        this.current(authority);
        current.assertCurrent();
        dependencies.assertCurrent();
        const latest = requireTask(this.store, stored.task.id, authority.principalKey);
        if (
          managerDigest(managerEffectiveExecution(latest).execution) !==
          managerDigest(packet.execution)
        )
          throw new ManagerError("MANAGER_RESULT_STALE");
      },
    };
    const selected = new Set(steps.map((step) => step.id));
    const groups = managerGraphGroups(
      steps.map((step) =>
        Object.assign({}, step, {
          dependencyIds: step.dependencyIds.filter((id) => selected.has(id)),
        }),
      ),
    );
    const { identity } = this.store.requireManager(stored.task.managerId, stored.principalKey);
    const reservations: ManagerExecutionReservation[] = [];
    for (const group of groups) {
      const parentId = await this.chooseParent(group, identity, guarded);
      guarded.assertCurrent();
      reservations.push({
        taskId: stored.task.id,
        managerId: stored.task.managerId,
        principal: stored.durablePrincipal!,
        proposalRevision: stored.task.proposal.revision,
        proposalDigest: stored.task.proposal.digest,
        role: "producer",
        resultRevision: stored.task.resultRevision,
        executionGeneration: this.generation(stored.task),
        execution: packet.execution,
        executionDispatch: packet,
        parentId,
        requestId: queueId(
          stored.task.id,
          stored.task.proposal.revision,
          "producer",
          group.map((step) => step.id),
          ...(this.generation(stored.task)
            ? ["execution-generation", this.generation(stored.task)]
            : []),
        ),
        steps: group.map((step) => ({
          queueTaskId: this.producerId(stored.task, step.id),
          specialistId: step.specialistId,
          title: step.title,
          hostId: step.hostId,
          projectId: step.projectId,
          workspaceId: step.workspaceId,
          resource: step.resource,
          objective: step.objective,
          expectedOutputs: step.expectedOutputs,
          completionCriteria: step.completionCriteria,
          dependsOn: step.dependencyIds.map((id) => this.producerId(stored.task, id)),
          dependencyFailure: step.dependencyFailure,
          state: "prepared",
        })),
      });
    }
    guarded.assertCurrent();
    for (const graph of this.store.execution.reserveMany(reservations)) await this.publish(graph);
  }

  private async resumeGraph(
    graph: ManagerExecutionRecord,
    operation: ManagerResumeOperation,
  ): Promise<void> {
    const { authority, task } = await this.authority(graph);
    this.current(authority);
    await this.checkCost(task, authority);
    const stored = requireTask(this.store, task.id, authority.principalKey);
    const batch = this.ports.queue.store.get(graph.parentId, graph.requestId);
    if (!batch) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const receipt = this.store.suspensions.available(graph, stored, batch);
    if (!receipt) {
      if (this.store.suspensions.wasResumed(graph, stored, batch, operation)) return;
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    }
    const guard = () => {
      this.current(authority);
      this.store.execution.assertApproved(
        task.id,
        authority.principalKey,
        graph.proposalRevision,
        graph.proposalDigest,
        graph.principal.authorityKey,
        graph.executionGeneration ?? 0,
      );
      this.ports.delegated!.assertCurrent(stored.delegation!, authority);
      const deadline = this.deadline(task.id);
      if (deadline !== undefined && Date.now() >= deadline)
        throw new ManagerError("MANAGER_ACCESS_DENIED");
    };
    this.store.suspensions.begin(receipt.id, graph, stored, batch, guard, operation);
    try {
      await this.ports.queue.resumeSuspendedWaiting({
        parentId: graph.parentId,
        requestId: graph.requestId,
        revision: batch.revision,
        rows: receipt.rows,
        assertCurrent: guard,
        onResumed: (resumed) => this.store.suspensions.finish(receipt.id, resumed, guard),
      });
      guard();
    } catch (error) {
      this.store.suspensions.uncertain(receipt.id);
      throw error;
    }
  }

  wasDelegatedOperationResumed(
    stored: StoredManagerTask,
    operation: ManagerResumeOperation,
  ): boolean {
    const ids = operation.stepIds.map((id) =>
      managerProducerQueueTaskId(
        stored.task.id,
        stored.task.proposal.revision,
        id,
        this.generation(stored.task),
      ),
    );
    const graphs = this.store.execution
      .list(stored.task.id)
      .filter(
        (graph) =>
          this.active(graph, stored.task) &&
          (operation.role === "reviewer"
            ? graph.role === "reviewer" && graph.requestId === operation.attemptId
            : graph.role === "producer" &&
              graph.steps.some((step) => ids.includes(step.queueTaskId))),
      );
    if (
      !graphs.length ||
      (operation.role === "producer" &&
        !ids.every((id) =>
          graphs.some((graph) => graph.steps.some((step) => step.queueTaskId === id)),
        ))
    )
      return false;
    return graphs.every((graph) => {
      const batch = this.ports.queue.store.get(graph.parentId, graph.requestId);
      return batch && this.store.suspensions.wasResumed(graph, stored, batch, operation);
    });
  }

  private async dispatchStep(
    stored: StoredManagerTask,
    step: ManagerProposal["steps"][number],
    authority: ManagerAuthority,
    packet?: ManagerPeerExecutionDispatch,
  ): Promise<void> {
    const { identity } = this.store.requireManager(stored.task.managerId, authority.principalKey);
    if (step.hostId !== this.store.hostId) throw new ManagerError("MANAGER_SCOPE_INVALID");
    const parentId = await this.chooseParent([step], identity, authority);
    this.current(authority);
    const record = this.store.execution.reserve({
      taskId: stored.task.id,
      managerId: identity.id,
      principal: stored.durablePrincipal!,
      proposalRevision: stored.task.proposal.revision,
      proposalDigest: stored.task.proposal.digest,
      role: "producer",
      resultRevision: stored.task.resultRevision,
      executionGeneration: this.generation(stored.task),
      execution: this.effective(stored.task).execution,
      executionDispatch: packet,
      parentId,
      requestId: queueId(
        stored.task.id,
        stored.task.proposal.revision,
        "producer",
        [step.id],
        ...(this.generation(stored.task)
          ? ["execution-generation", this.generation(stored.task)]
          : []),
      ),
      steps: [
        {
          queueTaskId: this.producerId(stored.task, step.id),
          specialistId: step.specialistId,
          title: step.title,
          hostId: step.hostId,
          projectId: step.projectId,
          workspaceId: step.workspaceId,
          resource: step.resource,
          objective: step.objective,
          expectedOutputs: step.expectedOutputs,
          completionCriteria: step.completionCriteria,
          // All original dependencies were proved through actual queue/peer receipts before this independent batch.
          dependsOn: [],
          dependencyFailure: step.dependencyFailure,
          state: "prepared",
        },
      ],
    });
    await this.publish(record);
  }

  delegatedSnapshot(stored: StoredManagerTask): ManagerRemoteSnapshot {
    const delegated = stored.delegation;
    if (!delegated) throw new ManagerError("MANAGER_ACCESS_DENIED");
    const task = stored.task;
    const records = this.store.execution
      .list(task.id)
      .filter((record) => this.active(record, task));
    const states: Record<string, ManagerTask["state"]> = {
      completed: "ready",
      running: "working",
      failed: "failed",
      blocked: "failed",
      cancelled: "cancelled",
      recovery_required: "uncertain",
    };
    const reviewer = records
      .filter(
        (record) =>
          record.role === "reviewer" && (record.reviewDispatch || record.executionReviewDispatch),
      )
      .sort((a, b) => b.resultRevision - a.resultRevision)[0];
    const reviewerQueued =
      reviewer && this.ports.queue.store.get(reviewer.parentId, reviewer.requestId)?.tasks[0];
    const reviewerWitness = reviewerQueued?.messageId
      ? (this.store.getExecutionWitness(
          reviewerQueued.id,
          reviewerQueued.messageId,
          stored.principalKey,
        ) ?? undefined)
      : undefined;
    const resumable = records.flatMap((graph) => {
      const batch = this.ports.queue.store.get(graph.parentId, graph.requestId);
      const receipt = batch ? this.store.suspensions.available(graph, stored, batch) : null;
      return receipt ? [receipt] : [];
    });
    return {
      binding: delegated.binding,
      association: {
        aliasTargetTaskId: delegated.binding.targetTaskId,
        coreTaskId: task.id,
        coreProposalRevision: task.proposal.revision,
        coreProposalDigest: task.proposal.digest,
        sourceTaskId: delegated.binding.sourceTaskId,
        sourceProposalRevision: delegated.binding.proposalRevision,
        sourceProposalDigest: delegated.binding.proposalDigest,
        sourceEnvelopeDigest: delegated.binding.envelopeDigest,
        associationRevision: delegated.revision,
        operationReservationId: delegated.operationReservationId,
      },
      taskRevision: task.revision,
      resultRevision: task.resultRevision,
      execution: this.effective(task).execution,
      runningDeadline: this.deadline(task.id),
      steps: managerDelegatedProjection(delegated).steps.map((step) => {
        const id = this.producerId(task, step.id);
        const graph = records.find(
          (record) =>
            record.role === "producer" && record.steps.some((item) => item.queueTaskId === id),
        );
        const execution = graph?.steps.find((item) => item.queueTaskId === id);
        const queued =
          graph &&
          this.ports.queue.store
            .get(graph.parentId, graph.requestId)
            ?.tasks.find((item) => item.id === id);
        const witness = queued?.messageId
          ? (this.store.getExecutionWitness(id, queued.messageId, stored.principalKey) ?? undefined)
          : undefined;
        return {
          stepId: step.id,
          state:
            graph?.phase === "uncertain" ? "uncertain" : (states[queued?.phase ?? ""] ?? "queued"),
          queueTaskId: graph ? id : undefined,
          messageId: queued?.messageId,
          inspection: execution?.inspection,
          witness,
          terminal: this.getProducerTerminal(task, step.id),
        };
      }),
      deliverables: task.deliverables,
      reviewer: reviewer?.steps[0]?.inspection,
      reviewerWitness,
      resumableStepIds: managerDelegatedProjection(delegated)
        .steps.filter((step) =>
          resumable.some(
            (receipt) =>
              receipt.role === "producer" &&
              receipt.rows.some(
                (row) =>
                  row.contract.id ===
                  managerProducerQueueTaskId(
                    task.id,
                    task.proposal.revision,
                    step.id,
                    this.generation(task),
                  ),
              ),
          ),
        )
        .map((step) => step.id),
      resumableReviewAttemptId:
        reviewer && resumable.some((receipt) => receipt.graphId === reviewer.id)
          ? reviewer.requestId
          : undefined,
    };
  }

  private distributed(task: ManagerTask): boolean {
    return (
      this.steps(task).some((step) => step.hostId !== this.store.hostId) ||
      task.proposal.reviewer.hostId !== this.store.hostId
    );
  }

  private async sourceAuthority(stored: StoredManagerTask): Promise<ManagerAuthority> {
    if (!stored.durablePrincipal || stored.delegation || !stored.approvedEnvelope)
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const { identity } = this.store.requireManager(stored.task.managerId, stored.principalKey);
    const authority = await this.ports.restoreAuthority(
      stored.durablePrincipal,
      identity,
      stored.approvedEnvelope,
    );
    this.current(authority);
    if (managerDigest(authority.durablePrincipal) !== managerDigest(stored.durablePrincipal))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    await this.validate(stored.task, authority);
    this.current(authority);
    return authority;
  }

  private stepReceipt(
    task: ManagerTask,
    stepId: string,
  ): ManagerRemoteInput["dependencies"][number] | undefined {
    const step = this.steps(task).find((item) => item.id === stepId);
    if (!step) throw new ManagerError("MANAGER_SCOPE_INVALID");
    if (step.hostId === this.store.hostId) return this.localReceipt(task, stepId);
    const record = this.store.remote
      .list(task.id)
      .find(
        (item) =>
          item.role === "producer" &&
          this.activeRemote(item, task) &&
          item.stepIds.includes(stepId),
      );
    const row = record?.snapshot?.steps.find((item) => item.stepId === stepId);
    if (
      record?.phase !== "published" ||
      row?.state !== "ready" ||
      !row.witness ||
      !row.inspection?.conversation
    )
      return;
    // A finished producer's receipt is bound by its witness; like other finished terminals it
    // keeps the identity guard but not the capture age.
    const guard = this.remoteTerminalGuards.get(record.id) ?? this.remoteGuards.get(record.id);
    if (!guard) return;
    guard();
    return { stepId, inspection: row.inspection, witness: row.witness };
  }

  private localReceipt(
    task: ManagerTask,
    stepId: string,
  ): ManagerRemoteInput["dependencies"][number] | undefined {
    const id = managerProducerQueueTaskId(
      task.id,
      task.proposal.revision,
      stepId,
      this.generation(task),
    );
    const record = this.store.execution
      .list(task.id)
      .find(
        (item) =>
          item.role === "producer" &&
          this.active(item, task) &&
          item.steps.some((queued) => queued.queueTaskId === id),
      );
    if (!record || record.phase !== "published") return;
    const queued = this.ports.queue.store
      .get(record.parentId, record.requestId)
      ?.tasks.find((item) => item.id === id);
    const witness = queued?.messageId
      ? this.store.getExecutionWitness(id, queued.messageId, record.principal.principalKey)
      : null;
    const inspection = record.steps.find((item) => item.queueTaskId === id)?.inspection;
    if (queued?.phase !== "completed" || !witness || !inspection?.conversation) return;
    return { stepId, inspection, witness };
  }

  getCompletedProducerReceipt(
    task: ManagerTask,
    stepId: string,
  ): ManagerRemoteInput["dependencies"][number] | undefined {
    const step = this.steps(task).find((candidate) => candidate.id === stepId);
    if (!step) throw new ManagerError("MANAGER_SCOPE_INVALID");
    const receipt = this.stepReceipt(task, stepId);
    if (receipt && receipt.witness.objectiveDigest !== textDigest(step.objective))
      throw new ManagerError("MANAGER_RESULT_STALE");
    return receipt;
  }

  getFailedProducerReceipt(
    task: ManagerTask,
    stepId: string,
  ): ManagerFailedProducerReceipt | undefined {
    const step = this.steps(task).find((candidate) => candidate.id === stepId);
    if (!step || step.hostId !== this.store.hostId) throw new ManagerError("MANAGER_SCOPE_INVALID");
    const id = managerProducerQueueTaskId(
      task.id,
      task.proposal.revision,
      stepId,
      this.generation(task),
    );
    const record = this.store.execution
      .list(task.id)
      .find(
        (graph) =>
          graph.role === "producer" &&
          this.active(graph, task) &&
          graph.steps.some((item) => item.queueTaskId === id),
      );
    if (!record || record.phase !== "published") return;
    const queued = this.ports.queue.store
      .get(record.parentId, record.requestId)
      ?.tasks.find((item) => item.id === id);
    if (queued?.phase !== "failed" || queued.reason !== "dispatch_failed" || !queued.messageId)
      return;
    const receipt = this.store.execution.getExecutionFailureReceipt(
      id,
      queued.messageId,
      record.principal.principalKey,
    );
    const inspection = record.steps.find((item) => item.queueTaskId === id)?.inspection;
    if (!receipt || !inspection?.conversation) return;
    if (
      receipt.agentId !== queued.agentId ||
      receipt.objectiveDigest !== textDigest(step.objective) ||
      managerDigest(receipt.conversation) !== managerDigest(inspection.conversation)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    return { stepId, inspection, receipt };
  }

  private dependencyReceipts(
    task: ManagerTask,
    steps: ManagerProposal["steps"],
  ): ManagerRemoteInput["dependencies"] {
    const ids = [...new Set(steps.flatMap((step) => step.dependencyIds))];
    return ids.map((id) => {
      const receipt = this.stepReceipt(task, id);
      if (!receipt) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      return receipt;
    });
  }

  /** Actual terminal ownership, independent of the Source global task ID. Failure is never success. */
  getProducerTerminal(task: ManagerTask, stepId: string): ManagerPeerTerminal | undefined {
    const effective = this.effective(task);
    const step = effective.steps.find((candidate) => candidate.id === stepId);
    if (!step) throw new ManagerError("MANAGER_SCOPE_INVALID");
    if (step.hostId === this.store.hostId) return this.localTerminal(task, step, effective);
    return this.remoteTerminal(task, step, effective);
  }

  /** Native status observations only; it never joins a pending native dispatch or changes a journal. */
  async readExecutionObservations(
    task: ManagerTask,
    authority: ManagerAuthority,
    previous?: ManagerExecutionObservationCapture,
  ): Promise<ManagerExecutionObservationCapture> {
    this.current(authority);
    const stored = requireTask(this.store, task.id, authority.principalKey);
    if (managerDigest(stored.task) !== managerDigest(task))
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    return this.observations.read(stored, authority, previous);
  }

  private captureExecutionObservations(stored: StoredManagerTask, authority: ManagerAuthority) {
    const claim = this.adaptationClaims.get(stored.task.id);
    const digest = managerDigest(stored);
    const originalManager = this.store.requireManager(
      stored.task.managerId,
      stored.principalKey,
    ).identity;
    const placement = (identity: ManagerIdentity) => [
      identity.id,
      identity.hostId,
      identity.scope,
      identity.agentId,
      identity.workspaceId,
    ];
    const scopeDigest = managerDigest(placement(originalManager));
    const current = () => {
      this.current(authority);
      const { identity } = this.store.requireManager(stored.task.managerId, stored.principalKey);
      authority.assertScope(identity.scope);
      if (managerDigest(placement(identity)) !== scopeDigest)
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      if (
        !stored.durablePrincipal ||
        authority.principalKey !== stored.principalKey ||
        managerDigest(authority.durablePrincipal) !== managerDigest(stored.durablePrincipal)
      )
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      if (
        stored.delegation ||
        ["cancelled", "failed", "uncertain"].includes(stored.task.state) ||
        managerDigest(requireTask(this.store, stored.task.id, stored.principalKey)) !== digest
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      managerEffectiveExecution(stored);
      this.assertObservationClaim(stored, claim);
      const state = this.executionObservationState(stored, claim);
      if (
        claim?.negative &&
        managerDigest(state.producerTerminals) !== claim.negative.producerDigest
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      return state;
    };
    return this.observations.capture(stored, current(), originalManager.scope, current);
  }

  private assertObservationClaim(stored: StoredManagerTask, claim?: AdaptationClaim): void {
    if (this.adaptationClaims.get(stored.task.id) !== claim)
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    if (!claim) return;
    if (!claim.negative || this.pending.get(claim.taskId) !== claim.job)
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    claim.assertOriginalCurrent();
    this.assertReadOnlyAdaptationTail(stored);
    if (
      this.store.execution
        .listOutcomeAttempts(stored.task.id, stored.principalKey)
        .some((attempt) => ["dispatching", "uncertain"].includes(attempt.state))
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    if (
      managerDigest(stored) !== claim.negative.storedDigest ||
      negativeReviewOwnerDigest(this.negativeReviewOwner(stored)) !== claim.negative.ownerDigest
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
  }

  private executionObservationState(
    stored: StoredManagerTask,
    claim?: AdaptationClaim,
  ): ManagerExecutionObservationState {
    const task = stored.task;
    const effective = managerEffectiveExecution(stored);
    const all = this.store.remote.list(task.id).filter((record) => this.activeRemote(record, task));
    for (const record of all.filter((entry) => entry.role === "reviewer" && !entry.planOnly)) {
      // Ordinary preparation may own a reserved reviewer, never an unknown accepted turn.
      if (
        record.phase !== "reserved" &&
        (record.phase !== "published" || !record.snapshot?.reviewerWitness)
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    }
    const selected = all.filter(
      (record) =>
        record.role === "producer" ||
        record.planOnly ||
        (claim?.negative?.owner.kind === "remote" && record.id === claim.negative.owner.record.id),
    );
    for (const record of selected) {
      if (managerDigest(record.principal) !== managerDigest(stored.durablePrincipal))
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      if (record.phase !== "published" || !record.snapshot)
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      this.validateRemote(record.snapshot, stored, record);
    }
    const records = [
      ...selected.filter((record) => record.planOnly),
      ...this.orderedRemoteRecords(task).filter((record) =>
        selected.some((item) => item.id === record.id),
      ),
    ];
    if (records.length !== selected.length) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const localEvidence = this.localObservationEvidence(stored, claim);
    const producerTerminals = effective.steps.map((step) => {
      if (step.hostId === this.store.hostId) {
        const entry = this.localTerminal(task, step, effective);
        if (!entry) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
        return entry;
      }
      const owners = records.filter(
        (record) =>
          !record.planOnly && record.role === "producer" && record.stepIds.includes(step.id),
      );
      if (owners.length !== 1) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      const entry = this.remoteTerminalEvidence(owners[0], step, effective);
      if (!entry) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      return entry;
    });
    return { records, producerTerminals, localEvidence };
  }

  private localObservationEvidence(stored: StoredManagerTask, claim?: AdaptationClaim): unknown {
    return this.store.execution
      .list(stored.task.id)
      .filter(
        (record) =>
          this.active(record, stored.task) &&
          (record.role === "producer" ||
            (claim?.negative?.owner.kind === "local" &&
              record.id === claim.negative.owner.record.id)),
      )
      .map((record) => {
        if (
          record.phase !== "published" ||
          managerDigest(record.principal) !== managerDigest(stored.durablePrincipal)
        )
          throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
        const batch = this.ports.queue.store.get(record.parentId, record.requestId);
        if (!batch || batch.tasks.length !== record.steps.length)
          throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
        const receipts = batch.tasks.map((row) => {
          const contract = record.contracts?.find((item) => item.id === row.id);
          if (
            !contract ||
            managerDigest(QueuedTaskContractSchema.parse(row)) !== managerDigest(contract)
          )
            throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
          this.assertAdaptationTerminalRow(stored, record, row);
          if (!row.messageId) return null;
          return row.phase === "completed"
            ? this.store.getExecutionWitness(row.id, row.messageId, stored.principalKey)
            : this.store.getExecutionFailureReceipt(row.id, row.messageId, stored.principalKey);
        });
        return { record, batch, receipts };
      });
  }

  private localTerminal(
    task: ManagerTask,
    step: ManagerProposal["steps"][number],
    effective: ManagerEffectiveExecution,
  ) {
    const stepId = step.id;
    const completed = this.localReceipt(task, stepId);
    const failed = completed ? undefined : this.getFailedProducerReceipt(task, stepId);
    const native = completed?.witness ?? failed?.receipt;
    const inspection = completed?.inspection ?? failed?.inspection;
    if (!native || !inspection) return;
    return this.assertTerminal(
      ManagerPeerTerminalSchema.parse({
        stepId,
        execution: effective.execution,
        owner: {
          coreTaskId: task.id,
          proposalRevision: task.proposal.revision,
          proposalDigest: task.proposal.digest,
          executionGeneration: effective.execution.generation,
        },
        placement: inspection.placement,
        terminal: completed
          ? { kind: "completed", witness: completed.witness }
          : { kind: "failed", receipt: failed!.receipt },
      }),
      step,
      effective,
    );
  }

  private remoteTerminal(
    task: ManagerTask,
    step: ManagerProposal["steps"][number],
    effective: ManagerEffectiveExecution,
  ) {
    const stepId = step.id;
    const record = this.store.remote
      .list(task.id)
      .find(
        (candidate) =>
          candidate.role === "producer" &&
          this.activeRemote(candidate, task) &&
          candidate.stepIds.includes(stepId),
      );
    const row = record?.snapshot?.steps.find((candidate) => candidate.stepId === stepId);
    if (record?.phase !== "published" || !row || !["ready", "failed"].includes(row.state)) return;
    const guard = this.remoteTerminalGuards.get(record.id) ?? this.remoteGuards.get(record.id);
    if (!guard || !row.inspection?.conversation) return;
    guard();
    const result = this.remoteTerminalEvidence(record, step, effective);
    if (!result) return;
    guard();
    return result;
  }

  /** Stored comparison evidence only; callers must obtain a genuine fresh remote observation. */
  private remoteTerminalEvidence(
    record: ManagerRemoteRecord,
    step: ManagerProposal["steps"][number],
    effective: ManagerEffectiveExecution,
  ): ManagerPeerTerminal | undefined {
    const row = record.snapshot?.steps.find((candidate) => candidate.stepId === step.id);
    if (
      record.phase !== "published" ||
      !row ||
      !["ready", "failed"].includes(row.state) ||
      !row.inspection?.conversation
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const association = record.snapshot!.association;
    const entry = row.terminal ?? this.legacyRemoteTerminal(record.snapshot!, row, effective);
    if (!entry) return;
    if (
      managerDigest([
        entry.owner.coreTaskId,
        entry.owner.proposalRevision,
        entry.owner.proposalDigest,
        entry.placement,
      ]) !==
      managerDigest([
        association.coreTaskId,
        association.coreProposalRevision,
        association.coreProposalDigest,
        row.inspection.placement,
      ])
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    const result = this.assertTerminal(entry, step, effective);
    const native =
      result.terminal.kind === "completed" ? result.terminal.witness : result.terminal.receipt;
    if (
      native.messageId !== row.messageId ||
      native.queueTaskId !== row.queueTaskId ||
      managerDigest(native.conversation) !== managerDigest(row.inspection.conversation) ||
      (result.terminal.kind === "completed") !== (row.state === "ready")
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    return result;
  }

  private legacyRemoteTerminal(
    snapshot: ManagerRemoteSnapshot,
    row: ManagerRemoteSnapshot["steps"][number],
    effective: ManagerEffectiveExecution,
  ): ManagerPeerTerminal | undefined {
    if (
      effective.execution.generation !== 0 ||
      row.state !== "ready" ||
      !row.witness ||
      !row.inspection
    )
      return;
    const association = snapshot.association;
    return {
      stepId: row.stepId,
      execution: effective.execution,
      owner: {
        coreTaskId: association.coreTaskId,
        proposalRevision: association.coreProposalRevision,
        proposalDigest: association.coreProposalDigest,
        executionGeneration: 0,
      },
      placement: row.inspection.placement,
      terminal: { kind: "completed", witness: row.witness },
    };
  }

  private assertTerminal(
    entry: ManagerPeerTerminal,
    step: ManagerProposal["steps"][number],
    effective: ManagerEffectiveExecution,
  ): ManagerPeerTerminal {
    const value = ManagerPeerTerminalSchema.parse(entry);
    assertManagerPeerTerminal(value, {
      proposal: effective.approvedEnvelope,
      generation: effective.execution.generation,
      plan: effective.plan,
    });
    const native =
      value.terminal.kind === "completed" ? value.terminal.witness : value.terminal.receipt;
    if (
      value.stepId !== step.id ||
      managerDigest(value.execution) !== managerDigest(effective.execution) ||
      native.queueTaskId !==
        managerProducerQueueTaskId(
          value.owner.coreTaskId,
          value.owner.proposalRevision,
          step.id,
          value.owner.executionGeneration,
        ) ||
      native.agentId !== value.placement.agentId ||
      native.hostId !== value.placement.hostId ||
      native.objectiveDigest !== textDigest(step.objective) ||
      managerDigest([
        value.placement.hostId,
        value.placement.projectId,
        value.placement.workspaceId,
      ]) !== managerDigest([step.hostId, step.projectId, step.workspaceId]) ||
      native.conversation.provider !== step.resource.provider
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    return value;
  }

  private dependencyTerminals(
    task: ManagerTask,
    steps: ManagerProposal["steps"],
  ): ManagerPeerTerminal[] {
    return [...new Set(steps.flatMap((step) => step.dependencyIds))].map((id) => {
      const entry = this.getProducerTerminal(task, id);
      if (!entry) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      const consumers = steps.filter((step) => step.dependencyIds.includes(id));
      if (
        entry.terminal.kind === "failed" &&
        consumers.some(
          (step) =>
            step.dependencyFailure !== "continue" ||
            task.proposal.steps.find((original) => original.id === step.id)?.dependencyFailure !==
              "continue",
        )
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      return entry;
    });
  }

  private failureCanContinue(task: ManagerTask, stepId: string): boolean {
    const consumers = this.steps(task).filter((step) => step.dependencyIds.includes(stepId));
    return (
      consumers.length > 0 &&
      consumers.every(
        (step) =>
          step.dependencyFailure === "continue" &&
          task.proposal.steps.find((original) => original.id === step.id)?.dependencyFailure ===
            "continue",
      )
    );
  }

  private async dependencyGuard(
    stored: StoredManagerTask,
    steps: ManagerProposal["steps"],
    authority: ManagerAuthority,
  ) {
    const effective = managerEffectiveExecution(stored);
    const graphPacket = stored.delegation
      ? this.store.execution
          .list(stored.task.id)
          .find(
            (record) =>
              this.active(record, stored.task) &&
              record.executionDispatch &&
              steps.some((step) =>
                record.steps.some(
                  (queued) => queued.queueTaskId === this.producerId(stored.task, step.id),
                ),
              ),
          )?.executionDispatch
      : undefined;
    const ids = new Set(
      steps
        .flatMap((step) => step.dependencyIds)
        .filter((id) => !steps.some((step) => step.id === id)),
    );
    const entries = stored.delegation
      ? [
          ...(graphPacket?.dependencies ?? []).filter((entry) => ids.has(entry.stepId)),
          ...[...ids]
            .filter((id) => !graphPacket?.dependencies.some((entry) => entry.stepId === id))
            .flatMap((id) => {
              const predecessor = effective.steps.find((candidate) => candidate.id === id);
              if (predecessor?.hostId !== this.store.hostId) return [];
              const receipt = this.getProducerTerminal(stored.task, id);
              return receipt ? [receipt] : [];
            }),
        ]
      : this.dependencyTerminals(stored.task, steps);
    const modern =
      effective.execution.generation > 0 ||
      entries.some((entry) => entry.terminal.kind === "failed");
    if (stored.delegation && modern) {
      if (!graphPacket || !this.ports.delegated?.executionDependencies)
        throw new ManagerError("MANAGER_UNAVAILABLE");
      return this.ports.delegated.executionDependencies(
        stored.delegation,
        steps.map((step) => step.id),
        entries,
        authority,
      );
    }
    if (modern) {
      if (!this.ports.executionDependencies) throw new ManagerError("MANAGER_UNAVAILABLE");
      return this.ports.executionDependencies(
        {
          task: stored.task,
          execution: effective.execution,
          plan: effective.plan,
          stepIds: steps.map((step) => step.id),
          producerTerminals: entries,
        },
        authority,
      );
    }
    if (stored.delegation)
      return this.ports.delegated!.dependencies(
        stored.delegation,
        steps.map((step) => step.id),
        authority,
      );
    if (!this.ports.dependencies) throw new ManagerError("MANAGER_UNAVAILABLE");
    return this.ports.dependencies(
      {
        task: stored.task,
        stepIds: steps.map((step) => step.id),
        dependencies: this.dependencyReceipts(stored.task, steps),
      },
      authority,
    );
  }

  private remoteInput(record: ManagerRemoteRecord, stored: StoredManagerTask): ManagerRemoteInput {
    const effective = managerEffectiveExecution(stored);
    const steps = effective.steps.filter((step) => record.stepIds.includes(step.id));
    const terminals =
      record.role === "producer"
        ? this.dependencyTerminals(stored.task, steps)
        : effective.steps.map((step) => {
            const receipt = this.getProducerTerminal(stored.task, step.id);
            if (!receipt) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
            return receipt;
          });
    return this.remoteObservationInput(record, stored, terminals);
  }

  private remoteObservationInput(
    record: ManagerRemoteRecord,
    stored: StoredManagerTask,
    frozenTerminals: readonly ManagerPeerTerminal[],
  ): ManagerRemoteInput {
    const { identity } = this.store.requireManager(stored.task.managerId, stored.principalKey);
    const effective = managerEffectiveExecution(stored);
    const ids = new Set(
      record.role === "producer"
        ? effective.steps
            .filter((step) => record.stepIds.includes(step.id))
            .flatMap((step) => step.dependencyIds)
        : effective.steps.map((step) => step.id),
    );
    const terminals = frozenTerminals.filter((entry) => ids.has(entry.stepId));
    if (terminals.length !== ids.size) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    return {
      task: stored.task,
      manager: identity,
      principal: record.principal,
      hostId: record.hostId,
      projectId: record.projectId,
      workspaceId: record.workspaceId,
      stepIds: record.stepIds,
      requestId: record.requestId,
      recordId: record.id,
      execution: effective.execution,
      plan: effective.plan,
      producerTerminals: terminals,
      dependencies: terminals.flatMap((entry) =>
        entry.terminal.kind === "completed"
          ? [
              {
                stepId: entry.stepId,
                inspection: {
                  placement: entry.placement,
                  availability: "available" as const,
                  conversation: entry.terminal.witness.conversation,
                },
                witness: entry.terminal.witness,
              },
            ]
          : [],
      ),
    };
  }

  private validateRemote(
    snapshot: ManagerRemoteSnapshot,
    stored: StoredManagerTask,
    record: ManagerRemoteRecord,
  ): void {
    const binding = snapshot.binding;
    const { id, managerId, request, outcome, proposal, approved } = stored.task;
    const effective = managerEffectiveExecution(stored);
    if (
      (snapshot.execution &&
        managerDigest(snapshot.execution) !== managerDigest(effective.execution)) ||
      (!snapshot.execution && effective.execution.generation !== 0)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    if (
      !approved ||
      binding.envelopeDigest !==
        managerPeerEnvelopeDigest({
          version: 1,
          sourceHostId: this.store.hostId,
          sourcePin: binding.sourcePin,
          targetHostId: record.hostId,
          targetPin: binding.targetPin,
          targetProjectId: record.projectId,
          targetWorkspaceId: record.workspaceId,
          task: { id, managerId, request, outcome, proposal, approved },
        })
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    for (const row of snapshot.steps) {
      const step = effective.steps.find(
        (candidate) =>
          candidate.id === row.stepId &&
          candidate.hostId === record.hostId &&
          candidate.projectId === record.projectId &&
          candidate.workspaceId === record.workspaceId,
      );
      if (!step) throw new ManagerError("MANAGER_SCOPE_INVALID");
      this.validateRemoteStep(row, step);
      if (row.terminal) {
        this.assertTerminal(row.terminal, step, effective);
        if (
          row.terminal.owner.coreTaskId !== snapshot.association.coreTaskId ||
          row.terminal.owner.proposalRevision !== snapshot.association.coreProposalRevision ||
          row.terminal.owner.proposalDigest !== snapshot.association.coreProposalDigest
        )
          throw new ManagerError("MANAGER_RESULT_STALE");
      }
    }
    for (const output of snapshot.deliverables)
      if (
        output.hostId !== record.hostId ||
        output.projectId !== record.projectId ||
        output.workspaceId !== record.workspaceId ||
        !snapshot.steps.some((row) => row.inspection?.placement.agentId === output.agentId)
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
  }

  private validateRemoteStep(
    row: ManagerRemoteSnapshot["steps"][number],
    step: ManagerProposal["steps"][number],
  ): void {
    const placement = row.inspection?.placement;
    if (
      placement &&
      managerDigest([placement.hostId, placement.projectId, placement.workspaceId]) !==
        managerDigest([step.hostId, step.projectId, step.workspaceId])
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    if (row.state !== "ready") return;
    if (!placement || !row.witness || !row.messageId || !row.queueTaskId)
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    if (
      managerDigest([
        row.witness.agentId,
        row.witness.hostId,
        row.witness.messageId,
        row.witness.queueTaskId,
        row.witness.objectiveDigest,
        row.witness.conversation,
      ]) !==
      managerDigest([
        placement.agentId,
        step.hostId,
        row.messageId,
        row.queueTaskId,
        textDigest(step.objective),
        row.inspection?.conversation,
      ])
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  }

  private async remoteGraph(
    record: ManagerRemoteRecord,
    stored: StoredManagerTask,
    authority: ManagerAuthority,
  ): Promise<void> {
    if (!this.ports.remote || record.phase === "cancelled")
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const input = this.remoteInput(record, stored);
    const modern =
      input.execution!.generation > 0 ||
      input.producerTerminals!.some((entry) => entry.terminal.kind === "failed");
    let prepared = modern
      ? this.store.remote.readExecutionDispatch(record.id, stored.principalKey)
      : null;
    let initial = record.phase === "reserved";
    if (modern && !initial && !prepared) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    if (initial) {
      this.assertNoAdaptationNativeWork(stored.task.id);
      await this.ports.remote.prepare?.(input, authority);
      this.current(authority);
      if (modern && !prepared)
        prepared = await this.prepareRemoteExecution(record, stored, input, authority);
      this.store.execution.assertApproved(
        stored.task.id,
        record.principal.principalKey,
        record.proposalRevision,
        record.proposalDigest,
        record.principal.authorityKey,
      );
      initial = this.store.remote.beginDispatch(record.id);
    }
    try {
      let current = initial
        ? await this.startRemote(record, input, prepared, authority)
        : await this.ports.remote.read(input, authority);
      this.current(authority);
      if (!current) {
        this.store.remote.mark(record.id, "uncertain");
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      }
      current.assertCurrent();
      this.validateRemote(current.snapshot, stored, record);
      if (!initial && this.canResumeRemote(record, current.snapshot)) {
        current = await this.resumeRemote(record, stored, input, current, prepared, authority);
        this.current(authority);
        current.assertCurrent();
        this.validateRemote(current.snapshot, stored, record);
      }
      this.store.remote.observe(record.id, current.snapshot);
      this.remoteGuards.set(record.id, current.assertCurrent);
      this.remoteTerminalGuards.set(
        record.id,
        current.assertTerminalCurrent ?? current.assertCurrent,
      );
      if (current.snapshot.runningDeadline !== undefined) this.armRemoteDeadline(stored.task);
    } catch (error) {
      if (initial) this.store.remote.mark(record.id, "uncertain");
      throw error;
    }
  }

  private async startRemote(
    record: ManagerRemoteRecord,
    input: ManagerRemoteInput,
    prepared: ManagerPeerExecutionDispatch | ManagerPeerExecutionReviewDispatch | null,
    authority: ManagerAuthority,
  ) {
    this.assertNoAdaptationNativeWork(record.taskId);
    const ports = this.ports.remote!;
    if (prepared?.kind === "execution-dispatch")
      return ports.startExecution?.({ ...input, packet: prepared }, authority);
    if (prepared?.kind === "execution-review-dispatch")
      return ports.startExecutionReview?.({ ...input, packet: prepared }, authority);
    if (record.role === "reviewer")
      return ports.startReview?.(
        {
          ...input,
          attemptId: record.requestId,
          inspectionReceipt: record.inspectionReceipt!,
          objective: record.objective!,
        },
        authority,
      );
    return ports.start(input, authority);
  }

  private async resumeRemote(
    record: ManagerRemoteRecord,
    stored: StoredManagerTask,
    input: ManagerRemoteInput,
    observed: ManagerCurrentRemoteSnapshot,
    prepared: ManagerPeerExecutionDispatch | ManagerPeerExecutionReviewDispatch | null,
    authority: ManagerAuthority,
  ) {
    this.assertNoAdaptationNativeWork(stored.task.id);
    const ports = this.ports.remote!;
    if ((prepared && !ports.resumeExecution) || (!prepared && !ports.resume))
      throw new ManagerError("MANAGER_UNAVAILABLE");
    if (record.role === "reviewer" && !record.reviewDispatch && !prepared)
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const common = {
      ...input,
      requestId: queueId(record.id, observed.snapshot.taskRevision, "resume"),
    };
    const resume: ManagerRemoteResumeInput =
      record.role === "producer"
        ? { ...common, role: "producer" }
        : {
            ...common,
            role: "reviewer",
            attemptId: record.requestId,
            inspectionReceipt: record.inspectionReceipt!,
            objective: record.objective!,
          };
    if (prepared) {
      this.store.remote.reserveExecutionOperation(
        record.id,
        {
          operation: record.role === "producer" ? "resumeSubgraph" : "resumeReview",
          requestId: resume.requestId,
          packetDigest: prepared.packetDigest,
        },
        stored.principalKey,
      );
      return ports.resumeExecution!({ ...resume, packet: prepared }, authority);
    }
    return ports.resume!(resume, authority);
  }

  private canResumeRemote(record: ManagerRemoteRecord, snapshot: ManagerRemoteSnapshot): boolean {
    if (record.role === "reviewer") return snapshot.resumableReviewAttemptId === record.requestId;
    return (
      record.stepIds.length > 0 &&
      record.stepIds.every(
        (id) =>
          snapshot.resumableStepIds?.includes(id) &&
          snapshot.steps.some(
            (step) =>
              step.stepId === id && step.state === "cancelled" && !step.messageId && !step.witness,
          ),
      )
    );
  }

  private async prepareRemoteExecution(
    record: ManagerRemoteRecord,
    stored: StoredManagerTask,
    input: ManagerRemoteInput,
    authority: ManagerAuthority,
  ) {
    const ports = this.ports.remote!;
    if (
      !ports.associate ||
      (record.role === "producer" ? !ports.startExecution : !ports.startExecutionReview)
    )
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const requestId = queueId(record.id, "associate-execution");
    this.store.remote.reserveAssociation(record.id, requestId, stored.principalKey);
    const associated = await ports.associate({ ...input, requestId }, authority);
    this.current(authority);
    associated.assertCurrent();
    if (
      associated.snapshot.association.coreTaskId !== associated.snapshot.binding.targetTaskId ||
      associated.snapshot.association.sourceTaskId !== stored.task.id ||
      associated.snapshot.binding.targetHostId !== record.hostId ||
      associated.snapshot.binding.targetProjectId !== record.projectId ||
      associated.snapshot.binding.targetWorkspaceId !== record.workspaceId
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const common = {
      version: 1 as const,
      binding: associated.snapshot.binding,
      association: associated.snapshot.association,
      sourceTask: stored.task,
      execution: input.execution!,
      plan: input.plan,
    };
    if (input.plan) {
      if (!ports.applyExecutionPlan) throw new ManagerError("MANAGER_UNAVAILABLE");
      const plan = this.store.remote.prepareExecutionPlan(
        record.id,
        sealManagerPeerExecutionPacket<ManagerPeerExecutionPlanPacket>({
          ...common,
          kind: "execution-plan",
          plan: input.plan,
          stepIds: this.steps(stored.task)
            .filter(
              (step) =>
                step.hostId === record.hostId &&
                step.projectId === record.projectId &&
                step.workspaceId === record.workspaceId,
            )
            .map((step) => step.id),
          dependencies: [],
        }),
        stored.principalKey,
      );
      const planRequestId = queueId(record.id, "apply-execution-plan");
      this.store.remote.reserveExecutionOperation(
        record.id,
        {
          operation: "applyExecutionPlan",
          requestId: planRequestId,
          packetDigest: plan.packetDigest,
        },
        stored.principalKey,
      );
      const applied = await ports.applyExecutionPlan(
        { ...input, requestId: planRequestId, packet: plan },
        authority,
      );
      applied.assertCurrent();
      this.current(authority);
      this.validateRemote(applied.snapshot, stored, record);
    }
    const packet =
      record.role === "producer"
        ? sealManagerPeerExecutionPacket<ManagerPeerExecutionDispatch>({
            ...common,
            kind: "execution-dispatch",
            stepIds: record.stepIds,
            dependencies: input.producerTerminals!,
          })
        : sealManagerPeerExecutionPacket<ManagerPeerExecutionReviewDispatch>({
            ...common,
            kind: "execution-review-dispatch",
            producerTerminals: input.producerTerminals!,
            attemptId: record.requestId,
            inspection: record.inspectionReceipt!,
            objective: record.objective!,
          });
    const prepared = this.store.remote.prepareExecutionDispatch(
      record.id,
      packet,
      stored.principalKey,
    );
    this.store.remote.reserveExecutionOperation(
      record.id,
      {
        operation: record.role === "producer" ? "acceptSubgraph" : "acceptReview",
        requestId: record.requestId,
        packetDigest: prepared.packetDigest,
      },
      stored.principalKey,
    );
    return prepared;
  }

  /** Refresh actual predecessor evidence before any dependent record builds its native request. */
  private orderedRemoteRecords(task: ManagerTask): ManagerRemoteRecord[] {
    let remaining = [...this.steps(task)];
    const order = new Map<string, number>();
    while (remaining.length) {
      const ready = remaining.filter((step) => step.dependencyIds.every((id) => order.has(id)));
      if (!ready.length) throw new ManagerError("MANAGER_SCOPE_INVALID");
      for (const step of ready) order.set(step.id, order.size);
      remaining = remaining.filter((step) => !order.has(step.id));
    }
    const rank = (record: ManagerRemoteRecord) =>
      record.role === "reviewer"
        ? order.size
        : Math.min(
            ...record.stepIds.map((id) => {
              const position = order.get(id);
              if (position === undefined) throw new ManagerError("MANAGER_SCOPE_INVALID");
              return position;
            }),
          );
    return this.store.remote
      .list(task.id)
      .filter(
        (record) =>
          this.activeRemote(record, task) && !record.planOnly && record.phase !== "cancelled",
      )
      .sort((a, b) => rank(a) - rank(b));
  }

  /**
   * One distributed driver per task. A direct dispatch and the scheduled reconcile would
   * otherwise reserve, associate and publish the same remote records at the same time.
   * This is not the `pending` chain: an adaptation job on that chain may itself dispatch.
   */
  private dispatchDistributed(stored: StoredManagerTask): Promise<void> {
    const taskId = stored.task.id;
    const inFlight = this.distributing.get(taskId);
    if (inFlight) return inFlight;
    const next = this.driveDistributed(stored);
    this.distributing.set(taskId, next);
    const release = () => {
      if (this.distributing.get(taskId) === next) this.distributing.delete(taskId);
    };
    void next.then(release, release);
    return next;
  }

  private async driveDistributed(stored: StoredManagerTask): Promise<void> {
    if (!this.ports.remote || (!this.ports.dependencies && !this.ports.executionDependencies))
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const authority = await this.sourceAuthority(stored);
    await this.checkCost(stored.task, authority);
    if (stored.executionPlan) await this.admitRemotePlans(stored, authority);
    for (const record of this.orderedRemoteRecords(stored.task))
      if (!record.planOnly) await this.remoteGraph(record, stored, authority);
    const occupied = new Set(
      this.steps(stored.task)
        .filter((step) => {
          if (this.getProducerTerminal(stored.task, step.id)) return false;
          return (
            this.store.remote
              .list(stored.task.id)
              .some(
                (row) =>
                  row.role === "producer" &&
                  this.activeRemote(row, stored.task) &&
                  row.phase !== "cancelled" &&
                  row.stepIds.includes(step.id),
              ) ||
            this.store.execution
              .list(stored.task.id)
              .some(
                (row) =>
                  row.role === "producer" &&
                  this.active(row, stored.task) &&
                  row.phase !== "cancelled" &&
                  row.steps.some(
                    (item) => item.queueTaskId === this.producerId(stored.task, step.id),
                  ),
              )
          );
        })
        .map((step) => step.id),
    );
    for (const step of this.steps(stored.task)) {
      const receipts = step.dependencyIds.map((id) => this.getProducerTerminal(stored.task, id));
      if (receipts.some((receipt) => !receipt)) continue;
      if (
        receipts.some((receipt) => receipt!.terminal.kind === "failed") &&
        step.dependencyFailure !== "continue"
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      if (
        !occupied.has(step.id) &&
        stored.task.proposal.limits.maxConcurrentWorkers !== null &&
        occupied.size >= stored.task.proposal.limits.maxConcurrentWorkers
      )
        continue;
      if (step.hostId === this.store.hostId) {
        const id = this.producerId(stored.task, step.id);
        if (
          this.store.execution
            .list(stored.task.id)
            .some(
              (row) =>
                this.active(row, stored.task) && row.steps.some((item) => item.queueTaskId === id),
            )
        )
          continue;
        const dependencies = await this.dependencyGuard(stored, [step], authority);
        this.current(authority);
        dependencies.assertCurrent();
        await this.dispatchStep(stored, step, authority);
        occupied.add(step.id);
      } else {
        if (
          this.store.remote
            .list(stored.task.id)
            .some(
              (row) =>
                row.role === "producer" &&
                this.activeRemote(row, stored.task) &&
                row.stepIds.includes(step.id),
            )
        )
          continue;
        const record = this.store.remote.reserve({
          taskId: stored.task.id,
          managerId: stored.task.managerId,
          principal: stored.durablePrincipal!,
          proposalRevision: stored.task.proposal.revision,
          proposalDigest: stored.task.proposal.digest,
          hostId: step.hostId,
          projectId: step.projectId,
          workspaceId: step.workspaceId,
          stepIds: [step.id],
          role: "producer",
          resultRevision: 0,
          execution: this.effective(stored.task).execution,
          plan: stored.executionPlan,
          requestId: queueId(
            stored.task.id,
            stored.task.proposal.revision,
            "remote",
            step.id,
            ...(this.generation(stored.task)
              ? ["execution-generation", this.generation(stored.task)]
              : []),
          ),
        });
        await this.remoteGraph(record, stored, authority);
        occupied.add(step.id);
      }
    }
  }

  /** All previously approved native targets get the full current projection, including an empty local subset. */
  private async admitRemotePlans(
    stored: StoredManagerTask,
    authority: ManagerAuthority,
  ): Promise<void> {
    const targets = [...stored.task.proposal.steps, stored.task.proposal.reviewer].filter(
      (target) => target.hostId !== this.store.hostId,
    );
    const distinct = new Map(
      targets.map((target) => [
        managerDigest([target.hostId, target.projectId, target.workspaceId]),
        target,
      ]),
    );
    for (const target of distinct.values()) {
      const effective = managerEffectiveExecution(stored);
      const record = this.store.remote.reserve({
        taskId: stored.task.id,
        managerId: stored.task.managerId,
        principal: stored.durablePrincipal!,
        proposalRevision: stored.task.proposal.revision,
        proposalDigest: stored.task.proposal.digest,
        role: "producer",
        resultRevision: 0,
        stepIds: [],
        hostId: target.hostId,
        projectId: target.projectId,
        workspaceId: target.workspaceId,
        execution: effective.execution,
        plan: effective.plan,
        planOnly: true,
        requestId: queueId(
          stored.task.id,
          "plan",
          effective.execution,
          target.hostId,
          target.projectId,
          target.workspaceId,
        ),
      });
      await this.admitRemotePlan(record, stored, authority);
    }
  }

  private async admitRemotePlan(
    record: ManagerRemoteRecord,
    stored: StoredManagerTask,
    authority: ManagerAuthority,
  ): Promise<void> {
    const ports = this.ports.remote;
    if (!ports?.associate || !ports.applyExecutionPlan || !stored.executionPlan)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const input = this.remoteInput(record, stored);
    if (record.phase !== "reserved") {
      const observed = await ports.read(input, authority);
      this.current(authority);
      if (!observed) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      observed.assertCurrent();
      this.validateRemote(observed.snapshot, stored, record);
      this.store.remote.observe(record.id, observed.snapshot);
      this.remoteGuards.set(record.id, observed.assertCurrent);
      this.remoteTerminalGuards.set(
        record.id,
        observed.assertTerminalCurrent ?? observed.assertCurrent,
      );
      return;
    }
    await ports.prepare?.(input, authority);
    this.current(authority);
    const requestId = queueId(record.id, "associate-execution");
    this.store.remote.reserveAssociation(record.id, requestId, stored.principalKey);
    const associated = await ports.associate({ ...input, requestId }, authority);
    associated.assertCurrent();
    this.current(authority);
    const packet =
      this.store.remote.readExecutionPlan(record.id, stored.principalKey) ??
      this.store.remote.prepareExecutionPlan(
        record.id,
        sealManagerPeerExecutionPacket<
          import("../manager-peer-execution/index.js").ManagerPeerExecutionPlanPacket
        >({
          version: 1,
          kind: "execution-plan",
          sourceTask: stored.task,
          binding: associated.snapshot.binding,
          association: associated.snapshot.association,
          execution: input.execution!,
          plan: stored.executionPlan,
          dependencies: [],
          stepIds: this.steps(stored.task)
            .filter(
              (step) =>
                step.hostId === record.hostId &&
                step.projectId === record.projectId &&
                step.workspaceId === record.workspaceId,
            )
            .map((step) => step.id),
        }),
        stored.principalKey,
      );
    this.store.remote.reserveExecutionOperation(
      record.id,
      {
        operation: "applyExecutionPlan",
        requestId: record.requestId,
        packetDigest: packet.packetDigest,
      },
      stored.principalKey,
    );
    this.store.remote.beginDispatch(record.id);
    try {
      const applied = await ports.applyExecutionPlan({ ...input, packet }, authority);
      applied.assertCurrent();
      this.current(authority);
      this.validateRemote(applied.snapshot, stored, record);
      this.store.remote.observe(record.id, applied.snapshot);
      this.remoteGuards.set(record.id, applied.assertCurrent);
      this.remoteTerminalGuards.set(
        record.id,
        applied.assertTerminalCurrent ?? applied.assertCurrent,
      );
    } catch (error) {
      this.store.remote.mark(record.id, "uncertain");
      throw error;
    }
  }

  private schedule(taskId: string, proposalRevision: number): void {
    if (this.stopped) return;
    const claim = this.adaptationClaims.get(taskId);
    if (claim) {
      claim.wake = proposalRevision;
      return;
    }
    const old = this.pending.get(taskId) ?? Promise.resolve();
    const next = old
      .catch(() => {})
      .then(() => new Promise<void>((resolve) => setImmediate(resolve)))
      .then(() => {
        const reserved = this.adaptationClaims.get(taskId);
        if (reserved) reserved.wake = proposalRevision;
        else return this.reconcile(taskId);
        return undefined;
      })
      .catch((error) => this.failure(taskId, error, proposalRevision));
    this.pending.set(taskId, next);
    void next.finally(() => {
      if (this.pending.get(taskId) === next) this.pending.delete(taskId);
    });
  }

  private async chooseParent(
    steps: Pick<
      ManagerProposal["steps"][number],
      "specialistId" | "hostId" | "projectId" | "workspaceId" | "resource"
    >[],
    identity: ManagerIdentity,
    authority: ManagerAuthority,
  ): Promise<string> {
    let parents: Set<string> | undefined;
    for (const step of steps) {
      const member = this.store.getSpecialist(step.specialistId, authority.principalKey);
      const candidates = new Set<string>();
      for (const candidate of member?.placements ?? []) {
        if (
          candidate.hostId !== step.hostId ||
          candidate.projectId !== step.projectId ||
          candidate.workspaceId !== step.workspaceId ||
          candidate.parentAgentId === null
        )
          continue;
        const fresh = await this.inspect(candidate, authority);
        this.current(authority);
        const native = this.store.getConversationBinding(
          step.specialistId,
          candidate.agentId,
          authority.principalKey,
        );
        if (
          fresh.availability === "available" &&
          native &&
          managerDigest(native) === managerDigest(fresh.conversation)
        )
          candidates.add(candidate.parentAgentId);
      }
      if (!candidates.size) continue;
      parents = parents
        ? new Set([...parents].filter((parent) => candidates.has(parent)))
        : candidates;
    }
    return parents?.values().next().value ?? identity.agentId;
  }

  private async associateTeam(
    record: ManagerExecutionRecord,
    step: ManagerExecutionStep,
    inspection: ManagerPlacementInspection,
    task: ManagerTask,
    authority: ManagerAuthority,
  ): Promise<void> {
    this.current(authority);
    const old = this.store.getTeam(task.proposal.teamId, authority.principalKey);
    const canonical = this.store.getSpecialist(step.specialistId, authority.principalKey);
    const member = canonical ?? {
      id: step.specialistId,
      role: step.title,
      purpose: step.objective,
      resource: step.resource,
      placements: [],
    };
    if (managerDigest(member.resource) !== managerDigest(step.resource))
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    const placements = member.placements.some(
      (item) => item.agentId === inspection.placement.agentId,
    )
      ? member.placements
      : [...member.placements, inspection.placement];
    const next = { ...member, placements };
    const members = old?.members ?? [];
    this.store.saveTeam({
      managerId: record.managerId,
      principalKey: authority.principalKey,
      requestId: queueId(record.id, step.queueTaskId, "associate"),
      assertCurrent: () => this.current(authority),
      expectedRevision: old?.revision,
      conversations: inspection.conversation
        ? { [inspection.placement.agentId]: inspection.conversation }
        : {},
      team: {
        id: task.proposal.teamId,
        name: old?.name ?? task.proposal.teamName,
        purpose: old?.purpose ?? task.proposal.teamPurpose,
        scope: old?.scope ?? { kind: "cross-project" },
        members: [...members.filter((item) => item.id !== step.specialistId), next],
      },
    });
  }

  private async reusedPlacement(
    record: ManagerExecutionRecord,
    step: ManagerExecutionStep,
    task: ManagerTask,
    authority: ManagerAuthority,
  ): Promise<ManagerPlacementInspection | undefined> {
    const member = this.store.getSpecialist(step.specialistId, authority.principalKey);
    if (member && managerDigest(member.resource) !== managerDigest(step.resource))
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    for (const candidate of (member?.placements ?? []).toReversed()) {
      if (
        candidate.hostId !== step.hostId ||
        candidate.projectId !== step.projectId ||
        candidate.workspaceId !== step.workspaceId ||
        candidate.parentAgentId !== record.parentId
      )
        continue;
      const fresh = await this.inspect(candidate, authority);
      this.current(authority);
      const native = this.store.getConversationBinding(
        step.specialistId,
        candidate.agentId,
        authority.principalKey,
      );
      const staged = this.store.execution
        .list(task.id)
        .some(
          (graph) =>
            graph.role === record.role &&
            graph.proposalRevision === record.proposalRevision &&
            graph.phase !== "uncertain" &&
            graph.phase !== "cancelled" &&
            graph.steps.some(
              (item) =>
                item.specialistId === step.specialistId &&
                item.inspection?.placement.agentId === candidate.agentId,
            ),
        );
      if (
        fresh.availability !== "available" ||
        (native ? managerDigest(native) !== managerDigest(fresh.conversation) : !staged)
      )
        continue;
      if (
        native &&
        !this.store.execution.canReuseConversation(
          candidate.agentId,
          native,
          task.proposal,
          authority.principalKey,
          record.reviewDispatch?.sourceTask.deliverables ?? task.deliverables,
        )
      )
        continue;
      this.store.execution.associate(record.id, step.queueTaskId, {
        ...fresh,
        availability: "available",
      });
      return fresh;
    }
  }

  private async placement(
    record: ManagerExecutionRecord,
    step: ManagerExecutionStep,
    task: ManagerTask,
    identity: ManagerIdentity,
    authority: ManagerAuthority,
  ): Promise<ManagerPlacementInspection> {
    if (step.inspection) {
      const fresh = await this.inspect(step.inspection.placement, authority);
      this.current(authority);
      if (
        fresh.availability !== "available" ||
        (step.inspection.conversation &&
          managerDigest(fresh.conversation) !== managerDigest(step.inspection.conversation))
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      return fresh;
    }
    if (step.state === "creating") throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const reused = await this.reusedPlacement(record, step, task, authority);
    if (reused) return reused;
    this.assertNoAdaptationNativeWork(task.id);
    this.store.execution.beginStep(record.id, step.queueTaskId);
    const onCreated = async (inspection: ManagerPlacementInspection) => {
      if (
        inspection.placement.parentAgentId !== record.parentId ||
        inspection.availability !== "available"
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      this.store.execution.associate(record.id, step.queueTaskId, {
        ...inspection,
        availability: "available",
      });
    };
    const created = await this.ports.stageSpecialist(
      {
        taskId: task.id,
        manager: identity,
        parentAgentId: record.parentId,
        specialistId: step.specialistId,
        role: record.role,
        title: step.title,
        hostId: step.hostId,
        projectId: step.projectId,
        workspaceId: step.workspaceId,
        resource: step.resource,
        reservationId: step.queueTaskId,
        onCreated,
      },
      authority,
    );
    this.current(authority);
    if (created.availability !== "available") throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    await onCreated(created);
    await this.associateTeam(record, step, created, task, authority);
    return created;
  }

  private async publish(record: ManagerExecutionRecord): Promise<void> {
    const { authority, task, identity } = await this.authority(record);
    if (record.phase === "uncertain" || record.phase === "cancelled")
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    try {
      const contracts: QueuedTaskContract[] = [];
      for (const step of record.steps) {
        const current = this.store.execution
          .get(record.id)!
          .steps.find((item) => item.queueTaskId === step.queueTaskId)!;
        const inspection = await this.placement(record, current, task, identity, authority);
        if (record.role === "reviewer")
          await this.assertReviewerIndependent(record, inspection, task, authority);
        contracts.push({
          id: step.queueTaskId,
          agentId: inspection.placement.agentId,
          objective: step.objective,
          expectedOutputs: step.expectedOutputs,
          completionCriteria: step.completionCriteria,
          dependsOn: step.dependsOn,
          onDependencyFailure: step.dependencyFailure,
          notifyOnFinish: false,
        });
      }
      await this.validate(task, authority);
      this.current(authority);
      this.store.execution.publish(record.id, contracts);
      this.assertNoAdaptationNativeWork(task.id);
      const batch = await this.ports.queue.enqueue({
        parentId: record.parentId,
        requestId: record.requestId,
        tasks: contracts,
        assertCanEnqueue: () => this.current(authority),
      });
      this.current(authority);
      this.store.execution.publish(record.id, contracts, batch.id);
      const latest = requireTask(this.store, task.id, authority.principalKey);
      if (!latest.task.queue)
        progressTask(this.store, latest, managerDigest([record.id, "queued"]), {
          queue: { parentId: record.parentId, requestId: record.requestId, batchId: batch.id },
        });
      this.observed(batch);
    } catch (error) {
      const durable = this.store.execution.get(record.id)!;
      if (
        durable.steps.some(
          (step) =>
            step.state === "creating" ||
            (step.state === "associated" && !step.inspection?.conversation),
        )
      )
        this.store.execution.mark(record.id, "uncertain");
      throw error;
    }
  }

  private async assertReviewerIndependent(
    record: ManagerExecutionRecord,
    inspection: ManagerPlacementInspection,
    task: ManagerTask,
    authority: ManagerAuthority,
  ): Promise<void> {
    const producers = this.store.execution
      .list(task.id)
      .filter((item) => item.role === "producer")
      .flatMap((item) => item.steps.map((step) => step.inspection!));
    if (producers.some((producer) => sameNative(producer, inspection)))
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    if (!record.reviewDispatch && !record.executionReviewDispatch) return;
    const delegated = requireTask(this.store, task.id, authority.principalKey).delegation!;
    const packet = record.executionReviewDispatch
      ? await this.ports.delegated!.validateExecutionReview?.(
          delegated,
          record.executionReviewDispatch,
          authority,
        )
      : await this.ports.delegated!.validateReview(delegated, record.reviewDispatch!, authority);
    if (!packet) throw new ManagerError("MANAGER_UNAVAILABLE");
    packet.assertCurrent();
    this.current(authority);
    if (packet.producers.some((producer) => sameNative(producer, inspection)))
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
  }

  private observed(batch: QueuedTaskBatch): void {
    const record = this.store.execution.byGraph(batch.parentId, batch.tasks);
    if (!record || this.stopped || record.phase === "cancelled" || record.phase === "uncertain")
      return;
    const task = requireTask(this.store, record.taskId, record.principal.principalKey).task;
    if (!this.active(record, task)) return;
    if (batch.tasks.some((queued) => queued.phase === "running")) {
      if (!retired.has(task.state)) this.armDeadline(record, task, batch.updatedAt);
    }
    this.schedule(record.taskId, record.proposalRevision);
  }

  private failure(taskId: string, error: unknown, proposalRevision?: number): void {
    if (this.stopped) return;
    const execution = this.store.execution.list(taskId)[0] ?? this.store.remote.list(taskId)[0];
    const stored = execution
      ? requireTask(this.store, taskId, execution.principal.principalKey)
      : this.store.listApprovedPeerTasks().find((record) => record.task.id === taskId);
    if (!stored) return;
    if (
      (proposalRevision !== undefined && stored.task.proposal.revision !== proposalRevision) ||
      (error instanceof ManagerError && error.code === "MANAGER_REVISION_CONFLICT")
    )
      return;
    if (retired.has(stored.task.state)) return;
    const pendingEnrollment =
      error instanceof ManagerPeerError &&
      error.code === "MANAGER_PEER_UNAVAILABLE" &&
      !this.store.execution.list(taskId).length &&
      this.store.remote.list(taskId).every((operation) => operation.phase === "reserved") &&
      !this.store.projects
        .listCreations()
        .some((creation) => creation.taskId === taskId && creation.state !== "reserved");
    let code = "MANAGER_EXECUTION_UNCERTAIN";
    let message = "Manager work needs inspection before it can continue.";
    if (pendingEnrollment) {
      code = "MANAGER_UNAVAILABLE";
      message = "Waiting for this task's approved computer connection to be enrolled.";
    } else if (error instanceof ManagerError) {
      code = error.code;
      message = error.message;
    }
    if (
      stored.task.state === "needs_input" &&
      stored.task.failure?.code === code &&
      stored.task.failure.message === message
    )
      return;
    progressTask(this.store, stored, managerDigest([taskId, stored.task.revision, code]), {
      state: "needs_input",
      failure: { code, message },
    });
  }

  assertCanRevise(taskId: string): void {
    if (this.store.remote.list(taskId).some((record) => record.phase !== "cancelled"))
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const graphs = this.store.execution.list(taskId);
    if (graphs.some((graph) => graph.phase === "uncertain"))
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    for (const graph of graphs) {
      const batch = this.ports.queue.store.get(graph.parentId, graph.requestId);
      if (
        batch?.tasks.some((task) =>
          ["leased", "initializing", "running", "recovery_required"].includes(task.phase),
        )
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    }
  }

  assertCanAdapt(taskId: string, principalKey: string): void {
    const stored = requireTask(this.store, taskId, principalKey);
    this.assertNativeCanAdapt(stored);
    if (this.pending.has(taskId)) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  }

  private assertNativeCanAdapt(
    stored: StoredManagerTask,
    assertRemoteCurrent?: (record: ManagerRemoteRecord) => void,
  ): void {
    const taskId = stored.task.id;
    const principalKey = stored.principalKey;
    const execution = managerEffectiveExecution(stored).execution;
    for (const graph of this.store.remote
      .list(taskId)
      .filter(
        (record) =>
          record.proposalRevision === stored.task.proposal.revision &&
          record.proposalDigest === stored.task.proposal.digest &&
          (record.execution
            ? managerDigest(record.execution) === managerDigest(execution)
            : execution.generation === 0),
      )) {
      if (graph.phase === "cancelled" || graph.phase === "reserved") continue;
      if (graph.phase !== "published" || !graph.snapshot || !this.remoteGuards.has(graph.id))
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      if (assertRemoteCurrent) assertRemoteCurrent(graph);
      else this.remoteGuards.get(graph.id)!();
      if (graph.planOnly) continue;
      if (
        graph.role === "reviewer"
          ? !graph.snapshot.reviewerWitness
          : graph.stepIds.some(
              (id) =>
                !graph.snapshot!.steps.some(
                  (row) =>
                    row.stepId === id &&
                    ((row.state === "ready" && row.witness) ||
                      (row.state === "failed" && row.terminal?.terminal.kind === "failed")),
                ),
            )
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    }
    if (
      this.store.execution
        .listOutcomeAttempts(taskId, principalKey)
        .some((attempt) => ["dispatching", "uncertain"].includes(attempt.state))
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    for (const graph of this.store.execution.list(taskId)) {
      if (graph.phase === "uncertain" || graph.steps.some((step) => step.state === "creating"))
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      const batch = this.ports.queue.store.get(graph.parentId, graph.requestId);
      if (
        (graph.phase !== "cancelled" && !batch) ||
        batch?.tasks.some((task) => !terminal.has(task.phase) || task.phase === "recovery_required")
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    }
  }

  /** A negative-review tail may drain metadata, never a live native run or unknown outcome. */
  private assertReadOnlyAdaptationTail(stored: StoredManagerTask): void {
    if (stored.task.state !== "needs_input" || stored.task.review?.status !== "needs_rework")
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    for (const graph of this.store.remote.list(stored.task.id)) {
      if (graph.phase !== "published") throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    }
    for (const graph of this.store.execution.list(stored.task.id)) {
      const batch = this.ports.queue.store.get(graph.parentId, graph.requestId);
      if (!batch) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      for (const row of batch.tasks) this.assertAdaptationTerminalRow(stored, graph, row);
    }
  }

  private assertAdaptationTerminalRow(
    stored: StoredManagerTask,
    graph: ManagerExecutionRecord,
    row: QueuedTask,
  ): void {
    const step = graph.steps.find((item) => item.queueTaskId === row.id);
    if (!row.messageId) {
      const contract = graph.contracts?.find((item) => item.id === row.id);
      if (
        row.phase !== "cancelled" ||
        row.reason !== "cancelled" ||
        row.lease ||
        row.attempts !== 0 ||
        !step ||
        !contract ||
        step.inspection?.placement.agentId !== row.agentId ||
        managerDigest(QueuedTaskContractSchema.parse(row)) !== managerDigest(contract)
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      return;
    }
    let receipt: ManagerExecutionWitness | ManagerExecutionFailureReceipt | null = null;
    if (row.phase === "completed")
      receipt = this.store.getExecutionWitness(row.id, row.messageId, stored.principalKey);
    else if (row.phase === "failed")
      receipt = this.store.getExecutionFailureReceipt(row.id, row.messageId, stored.principalKey);
    if (
      !receipt ||
      !step?.inspection?.conversation ||
      managerDigest([
        receipt.agentId,
        receipt.queueTaskId,
        receipt.messageId,
        receipt.parentId,
        receipt.requestId,
        receipt.hostId,
        receipt.objectiveDigest,
        receipt.conversation,
      ]) !==
        managerDigest([
          row.agentId,
          row.id,
          row.messageId,
          graph.parentId,
          graph.requestId,
          step.hostId,
          textDigest(step.objective),
          step.inspection.conversation,
        ])
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  }

  private requireOwnedAdmission(taskId: string, admission: ManagerAdaptationAdmission): void {
    const claim = this.ownedAdmissions.get(admission);
    if (
      !claim ||
      claim.taskId !== taskId ||
      !claim.active ||
      this.adaptationClaims.get(taskId) !== claim ||
      this.pending.get(taskId) !== claim.job
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  }

  /** Metadata phase comes only from the issued active claim, never from a consumer callback. */
  assertAdaptationMetadataCurrent(
    admission: ManagerAdaptationAdmission,
    task: ManagerTask,
  ): "before" | "applied" {
    this.requireOwnedAdmission(task.id, admission);
    return this.ownedAdmissions.get(admission)!.assertMetadataCurrent(task);
  }

  /** Internal Service post-write callback only. The native applied proof cannot outlive this stack. */
  withAppliedAdaptationFence(
    admission: ManagerAdaptationAdmission,
    successor: StoredManagerTask,
    work: () => void,
  ): void {
    this.requireOwnedAdmission(successor.task.id, admission);
    const claim = this.ownedAdmissions.get(admission)!;
    if (claim.appliedFence) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    claim.prepareApplied(successor);
    claim.appliedFence = true;
    try {
      const result: unknown = work();
      if (
        result &&
        (typeof result === "object" || typeof result === "function") &&
        "then" in result &&
        typeof result.then === "function"
      ) {
        // Observe a late rejection without leaving the synchronous native proof usable.
        void Promise.resolve(result).catch(() => {});
        throw new ManagerError("MANAGER_UNAVAILABLE");
      }
      this.assertAdaptationMetadataCurrent(admission, successor.task);
    } finally {
      claim.appliedFence = false;
    }
  }

  private adaptationNativeDigest(stored: StoredManagerTask): string {
    const remote = this.store.remote.list(stored.task.id).map((record) => {
      if (!record.snapshot) return record;
      const { taskRevision: _revision, runningDeadline: _deadline, ...snapshot } = record.snapshot;
      return Object.assign({}, record, { snapshot });
    });
    const local = this.store.execution.list(stored.task.id).map((record) => {
      const batch = this.ports.queue.store.get(record.parentId, record.requestId);
      const receipts = batch?.tasks.map((row) =>
        row.messageId
          ? {
              witness: this.store.getExecutionWitness(row.id, row.messageId, stored.principalKey),
              failure: this.store.getExecutionFailureReceipt(
                row.id,
                row.messageId,
                stored.principalKey,
              ),
            }
          : null,
      );
      const contexts = batch?.tasks.map((row) =>
        this.store.execution.getDispatchContext(record.id, row.id, stored.principalKey),
      );
      return { record, batch, receipts, contexts };
    });
    return managerDigest({
      remote,
      local,
      outcomes: this.store.execution.listOutcomeAttempts(stored.task.id, stored.principalKey),
    });
  }

  private assertAdaptationNativeCurrent(stored: StoredManagerTask, claim: AdaptationClaim): void {
    if (this.adaptationNativeDigest(stored) !== claim.nativeDigest)
      throw new ManagerError("MANAGER_RESULT_STALE");
  }

  private assertAppliedAdaptationNativeCurrent(
    stored: StoredManagerTask,
    claim: AdaptationClaim,
    successor: ManagerTask,
  ): void {
    this.assertAdaptationNativeCurrent(stored, claim);
    this.assertNativeCanAdapt(stored, (record) => {
      const guard = claim.observations?.get(record.id);
      if (!guard) throw new ManagerError("MANAGER_UNAVAILABLE");
      guard.assertAppliedCurrent(successor);
      this.assertAdaptationNativeCurrent(stored, claim);
    });
    this.assertAdaptationNativeCurrent(stored, claim);
  }

  private assertNoAdaptationNativeWork(taskId: string): void {
    if (this.adaptationClaims.has(taskId)) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  }

  private negativeReviewOwner(stored: StoredManagerTask): NegativeReviewOwner {
    const attemptId = stored.task.review?.attemptId;
    const local = this.store.execution
      .list(stored.task.id)
      .filter(
        (record) =>
          record.role === "reviewer" &&
          this.active(record, stored.task) &&
          record.steps.some((step) => step.queueTaskId === attemptId),
      );
    const remote = this.store.remote
      .list(stored.task.id)
      .filter(
        (record) =>
          record.role === "reviewer" &&
          this.activeRemote(record, stored.task) &&
          record.requestId === attemptId,
      );
    if (local.length + remote.length !== 1) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    return remote.length
      ? this.remoteNegativeReviewOwner(stored, remote[0])
      : this.localNegativeReviewOwner(stored, local[0]);
  }

  private remoteNegativeReviewOwner(
    stored: StoredManagerTask,
    record: ManagerRemoteRecord,
  ): NegativeReviewOwner {
    const packet = record.reviewDispatch ?? record.executionReviewDispatch;
    const snapshot = record.snapshot;
    if (
      !packet ||
      !record.inspectionReceipt ||
      !record.objective ||
      !snapshot?.reviewer ||
      !snapshot.reviewerWitness ||
      managerDigest(packet.inspection) !== managerDigest(record.inspectionReceipt) ||
      packet.objective !== record.objective ||
      managerPeerTaskWorkDigest(packet.sourceTask) !== managerPeerTaskWorkDigest(stored.task)
    )
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    return {
      kind: "remote",
      record,
      receipt: record.inspectionReceipt,
      objective: record.objective,
      reviewer: snapshot.reviewer,
      witness: snapshot.reviewerWitness,
    };
  }

  private localNegativeReviewOwner(
    stored: StoredManagerTask,
    record: ManagerExecutionRecord,
  ): NegativeReviewOwner {
    const attemptId = stored.task.review?.attemptId;
    const batch = this.ports.queue.store.get(record.parentId, record.requestId);
    const row = batch?.tasks.find((task) => task.id === attemptId);
    const step = record.steps.find((item) => item.queueTaskId === attemptId);
    const witness = row?.messageId
      ? this.store.getExecutionWitness(row.id, row.messageId, stored.principalKey)
      : null;
    if (
      !batch ||
      row?.phase !== "completed" ||
      !step?.inspection ||
      !record.inspectionReceipt ||
      !witness
    )
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    this.assertAdaptationTerminalRow(stored, record, row);
    return {
      kind: "local",
      record,
      batch,
      receipt: record.inspectionReceipt,
      objective: step.objective,
      reviewer: step.inspection,
      witness,
    };
  }

  private negativeProducerTerminals(stored: StoredManagerTask): ManagerPeerTerminal[] {
    return this.steps(stored.task).map((step) => {
      const actual = this.getProducerTerminal(stored.task, step.id);
      if (!actual) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      return actual;
    });
  }

  private assertNegativeProgressCurrent(
    claim: AdaptationClaim,
    capture: ReservedNegativeReview,
    authority: ManagerAuthority,
  ): void {
    this.current(authority);
    if (
      this.adaptationClaims.get(claim.taskId) !== claim ||
      this.pending.get(claim.taskId) !== claim.job
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    claim.assertOriginalCurrent();
    if (
      managerDigest(requireTask(this.store, claim.taskId, capture.stored.principalKey)) !==
        capture.storedDigest ||
      authority.principalKey !== capture.stored.principalKey ||
      managerDigest(authority.durablePrincipal) !== managerDigest(capture.stored.durablePrincipal)
    )
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    this.assertNativeCanAdapt(capture.stored);
    this.assertReadOnlyAdaptationTail(capture.stored);
    if (
      negativeReviewOwnerDigest(this.negativeReviewOwner(capture.stored)) !== capture.ownerDigest ||
      managerDigest(this.negativeProducerTerminals(capture.stored)) !== capture.producerDigest
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
  }

  /** Normal abstention owns no verdict, task progress, native dispatch or final outcome. */
  private hasReservedNegativeProgress(
    task: ManagerTask,
    recordId: string,
    review?: ManagerTask["review"],
  ): boolean {
    const capture = this.adaptationClaims.get(task.id)?.negative;
    return Boolean(
      capture &&
      capture.owner.record.id === recordId &&
      (!review || review.status === "needs_rework"),
    );
  }

  private async deferReservedNegativeProgress(
    task: ManagerTask,
    recordId: string,
    authority: ManagerAuthority,
    review?: ManagerTask["review"],
  ): Promise<ReviewProgress> {
    const claim = this.adaptationClaims.get(task.id);
    const capture = claim?.negative;
    if (!claim || !capture || !this.hasReservedNegativeProgress(task, recordId, review))
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const current = () => this.assertNegativeProgressCurrent(claim, capture, authority);
    let observations: ManagerExecutionObservationCapture | undefined;
    const refresh = async () => {
      this.current(authority);
      this.assertObservationClaim(capture.stored, claim);
      observations = await this.readExecutionObservations(
        capture.stored.task,
        authority,
        observations,
      );
      current();
    };
    await refresh();
    if (
      managerPeerTaskWorkDigest(task) !== managerPeerTaskWorkDigest(capture.stored.task) ||
      (task.executionGeneration ?? 0) !==
        managerEffectiveExecution(capture.stored).execution.generation
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    if (review && managerDigest(review) !== managerDigest(capture.stored.task.review))
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const fence = this.ports.assertInspectionCurrent;
    if (typeof fence !== "function") throw new ManagerError("MANAGER_UNAVAILABLE");
    await this.validate(capture.stored.task, authority);
    await refresh();
    const producers = capture.producers.map((entry) => ({
      placement: entry.placement,
      availability: "available" as const,
      conversation:
        entry.terminal.kind === "completed"
          ? entry.terminal.witness.conversation
          : entry.terminal.receipt.conversation,
    }));
    if (producers.some((producer) => sameNative(producer, capture.owner.reviewer)))
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const outputs = await this.ports.inspectResult(capture.stored.task, producers, authority);
    await refresh();
    if (managerDigest(outputs) !== managerDigest(capture.stored.task.deliverables))
      throw new ManagerError("MANAGER_RESULT_STALE");
    for (const inspection of [capture.owner.reviewer, ...producers]) {
      const fresh = await this.inspect(inspection.placement, authority);
      await refresh();
      if (
        fresh.availability !== "available" ||
        managerDigest([fresh.placement, fresh.conversation]) !==
          managerDigest([inspection.placement, inspection.conversation])
      )
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    }
    const packet = await this.prepareNegativeReview(capture, authority);
    await refresh();
    if (
      packet.objective !== capture.owner.objective ||
      managerDigest(packet.inspectionReceipt) !== managerDigest(capture.owner.receipt)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    fence(capture.stored.task, capture.owner.receipt, authority);
    current();
    claim.wake = capture.stored.task.proposal.revision;
    return "deferred-old-negative";
  }

  private async prepareNegativeReview(
    capture: ReservedNegativeReview,
    authority: ManagerAuthority,
  ): Promise<{ objective: string; inspectionReceipt: NegativeReviewOwner["receipt"] }> {
    const context = this.reviewContext(capture.stored.task);
    if (context) {
      if (!this.ports.prepareExecutionReviewObjective)
        throw new ManagerError("MANAGER_UNAVAILABLE");
      return this.ports.prepareExecutionReviewObjective(
        capture.stored.task,
        capture.owner.receipt.attemptId,
        authority,
        context,
      );
    }
    if (!this.ports.prepareReviewObjective) throw new ManagerError("MANAGER_UNAVAILABLE");
    return this.ports.prepareReviewObjective(
      capture.stored.task,
      capture.owner.receipt.attemptId,
      authority,
    );
  }

  /** Serializes metadata admission on the existing task drain, without waiting for a provider. */
  async withAdaptationAdmission<T>(
    stored: StoredManagerTask,
    initiator: ManagerAuthority,
    actor: ManagerAuthority,
    work: (admission: ManagerAdaptationAdmission) => Promise<T>,
  ): Promise<T> {
    stored = structuredClone(stored);
    const taskId = stored.task.id;
    let expected = stored;
    const initiatingPrincipal = managerDigest([initiator.principalKey, initiator.durablePrincipal]);
    const originalPrincipal = managerDigest([actor.principalKey, actor.durablePrincipal]);
    const originalScope = this.store.requireManager(stored.task.managerId, stored.principalKey)
      .identity.scope;
    const assertActors = () => {
      this.current(initiator);
      this.current(actor);
      const manager = this.store.requireManager(stored.task.managerId, stored.principalKey);
      initiator.assertScope(manager.identity.scope);
      actor.assertScope(manager.identity.scope);
      if (
        managerDigest(manager.identity.scope) !== managerDigest(originalScope) ||
        managerDigest([initiator.principalKey, initiator.durablePrincipal]) !==
          initiatingPrincipal ||
        managerDigest([actor.principalKey, actor.durablePrincipal]) !== originalPrincipal ||
        initiator.principalKey !== stored.principalKey ||
        actor.principalKey !== stored.principalKey ||
        managerDigest(actor.durablePrincipal) !== managerDigest(stored.durablePrincipal)
      )
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
    };
    const check = () => {
      assertActors();
      if (
        managerDigest(requireTask(this.store, taskId, stored.principalKey)) !==
        managerDigest(expected)
      )
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
    };
    check();
    if (stored.delegation || this.adaptationClaims.has(taskId))
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    this.assertNativeCanAdapt(stored);
    const old = this.pending.get(taskId);
    if (old) this.assertReadOnlyAdaptationTail(stored);
    let predecessorSettled = !old;
    const previous = old?.then(
      () => {
        predecessorSettled = true;
        return undefined;
      },
      () => {
        predecessorSettled = true;
        return undefined;
      },
    );
    let workSettled = true;
    let workDrain: Promise<void> = Promise.resolve();
    let cancel!: (error: unknown) => void;
    const cancelled = new Promise<never>((_resolve, reject) => {
      cancel = reject;
    });
    void cancelled.catch(() => {});
    const claim: AdaptationClaim = {
      taskId,
      job: Promise.resolve(),
      active: false,
      appliedFence: false,
      cancel,
      assertOriginalCurrent: check,
      assertMetadataCurrent: (task) => {
        check();
        if (managerDigest(task) !== managerDigest(expected.task))
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
        if (expected !== stored && !claim.appliedFence)
          throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
        return expected === stored ? "before" : "applied";
      },
      prepareApplied: (successor) => {
        assertActors();
        assertAdaptationSuccessor(stored, successor, initiator.requestId);
        if (
          !claim.plan ||
          managerDigest(successor.executionPlan) !== managerDigest(claim.plan) ||
          (expected !== stored && managerDigest(expected) !== managerDigest(successor)) ||
          managerDigest(requireTask(this.store, taskId, stored.principalKey)) !==
            managerDigest(successor)
        )
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
        if (expected === stored) expected = structuredClone(successor);
      },
      nativeDigest: this.adaptationNativeDigest(stored),
      negative:
        old && stored.task.state === "needs_input" && stored.task.review?.status === "needs_rework"
          ? captureReservedNegativeReview(
              stored,
              this.negativeReviewOwner(stored),
              this.negativeProducerTerminals(stored),
            )
          : undefined,
    };
    const admission: ManagerAdaptationAdmission = {
      assertCurrent: () => {
        this.requireOwnedAdmission(taskId, admission);
        check();
        if (expected !== stored && !claim.appliedFence)
          throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      },
      assertCanAdapt: () => {
        admission.assertCurrent();
        this.assertAdaptationNativeCurrent(stored, claim);
        if (expected === stored) {
          this.assertNativeCanAdapt(stored);
          for (const guard of claim.observations?.values() ?? []) guard.assertCurrent();
          this.assertAdaptationNativeCurrent(stored, claim);
        } else this.assertAppliedAdaptationNativeCurrent(stored, claim, expected.task);
        admission.assertCurrent();
      },
      assertAppliedCurrent: (successor) => {
        this.requireOwnedAdmission(taskId, admission);
        if (!claim.appliedFence) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
        claim.prepareApplied(successor);
        admission.assertCanAdapt();
      },
    };
    Object.freeze(admission);
    this.ownedAdmissions.set(admission, claim);
    this.adaptationClaims.set(taskId, claim);
    const abort = () => cancel(new ManagerError("MANAGER_ACCESS_DENIED"));
    initiator.signal?.addEventListener("abort", abort, { once: true });
    actor.signal?.addEventListener("abort", abort, { once: true });
    const result = (async () => {
      try {
        await Promise.race([previous ?? Promise.resolve(), cancelled]);
        claim.active = true;
        admission.assertCanAdapt();
        workSettled = false;
        const activeWork = work(admission);
        workDrain = activeWork.then(
          () => {
            workSettled = true;
            return undefined;
          },
          () => {
            workSettled = true;
            return undefined;
          },
        );
        return await Promise.race([activeWork, cancelled]);
      } finally {
        claim.active = false;
        this.ownedAdmissions.delete(admission);
        this.adaptationClaims.delete(taskId);
        initiator.signal?.removeEventListener("abort", abort);
        actor.signal?.removeEventListener("abort", abort);
        if (predecessorSettled && workSettled && this.pending.get(taskId) === claim.job) {
          this.pending.delete(taskId);
          if (claim.wake !== undefined) {
            const wake = claim.wake;
            claim.wake = undefined;
            this.schedule(taskId, wake);
          }
        }
      }
    })();
    claim.job = Promise.allSettled([result, old]).then(() => workDrain);
    this.pending.set(taskId, claim.job);
    void claim.job.then(() => {
      if (this.pending.get(taskId) === claim.job) this.pending.delete(taskId);
      if (claim.wake !== undefined) this.schedule(taskId, claim.wake);
      return undefined;
    });
    return result;
  }

  /** Pins the actual paired native guard to the original observation evidence. */
  private captureAdaptationObservation(
    observed: ManagerCurrentRemoteSnapshot,
    graph: ManagerRemoteRecord,
    stored: StoredManagerTask,
    plan: ManagerExecutionPlan,
    authority: ManagerAuthority,
    admission: ManagerAdaptationAdmission,
  ): ManagerAdaptationObservationGuard {
    if (!graph.snapshot) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const { taskRevision: _oldRevision, runningDeadline: _oldDeadline, ...before } = graph.snapshot;
    const {
      taskRevision: _newRevision,
      runningDeadline: _newDeadline,
      ...after
    } = observed.snapshot;
    if (managerDigest(before) !== managerDigest(after))
      throw new ManagerError("MANAGER_RESULT_STALE");
    if (typeof observed.captureAdaptation !== "function")
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const guard = observed.captureAdaptation({ task: stored.task, plan }, authority, admission);
    if (
      typeof guard?.assertCurrent !== "function" ||
      typeof guard.assertAppliedCurrent !== "function"
    )
      throw new ManagerError("MANAGER_UNAVAILABLE");
    return Object.freeze({
      assertCurrent: guard.assertCurrent.bind(guard),
      assertAppliedCurrent: guard.assertAppliedCurrent.bind(guard),
    });
  }

  /** Read existing admitted rows only. No start/resume/allocation is permitted during repair admission. */
  async refreshAdaptationEvidence(
    stored: StoredManagerTask,
    authority: ManagerAuthority,
    plan: ManagerExecutionPlan,
    admission?: ManagerAdaptationAdmission,
  ): Promise<void> {
    assertManagerAdaptation(stored.approvedEnvelope!, plan);
    const claim = admission ? this.ownedAdmissions.get(admission) : undefined;
    if (admission) {
      this.requireOwnedAdmission(stored.task.id, admission);
      if (!claim || (claim.plan && managerDigest(claim.plan) !== managerDigest(plan)))
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      claim.plan = structuredClone(plan);
    }
    const execution = managerEffectiveExecution(stored).execution;
    const current = () => {
      if (admission) {
        this.requireOwnedAdmission(stored.task.id, admission);
        admission.assertCurrent();
        this.assertAdaptationNativeCurrent(stored, claim!);
      }
      this.current(authority);
      const latest = requireTask(this.store, stored.task.id, stored.principalKey);
      if (
        latest.task.revision !== stored.task.revision ||
        managerDigest(managerEffectiveExecution(latest).execution) !== managerDigest(execution) ||
        managerDigest(latest.durablePrincipal) !== managerDigest(authority.durablePrincipal)
      )
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
    };
    const graphs = [
      ...this.store.remote
        .list(stored.task.id)
        .filter(
          (record) =>
            record.planOnly &&
            this.activeRemote(record, stored.task) &&
            record.phase !== "cancelled",
        ),
      ...this.orderedRemoteRecords(stored.task),
    ];
    const paired = new Map<string, ManagerAdaptationObservationGuard>();
    for (const graph of graphs) {
      current();
      if (graph.phase === "reserved") continue;
      if (!this.ports.remote || (graph.phase !== "published" && !graph.planOnly))
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      const observed = await this.ports.remote.read(this.remoteInput(graph, stored), authority);
      current();
      if (!observed) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      observed.assertCurrent();
      this.validateRemote(observed.snapshot, stored, graph);
      if (admission) {
        const captured = this.captureAdaptationObservation(
          observed,
          graph,
          stored,
          plan,
          authority,
          admission,
        );
        captured.assertCurrent();
        current();
        paired.set(graph.id, captured);
      }
      this.store.remote.observe(graph.id, observed.snapshot);
      this.remoteGuards.set(graph.id, observed.assertCurrent);
      this.remoteTerminalGuards.set(
        graph.id,
        observed.assertTerminalCurrent ?? observed.assertCurrent,
      );
      current();
    }
    current();
    if (admission) {
      this.requireOwnedAdmission(stored.task.id, admission);
      for (const guard of paired.values()) guard.assertCurrent();
      current();
      claim!.observations = paired;
      admission.assertCanAdapt();
    } else this.assertCanAdapt(stored.task.id, stored.principalKey);
  }

  private async resumePending(taskId: string): Promise<void> {
    const approved = this.store.listApprovedPeerTasks().find((record) => record.task.id === taskId);
    if (approved && !retired.has(approved.task.state))
      await this.resumeApproved(taskId, approved.principalKey);
  }

  private async reconcile(taskId: string): Promise<void> {
    const allRecords = this.store.execution.list(taskId);
    const owner = allRecords[0] ?? this.store.remote.list(taskId)[0];
    if (!owner) return this.resumePending(taskId);
    const initial = requireTask(this.store, taskId, owner.principal.principalKey);
    if (retired.has(initial.task.state)) return;
    if (initial.delegation) {
      await this.reconcileDelegated(initial);
      return;
    }
    if (this.distributed(initial.task)) {
      await this.reconcileDistributed(initial);
      return;
    }
    if (!allRecords.length) return;
    const currentTask = requireTask(this.store, taskId, allRecords[0].principal.principalKey).task;
    const records = allRecords.filter((record) => this.active(record, currentTask));
    const producer = records.find((item) => item.role === "producer" && item.phase === "published");
    if (!producer) return;
    const stored = requireTask(this.store, taskId, producer.principal.principalKey);
    if (retired.has(stored.task.state)) {
      this.clearTimer(taskId);
      return;
    }
    const { authority } = await this.authority(producer);
    const producerGraphs = records.filter(
      (item) => item.role === "producer" && item.proposalRevision === stored.task.proposal.revision,
    );
    if (producerGraphs.some((item) => item.phase !== "published")) return;
    const batches = producerGraphs.map((item) =>
      this.ports.queue.store.get(item.parentId, item.requestId),
    );
    if (batches.some((item) => !item)) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const batch = batches[0]!;
    const tasks = batches.flatMap((item) => item!.tasks);
    await this.checkCost(stored.task, authority);
    if (!tasks.every((task) => terminal.has(task.phase))) {
      if (tasks.some((task) => task.phase === "running") && stored.task.state === "queued")
        progressTask(
          this.store,
          stored,
          managerDigest([batch.id, stored.task.revision, "working"]),
          {
            state: "working",
          },
        );
      return;
    }
    if (
      tasks.some(
        (task) =>
          task.phase !== "completed" &&
          !(
            task.phase === "failed" &&
            this.steps(stored.task).some(
              (step) =>
                this.producerId(stored.task, step.id) === task.id &&
                this.failureCanContinue(stored.task, step.id) &&
                this.getFailedProducerReceipt(stored.task, step.id),
            )
          ),
      )
    ) {
      progressTask(this.store, stored, managerDigest([batch.id, batch.revision, "failed"]), {
        state: "failed",
        failure: {
          code: "MANAGER_EXECUTION_UNCERTAIN",
          message: "A worker needs inspection before this task can continue.",
        },
      });
      this.clearTimer(taskId);
      return;
    }
    const producers = producerGraphs.flatMap((graph) =>
      graph.steps.map((step) => step.inspection!),
    );
    const reviewer = records.find(
      (item) => item.role === "reviewer" && item.resultRevision === stored.task.resultRevision,
    );
    if (!reviewer) {
      const outputs = await this.ports.inspectResult(stored.task, producers, authority);
      await this.validate(stored.task, authority);
      this.current(authority);
      if (!outputs.length || outputs.some((output) => output.availability !== "available"))
        throw new ManagerError("MANAGER_RESULT_STALE");
      const updated = this.recordResults(stored, outputs, batch.id);
      await this.review(updated, producer);
      return;
    }
    if (reviewer.phase !== "published") {
      await this.publish(reviewer);
      return;
    }
    await this.finishReview(stored.task, reviewer, producers, authority);
  }

  private async reconcileDelegated(stored: StoredManagerTask): Promise<void> {
    const authority = await this.delegatedAuthority(stored);
    await this.validate(stored.task, authority);
    const snapshot = this.delegatedSnapshot(stored);
    if (
      snapshot.steps.some(
        (step) =>
          ["uncertain", "cancelled"].includes(step.state) ||
          (step.state === "failed" && step.terminal?.terminal.kind !== "failed"),
      )
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const completed = snapshot.steps.filter((step) => step.state === "ready");
    if (completed.some((step) => !step.witness))
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    if (
      !completed.length &&
      !snapshot.steps.some((step) => step.terminal?.terminal.kind === "failed")
    ) {
      if (snapshot.steps.some((step) => step.state === "working") && stored.task.state === "queued")
        progressTask(
          this.store,
          stored,
          managerDigest([stored.task.id, stored.task.revision, "working"]),
          {
            state: "working",
          },
        );
      return;
    }
    const outputs = await this.ports.delegated!.inspectResult(
      stored.delegation!,
      stored.task,
      completed.map((step) => step.inspection!),
      authority,
    );
    await this.validate(stored.task, authority);
    this.ports.delegated!.assertCurrent(stored.delegation!, authority);
    this.current(authority);
    if (
      outputs.some(
        (output) =>
          output.hostId !== this.store.hostId ||
          output.projectId !== stored.delegation!.binding.targetProjectId ||
          output.workspaceId !== stored.delegation!.binding.targetWorkspaceId ||
          !completed.some((step) => step.inspection?.placement.agentId === output.agentId),
      )
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const state = snapshot.steps.every(
      (step) => step.state === "ready" || step.terminal?.terminal.kind === "failed",
    )
      ? "ready"
      : "working";
    if (
      managerDigest(outputs) === managerDigest(stored.task.deliverables) &&
      state === stored.task.state
    )
      return;
    const latest = requireTask(this.store, stored.task.id, stored.principalKey);
    if (latest.task.revision !== stored.task.revision)
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    progressTask(
      this.store,
      latest,
      managerDigest([stored.task.id, stored.task.revision, "local-results", outputs, state]),
      {
        state,
        deliverables: outputs,
        resultRevision:
          stored.task.resultRevision +
          (managerDigest(outputs) === managerDigest(stored.task.deliverables) ? 0 : 1),
      },
    );
    // This is scoped producer readiness only. Target never invokes global reviewer/outcome/completion.
  }

  private async reconcileDistributed(stored: StoredManagerTask): Promise<void> {
    await this.dispatchDistributed(stored);
    for (const record of this.store.execution
      .list(stored.task.id)
      .filter((row) => row.role === "producer" && this.active(row, stored.task))) {
      const batch = this.ports.queue.store.get(record.parentId, record.requestId);
      if (
        record.phase === "uncertain" ||
        batch?.tasks.some(
          (task) =>
            ["blocked", "cancelled", "recovery_required"].includes(task.phase) ||
            (task.phase === "failed" &&
              !this.steps(stored.task).some(
                (step) =>
                  this.producerId(stored.task, step.id) === task.id &&
                  this.getFailedProducerReceipt(stored.task, step.id),
              )),
        )
      )
        throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    }
    if (
      this.store.remote
        .list(stored.task.id)
        .some(
          (record) =>
            record.role === "producer" &&
            this.activeRemote(record, stored.task) &&
            record.snapshot?.steps.some(
              (step) =>
                record.stepIds.includes(step.stepId) &&
                (["cancelled", "uncertain"].includes(step.state) ||
                  (step.state === "failed" && step.terminal?.terminal.kind !== "failed")),
            ),
        )
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const receipts = this.steps(stored.task).map((step) =>
      this.getProducerTerminal(stored.task, step.id),
    );
    if (receipts.some((receipt) => !receipt)) {
      if (stored.task.state === "queued")
        progressTask(
          this.store,
          stored,
          managerDigest([stored.task.id, stored.task.revision, "remote-working"]),
          {
            state: "waiting_remote",
          },
        );
      return;
    }
    const authority = await this.sourceAuthority(stored);
    const producers = receipts.map((receipt) => ({
      placement: receipt!.placement,
      availability: "available" as const,
      conversation:
        receipt!.terminal.kind === "completed"
          ? receipt!.terminal.witness.conversation
          : receipt!.terminal.receipt.conversation,
    }));
    const localReview = this.store.execution
      .list(stored.task.id)
      .find(
        (record) =>
          record.role === "reviewer" &&
          this.active(record, stored.task) &&
          record.resultRevision === stored.task.resultRevision,
      );
    const remoteReview = this.store.remote
      .list(stored.task.id)
      .find(
        (record) =>
          record.role === "reviewer" &&
          this.activeRemote(record, stored.task) &&
          record.resultRevision === stored.task.resultRevision,
      );
    if (!localReview && !remoteReview) {
      const outputs = await this.ports.inspectResult(stored.task, producers, authority);
      await this.validate(stored.task, authority);
      this.current(authority);
      if (!outputs.length || outputs.some((output) => output.availability !== "available"))
        throw new ManagerError("MANAGER_RESULT_STALE");
      const updated = this.recordResults(stored, outputs, stored.task.id);
      await this.review(updated);
      return;
    }
    if (localReview) {
      if (localReview.phase !== "published") await this.publish(localReview);
      else await this.finishReview(stored.task, localReview, producers, authority);
      return;
    }
    if (
      !remoteReview ||
      (!this.ports.remote?.qualifyReview && !this.ports.remote?.qualifyExecutionReview)
    )
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    await this.finishRemoteReview(remoteReview, stored, producers, authority);
  }

  private async finishRemoteReview(
    remoteReview: ManagerRemoteRecord,
    stored: StoredManagerTask,
    producers: ManagerPlacementInspection[],
    authority: ManagerAuthority,
  ): Promise<void> {
    await this.remoteGraph(remoteReview, stored, authority);
    const current = this.store.remote.get(remoteReview.id)!;
    if (!current.snapshot?.reviewerWitness || !current.snapshot.reviewer || !current.objective)
      return;
    this.assertRemoteReviewerWitness(current, producers);
    if (this.hasReservedNegativeProgress(stored.task, current.id)) {
      await this.deferReservedNegativeProgress(stored.task, current.id, authority);
      return;
    }
    if (this.rejectionRecorded(stored, current.requestId)) return;
    const observed = this.observeCompletedRemoteReview(current, stored, authority);
    const qualify = current.executionReviewDispatch
      ? this.ports.remote!.qualifyExecutionReview
      : this.ports.remote!.qualifyReview;
    if (!qualify) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const review = await qualify(this.remoteInput(current, observed), current.snapshot, authority);
    this.remoteGuards.get(current.id)?.();
    this.current(authority);
    if (
      review.attemptId !== current.requestId ||
      review.resultRevision !== observed.task.resultRevision ||
      managerDigest(review.outputDigests) !==
        managerDigest(observed.task.deliverables.map((output) => output.digest)) ||
      (review.status === "passed" && (!review.turnId || !review.itemId || !review.evidenceDigest))
    )
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    await this.completeReviewed(observed.task, review, current.id, producers, authority);
  }

  /** The finished reviewer turn must be this request's own, from a conversation no producer used. */
  private assertRemoteReviewerWitness(
    record: ManagerRemoteRecord,
    producers: ManagerPlacementInspection[],
  ): void {
    const reviewer = record.snapshot!.reviewer!;
    const witness = record.snapshot!.reviewerWitness!;
    if (
      witness.queueTaskId !== record.requestId ||
      witness.objectiveDigest !== textDigest(record.objective!) ||
      managerDigest(witness.conversation) !== managerDigest(reviewer.conversation) ||
      producers.some((producer) => sameNative(producer, reviewer))
    )
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
  }

  /**
   * A recorded rejection stands until the work is repaired. Qualifying it again would reopen
   * the task and move its revision while a repair is being admitted.
   */
  private rejectionRecorded(stored: StoredManagerTask, attemptId: string): boolean {
    const task = requireTask(this.store, stored.task.id, stored.principalKey).task;
    return (
      task.review?.status === "needs_rework" &&
      task.review.attemptId === attemptId &&
      task.review.resultRevision === task.resultRevision
    );
  }

  /** Disconnect progress is not a new work envelope; restore review only after exact current native completion. */
  private observeCompletedRemoteReview(
    record: ManagerRemoteRecord,
    stored: StoredManagerTask,
    authority: ManagerAuthority,
  ): StoredManagerTask {
    const current = () => {
      const guard = this.remoteGuards.get(record.id);
      const packet = record.reviewDispatch ?? record.executionReviewDispatch;
      if (!guard || !packet) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      guard();
      this.current(authority);
      const latest = this.store.execution.assertApproved(
        stored.task.id,
        stored.principalKey,
        record.proposalRevision,
        record.proposalDigest,
        record.principal.authorityKey,
        stored.executionPlan?.generation ?? 0,
      );
      if (
        latest.task.resultRevision !== record.resultRevision ||
        managerPeerTaskWorkDigest(latest.task) !== managerPeerTaskWorkDigest(packet.sourceTask)
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      return latest;
    };
    const latest = current();
    if (latest.task.state === "needs_input")
      progressTask(
        this.store,
        latest,
        managerDigest([
          record.id,
          latest.task.revision,
          "observed-completed-review",
          record.snapshot!.reviewerWitness!.messageId,
        ]),
        { state: "in_review", failure: undefined },
        () => {
          current();
        },
      );
    current();
    return requireTask(this.store, stored.task.id, stored.principalKey);
  }

  private recordResults(
    stored: StoredManagerTask,
    outputs: ManagerTask["deliverables"],
    key: string,
  ): ManagerTask {
    if (
      stored.executionPlan &&
      (stored.repairContentDigest
        ? managerOutputContentDigest(outputs) === stored.repairContentDigest
        : managerDigest(outputs) === stored.executionPlan.previousOutputsDigest)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    if (
      stored.task.resultRevision > 0 &&
      managerDigest(stored.task.deliverables) === managerDigest(outputs)
    )
      return stored.task;
    return progressTask(this.store, stored, managerDigest([key, stored.task.revision, "results"]), {
      state: "in_review",
      resultRevision: stored.task.resultRevision + 1,
      deliverables: outputs,
    });
  }

  private reviewContext(task: ManagerTask) {
    const effective = this.effective(task);
    const entries = effective.steps.map((step) => this.getProducerTerminal(task, step.id));
    if (
      effective.execution.generation === 0 &&
      !entries.some((entry) => entry?.terminal.kind === "failed")
    )
      return;
    if (entries.some((entry) => !entry)) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    return createManagerPeerExecutionReviewContext(
      {
        proposal: effective.approvedEnvelope,
        generation: effective.execution.generation,
        plan: effective.plan,
      },
      entries as ManagerPeerTerminal[],
    );
  }

  private async review(task: ManagerTask, producer?: ManagerExecutionRecord): Promise<void> {
    const allocation = task.proposal.reviewer;
    const attemptId = queueId(
      task.id,
      task.proposal.revision,
      task.resultRevision,
      "review",
      ...(this.generation(task) ? ["execution-generation", this.generation(task)] : []),
    );
    const stored = requireTask(
      this.store,
      task.id,
      this.store.getManager(task.managerId)!.principalKey,
    );
    const authority = producer
      ? (await this.authority(producer)).authority
      : await this.sourceAuthority(stored);
    const { identity } = this.store.requireManager(task.managerId, authority.principalKey);
    const context = this.reviewContext(task);
    const prepare = context
      ? this.ports.prepareExecutionReviewObjective
      : this.ports.prepareReviewObjective;
    if (!prepare) {
      if (task.review?.status === "unavailable" && task.review.attemptId === attemptId) return;
      const waiting = requireTask(this.store, task.id, authority.principalKey);
      progressTask(
        this.store,
        waiting,
        managerDigest([task.id, task.resultRevision, "review-unavailable"]),
        {
          review: {
            attemptId,
            resultRevision: task.resultRevision,
            status: "unavailable",
            outputDigests: task.deliverables.map((item) => item.digest),
            summary: "Authorized output inspection is unavailable.",
          },
        },
      );
      return;
    }
    const packet = await prepareReviewWithRetry(() =>
      context
        ? this.ports.prepareExecutionReviewObjective!(task, attemptId, authority, context)
        : this.ports.prepareReviewObjective!(task, attemptId, authority),
    );
    await this.validate(task, authority);
    this.current(authority);
    if (allocation.hostId !== this.store.hostId) {
      if (
        !this.ports.remote ||
        (context
          ? !this.ports.remote.startExecutionReview || !this.ports.remote.qualifyExecutionReview
          : !this.ports.remote.startReview || !this.ports.remote.qualifyReview)
      )
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      const record = this.store.remote.reserve({
        taskId: task.id,
        managerId: task.managerId,
        principal: stored.durablePrincipal!,
        proposalRevision: task.proposal.revision,
        proposalDigest: task.proposal.digest,
        role: "reviewer",
        resultRevision: task.resultRevision,
        execution: this.effective(task).execution,
        plan: stored.executionPlan,
        hostId: allocation.hostId,
        projectId: allocation.projectId,
        workspaceId: allocation.workspaceId,
        stepIds: [],
        requestId: attemptId,
        inspectionReceipt: packet.inspectionReceipt,
        objective: packet.objective,
      });
      await this.remoteGraph(record, stored, authority);
      return;
    }
    const parentId = await this.chooseParent([allocation], identity, authority);
    const record = this.store.execution.reserve({
      taskId: task.id,
      managerId: task.managerId,
      principal: stored.durablePrincipal!,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
      role: "reviewer",
      resultRevision: task.resultRevision,
      executionGeneration: this.generation(task),
      execution: this.effective(task).execution,
      parentId,
      requestId: attemptId,
      inspectionDigest: packet.inspectionReceipt.inspectionDigest,
      inspectionReceipt: packet.inspectionReceipt,
      steps: [
        {
          queueTaskId: attemptId,
          specialistId: allocation.specialistId,
          title: allocation.role,
          hostId: allocation.hostId,
          projectId: allocation.projectId,
          workspaceId: allocation.workspaceId,
          resource: allocation.resource,
          objective: packet.objective,
          dependsOn: [],
          dependencyFailure: "block",
          expectedOutputs: [],
          completionCriteria: allocation.criteria,
          state: "prepared",
        },
      ],
    });
    await this.publish(record);
  }

  private async finishReview(
    task: ManagerTask,
    record: ManagerExecutionRecord,
    producers: ManagerPlacementInspection[],
    authority: ManagerAuthority,
  ): Promise<void> {
    const batch = this.ports.queue.store.get(record.parentId, record.requestId);
    if (!batch || !batch.tasks.every((item) => terminal.has(item.phase))) return;
    const queued = batch.tasks[0];
    if (queued.phase !== "completed") throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const input = {
      task,
      reviewer: record.steps[0].inspection!,
      producers,
      queueTask: queued,
      authority,
    };
    const context = this.reviewContext(task);
    if (context && !this.ports.qualifyExecutionReview)
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const review = await prepareReviewWithRetry(() =>
      context
        ? this.ports.qualifyExecutionReview!({ ...input, executionContext: context })
        : this.ports.qualifyReview(input),
    );
    if (
      review.attemptId !== queued.id ||
      review.resultRevision !== task.resultRevision ||
      managerDigest(review.outputDigests) !==
        managerDigest(task.deliverables.map((item) => item.digest))
    )
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    if (review.status === "passed" && (!review.turnId || !review.itemId || !review.evidenceDigest))
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    await this.completeReviewed(task, review, record.id, producers, authority);
  }

  private async completeReviewed(
    task: ManagerTask,
    review: NonNullable<ManagerTask["review"]>,
    recordId: string,
    producers: ManagerPlacementInspection[],
    authority: ManagerAuthority,
  ): Promise<ReviewProgress> {
    await this.validate(task, authority);
    this.current(authority);
    const latest = requireTask(this.store, task.id, authority.principalKey);
    if (
      latest.task.resultRevision !== task.resultRevision ||
      managerDigest(latest.task.deliverables) !== managerDigest(task.deliverables)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    if (review.status !== "passed") {
      if (this.hasReservedNegativeProgress(task, recordId, review))
        return this.deferReservedNegativeProgress(task, recordId, authority, review);
      progressTask(this.store, latest, managerDigest([recordId, "review", review]), {
        state: "needs_input",
        review,
      });
      return "observed";
    }
    const reviewed =
      managerDigest(latest.task.review) === managerDigest(review)
        ? latest.task
        : progressTask(
            this.store,
            latest,
            managerDigest([recordId, latest.task.revision, "passed", review]),
            { state: "in_review", review },
          );
    const reviewedStored = requireTask(this.store, task.id, authority.principalKey);
    this.assertNoAdaptationNativeWork(task.id);
    await this.ports.verifyOutcome(reviewed, task.deliverables, review, authority);
    await this.refreshRemoteCompletionEvidence(reviewedStored, authority);
    const actual = await this.ports.inspectResult(task, producers, authority);
    await this.validate(task, authority);
    this.current(authority);
    if (managerDigest(actual) !== managerDigest(task.deliverables))
      throw new ManagerError("MANAGER_RESULT_STALE");
    if (!this.ports.assertOutcomeCurrent) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    await this.ports.assertOutcomeCurrent(reviewed, actual, review, authority);
    this.current(authority);
    const final = requireTask(this.store, task.id, authority.principalKey);
    if (
      final.task.revision !== reviewedStored.task.revision ||
      final.task.resultRevision !== reviewed.resultRevision
    )
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    progressTask(this.store, final, managerDigest([recordId, "complete", review]), {
      state: "complete",
      review,
    });
    this.clearTimer(task.id);
    return "observed";
  }

  /** A long native outcome does not renew the data observation that preceded it. Only read existing completed graphs. */
  private async refreshRemoteCompletionEvidence(
    stored: StoredManagerTask,
    authority: ManagerAuthority,
  ): Promise<void> {
    const records = this.orderedRemoteRecords(stored.task);
    if (!records.length) return;
    if (!this.ports.remote) throw new ManagerError("MANAGER_UNAVAILABLE");
    const currentTask = () => {
      this.current(authority);
      const latest = this.store.execution.assertApproved(
        stored.task.id,
        stored.principalKey,
        stored.task.proposal.revision,
        stored.task.proposal.digest,
        stored.durablePrincipal!.authorityKey,
        stored.executionPlan?.generation ?? 0,
      );
      if (
        latest.task.revision !== stored.task.revision ||
        managerPeerTaskWorkDigest(latest.task) !== managerPeerTaskWorkDigest(stored.task)
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
    };
    const evidence = (snapshot: ManagerRemoteSnapshot, role: ManagerRemoteRecord["role"]) => {
      // Target progress counters and normalized remaining runtime are not file/native evidence.
      const { taskRevision: _revision, runningDeadline: _deadline, ...exact } = snapshot;
      if (role === "reviewer") return managerDigest(exact);
      // A target shared with the reviewer reports review progress on producer reads too, and the
      // review can finish after that read. The reviewer's own record compares and requalifies it.
      const {
        reviewer: _reviewer,
        reviewerWitness: _witness,
        resumableReviewAttemptId: _resumable,
        ...produced
      } = exact;
      return managerDigest(produced);
    };
    for (const record of records) {
      currentTask();
      this.assertCompletedRemoteRecord(record, stored);
      const observed = await this.ports.remote.read(this.remoteInput(record, stored), authority);
      currentTask();
      if (!observed) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      observed.assertCurrent();
      this.validateRemote(observed.snapshot, stored, record);
      if (evidence(observed.snapshot, record.role) !== evidence(record.snapshot!, record.role))
        throw new ManagerError("MANAGER_RESULT_STALE");
      this.store.remote.observe(record.id, observed.snapshot);
      this.remoteGuards.set(record.id, observed.assertCurrent);
      this.remoteTerminalGuards.set(
        record.id,
        observed.assertTerminalCurrent ?? observed.assertCurrent,
      );
      if (record.role === "reviewer") {
        const qualify = record.executionReviewDispatch
          ? this.ports.remote.qualifyExecutionReview
          : this.ports.remote.qualifyReview;
        if (!qualify || stored.task.review?.status !== "passed")
          throw new ManagerError("MANAGER_REVIEW_REQUIRED");
        const review = await qualify(
          this.remoteInput(record, stored),
          observed.snapshot,
          authority,
        );
        currentTask();
        observed.assertCurrent();
        if (managerDigest(review) !== managerDigest(stored.task.review))
          throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      }
    }
    currentTask();
    for (const record of records) this.remoteGuards.get(record.id)!();
  }

  private assertCompletedRemoteRecord(
    record: ManagerRemoteRecord,
    stored: StoredManagerTask,
  ): void {
    if (
      record.phase !== "published" ||
      !record.snapshot ||
      managerDigest(record.principal) !== managerDigest(stored.durablePrincipal) ||
      (record.role === "producer" &&
        record.stepIds.some(
          (id) =>
            !record.snapshot!.steps.some(
              (row) =>
                row.stepId === id &&
                (row.state === "ready" || row.terminal?.terminal.kind === "failed"),
            ),
        )) ||
      (record.role === "reviewer" &&
        (record.resultRevision !== stored.task.resultRevision ||
          !record.snapshot.reviewerWitness ||
          (!record.reviewDispatch && !record.executionReviewDispatch)))
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  }

  private deadline(taskId: string): number | undefined {
    const all = this.store.execution.list(taskId);
    const remotes = this.store.remote.list(taskId);
    const owner = all[0] ?? remotes[0];
    if (!owner) return;
    const task = requireTask(this.store, taskId, owner.principal.principalKey).task;
    const values = all
      .filter((record) => record.proposalRevision === task.proposal.revision)
      .flatMap((record) => (record.runningDeadline === undefined ? [] : [record.runningDeadline]));
    values.push(
      ...remotes
        .filter((record) => record.proposalRevision === task.proposal.revision)
        .flatMap((record) =>
          record.snapshot?.runningDeadline === undefined ? [] : [record.snapshot.runningDeadline],
        ),
    );
    return values.length ? Math.min(...values) : undefined;
  }

  private armRemoteDeadline(task: ManagerTask): void {
    const deadline = this.deadline(task.id);
    if (deadline === undefined) return;
    this.clearTimer(task.id);
    const timer = setTimeout(
      () => {
        void this.expire(task.id).catch((error) =>
          this.failure(task.id, error, task.proposal.revision),
        );
      },
      Math.max(1, deadline - Date.now()),
    );
    timer.unref?.();
    this.timers.set(task.id, timer);
  }

  private armDeadline(record: ManagerExecutionRecord, task: ManagerTask, startedAt?: number): void {
    const seconds = task.proposal.limits.runningSeconds;
    if (seconds === null) return;
    let deadline = this.deadline(task.id);
    if (deadline === undefined && startedAt === undefined) return;
    deadline ??= this.store.execution.startDeadline(record.id, seconds, startedAt!);
    this.clearTimer(task.id);
    const timer = setTimeout(
      () => {
        void this.expire(task.id).catch((error) =>
          this.failure(task.id, error, task.proposal.revision),
        );
      },
      Math.max(1, deadline - Date.now()),
    );
    timer.unref?.();
    this.timers.set(task.id, timer);
  }
  private clearTimer(taskId: string): void {
    clearTimeout(this.timers.get(taskId));
    this.timers.delete(taskId);
  }

  private async checkCost(task: ManagerTask, authority: ManagerAuthority): Promise<void> {
    if (task.proposal.limits.reportedCostUsd === null) return;
    const cost = await this.ports.readReportedCost?.(task, authority);
    this.current(authority);
    if (!cost?.usable || !Number.isFinite(cost.reportedCostUsd))
      throw new ManagerError("MANAGER_UNAVAILABLE");
    if (cost.reportedCostUsd >= task.proposal.limits.reportedCostUsd) {
      await this.cancel(task.id, authority);
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    }
  }

  private async expire(taskId: string): Promise<void> {
    const records = this.store.execution.list(taskId);
    const owner = records[0] ?? this.store.remote.list(taskId)[0];
    if (!owner) return;
    const task = requireTask(this.store, taskId, owner.principal.principalKey).task;
    const record = records.find((item) => this.active(item, task));
    if (this.stopped) return;
    const authority = record
      ? (await this.authority(record)).authority
      : await this.sourceAuthority(requireTask(this.store, taskId, owner.principal.principalKey));
    await this.cancel(taskId, authority);
    const stored = requireTask(this.store, taskId, authority.principalKey);
    if (!retired.has(stored.task.state))
      progressTask(this.store, stored, managerDigest([taskId, "deadline"]), {
        state: "needs_input",
        failure: {
          code: "MANAGER_UNAVAILABLE",
          message: "The approved running time limit was reached.",
        },
      });
  }

  async cancel(taskId: string, authority: ManagerAuthority): Promise<void> {
    this.clearTimer(taskId);
    for (const remote of this.store.remote.list(taskId)) {
      if (remote.principal.principalKey !== authority.principalKey)
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      if (remote.phase === "cancelled") continue;
      const stored = requireTask(this.store, taskId, authority.principalKey);
      if (!this.ports.remote) throw new ManagerError("MANAGER_UNAVAILABLE");
      await this.ports.remote.cancel(this.remoteInput(remote, stored), authority);
      this.store.remote.mark(remote.id, "cancelled");
      this.remoteGuards.delete(remote.id);
      this.remoteTerminalGuards.delete(remote.id);
    }
    for (const record of this.store.execution.list(taskId)) {
      if (record.principal.principalKey !== authority.principalKey)
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      if (record.phase === "cancelled") continue;
      const batch = this.ports.queue.store.get(record.parentId, record.requestId);
      this.store.execution.mark(record.id, "cancelled");
      if (!batch) continue;
      this.ports.queue.cancelWaiting(batch.parentId, batch.requestId, batch.revision);
      for (const task of batch.tasks.filter((item) => item.phase === "running" && item.messageId)) {
        this.current(authority);
        await this.ports.interrupt(
          { taskId, agentId: task.agentId, clientMessageId: task.messageId! },
          authority,
        );
      }
    }
  }

  private async recordWitness(witness: ManagerExecutionWitness): Promise<void> {
    const record = this.store.execution
      .list()
      .find(
        (item) =>
          item.parentId === witness.parentId &&
          item.requestId === witness.requestId &&
          item.steps.some((step) => step.queueTaskId === witness.queueTaskId),
      );
    if (!record) throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const { authority } = await this.authority(record);
    this.current(authority);
    const batch = this.ports.queue.store.get(record.parentId, record.requestId);
    const queued = batch?.tasks.find((task) => task.id === witness.queueTaskId);
    if (queued?.phase !== "running" || queued.messageId !== witness.messageId)
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    this.store.execution.recordWitness(witness);
    const step = record.steps.find((item) => item.queueTaskId === witness.queueTaskId)!;
    if (record.role === "reviewer") {
      const reviewer = {
        placement: step.inspection!.placement,
        availability: "available" as const,
        conversation: witness.conversation,
      };
      const producers = this.store.execution
        .list(record.taskId)
        .filter((item) => item.role === "producer")
        .flatMap((item) => item.steps.map((s) => s.inspection!));
      if (producers.some((producer) => sameNative(producer, reviewer)))
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    }
    this.store.bindConversation(
      step.specialistId,
      witness.agentId,
      witness.conversation,
      authority.principalKey,
    );
  }

  private async recordFailure(receipt: ManagerExecutionFailureReceipt): Promise<void> {
    const record = this.store.execution
      .list()
      .find(
        (graph) =>
          graph.parentId === receipt.parentId &&
          graph.requestId === receipt.requestId &&
          graph.steps.some((step) => step.queueTaskId === receipt.queueTaskId),
      );
    if (!record) throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const { authority } = await this.authority(record);
    this.current(authority);
    const queued = this.ports.queue.store
      .get(record.parentId, record.requestId)
      ?.tasks.find((task) => task.id === receipt.queueTaskId);
    if (
      queued?.phase !== "running" ||
      queued.messageId !== receipt.messageId ||
      queued.agentId !== receipt.agentId
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    this.store.execution.recordFailureReceipt(receipt);
    this.current(authority);
  }

  private hasSingleStepDependencyGuard(
    step: ManagerProposal["steps"][number] | undefined,
    dependencyStepIds: readonly string[],
  ): boolean {
    return Boolean(step && dependencyStepIds.length === 1 && dependencyStepIds[0] === step.id);
  }

  private async prepareDispatchContext(
    input: Parameters<NonNullable<ManagerQueueHooks["prepareDispatchContext"]>>[0],
    assertCurrent: () => void,
  ) {
    assertCurrent();
    const record = this.store.execution
      .list()
      .find(
        (graph) =>
          graph.parentId === input.parentId &&
          graph.requestId === input.requestId &&
          graph.steps.some((step) => step.queueTaskId === input.queueTaskId),
      );
    if (!record) throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const { authority, rootAuthority, dependencyStepIds, task } = await this.authority(record);
    const stored = requireTask(this.store, task.id, authority.principalKey);
    const effective = managerEffectiveExecution(stored);
    const step = effective.steps.find(
      (candidate) => this.producerId(task, candidate.id) === input.queueTaskId,
    );
    const dependencyIds = step?.dependencyIds ?? [];
    const external =
      record.executionDispatch?.dependencies.filter((entry) =>
        dependencyIds.includes(entry.stepId),
      ) ?? [];
    let entries: ManagerPeerTerminal[] = [];
    if (record.role === "producer" && stored.delegation)
      entries = [
        ...external,
        ...dependencyIds
          .filter((id) => !external.some((entry) => entry.stepId === id))
          .flatMap((id) => {
            const local = effective.steps.find((candidate) => candidate.id === id);
            if (local?.hostId !== this.store.hostId) return [];
            const receipt = this.getProducerTerminal(task, id);
            return receipt ? [receipt] : [];
          }),
      ];
    else if (record.role === "producer")
      entries = this.dependencyTerminals(task, step ? [step] : []);
    // The batch guard already covers a single-step graph. A narrower step in a
    // multi-step graph still needs its own capture, rooted below all frame guards.
    const covered = this.hasSingleStepDependencyGuard(step, dependencyStepIds);
    this.current(authority);
    const dependencies =
      record.role === "producer" &&
      step &&
      !covered &&
      (stored.delegation ||
        this.distributed(task) ||
        entries.some((entry) => entry.terminal.kind === "failed"))
        ? await this.dependencyGuard(stored, [step], rootAuthority)
        : undefined;
    const guard = () => {
      assertCurrent();
      this.current(authority);
      dependencies?.assertCurrent();
      this.store.execution.assertApproved(
        task.id,
        stored.principalKey,
        task.proposal.revision,
        task.proposal.digest,
        record.principal.authorityKey,
        effective.execution.generation,
      );
    };
    guard();
    const modern =
      effective.execution.generation > 0 ||
      entries.some((entry) => entry.terminal.kind === "failed");
    const text = modern ? managerDependencyContext(effective.steps, entries) : "";
    const digest = managerDispatchContextDigest(text);
    if (modern)
      this.store.execution.saveDispatchContext({
        executionId: record.id,
        queueTaskId: input.queueTaskId,
        execution: effective.execution,
        terminals: entries,
        text,
        digest,
      });
    guard();
    return { text, digest, assertCurrent: guard };
  }

  private async associateInitialized(
    input: Parameters<NonNullable<ManagerQueueHooks["associateInitialized"]>>[0],
  ): Promise<void> {
    const record = this.store.execution
      .list()
      .find(
        (graph) =>
          graph.parentId === input.parentId &&
          graph.requestId === input.requestId &&
          ["published", "staging"].includes(graph.phase) &&
          graph.contracts &&
          graph.steps.some(
            (step) =>
              step.queueTaskId === input.queueTaskId &&
              step.inspection?.placement.agentId === input.agentId,
          ),
      );
    if (!record) throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const queued = this.ports.queue.store
      .get(record.parentId, record.requestId)
      ?.tasks.find((task) => task.id === input.queueTaskId && task.agentId === input.agentId);
    // Queue can begin loading between its durable enqueue and our acknowledgement. Its exact lease is the owner in that window.
    if (!queued?.lease || !["leased", "initializing"].includes(queued.phase))
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const { task, authority } = await this.authority(record);
    const step = record.steps.find((candidate) => candidate.queueTaskId === input.queueTaskId)!;
    if (input.conversation.provider !== step.resource.provider)
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const inspection = {
      placement: step.inspection!.placement,
      availability: "available" as const,
      conversation: input.conversation,
    };
    if (record.role === "reviewer") {
      let producers: ManagerPlacementInspection[];
      if (record.reviewDispatch || record.executionReviewDispatch) {
        const stored = requireTask(this.store, task.id, authority.principalKey);
        const current = record.executionReviewDispatch
          ? await this.ports.delegated!.validateExecutionReview?.(
              stored.delegation!,
              record.executionReviewDispatch,
              authority,
            )
          : await this.ports.delegated!.validateReview(
              stored.delegation!,
              record.reviewDispatch!,
              authority,
            );
        if (!current) throw new ManagerError("MANAGER_UNAVAILABLE");
        current.assertCurrent();
        producers = current.producers;
      } else if (this.distributed(task)) {
        producers = this.steps(task).map((producer) => {
          const receipt = this.getProducerTerminal(task, producer.id);
          if (!receipt) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
          return {
            placement: receipt.placement,
            availability: "available" as const,
            conversation:
              receipt.terminal.kind === "completed"
                ? receipt.terminal.witness.conversation
                : receipt.terminal.receipt.conversation,
          };
        });
      } else {
        producers = this.store.execution
          .list(task.id)
          .filter(
            (graph) =>
              graph.role === "producer" && graph.proposalRevision === task.proposal.revision,
          )
          .flatMap((graph) => graph.steps.map((producer) => producer.inspection!));
      }
      if (producers.some((producer) => sameNative(producer, inspection)))
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    }
    this.current(authority);
    this.store.execution.associate(record.id, step.queueTaskId, inspection);
    this.store.bindConversation(
      step.specialistId,
      input.agentId,
      input.conversation,
      authority.principalKey,
    );
  }

  async restore(): Promise<void> {
    if (this.stopped) return;
    this.subscribeRemote();
    for (const stored of this.store.listApprovedPeerTasks()) {
      if (
        !retired.has(stored.task.state) &&
        !this.store.execution.list(stored.task.id).length &&
        !this.store.remote.list(stored.task.id).length
      )
        this.schedule(stored.task.id, stored.task.proposal.revision);
    }
    for (const record of this.store.remote.list()) {
      const task = requireTask(this.store, record.taskId, record.principal.principalKey).task;
      if (
        !retired.has(task.state) &&
        record.proposalRevision === task.proposal.revision &&
        record.phase !== "cancelled"
      ) {
        this.armRemoteDeadline(task);
        this.schedule(task.id, task.proposal.revision);
      }
    }
    for (const record of this.store.execution.list()) {
      if (this.stopped) return;
      const task = requireTask(this.store, record.taskId, record.principal.principalKey).task;
      if (
        retired.has(task.state) ||
        record.proposalRevision !== task.proposal.revision ||
        record.phase === "cancelled" ||
        record.phase === "uncertain"
      )
        continue;
      this.armDeadline(record, task);
      if (record.phase === "published") {
        const batch = this.ports.queue.store.get(record.parentId, record.requestId);
        if (batch) this.observed(batch);
      }
    }
  }
  coordinatorIdle(agentId: string): void {
    if (this.stopped) return;
    for (const record of this.store.remote.list()) {
      const manager = this.store.requireManager(
        record.managerId,
        record.principal.principalKey,
      ).identity;
      const task = requireTask(this.store, record.taskId, record.principal.principalKey).task;
      if (
        manager.agentId === agentId &&
        task.review?.status === "passed" &&
        !retired.has(task.state)
      )
        this.schedule(task.id, task.proposal.revision);
    }
    for (const record of this.store.execution
      .list()
      .filter((item) => item.role === "producer" && item.phase === "published")) {
      const { identity } = this.store.requireManager(
        record.managerId,
        record.principal.principalKey,
      );
      if (identity.agentId !== agentId) continue;
      const task = requireTask(this.store, record.taskId, record.principal.principalKey).task;
      if (
        retired.has(task.state) ||
        task.proposal.revision !== record.proposalRevision ||
        task.review?.status !== "passed"
      )
        continue;
      const batch = this.ports.queue.store.get(record.parentId, record.requestId);
      if (batch) this.observed(batch);
    }
  }
  async settled(): Promise<void> {
    while (this.pending.size) await Promise.allSettled(this.pending.values());
  }
  suspendDelegatedGrant(grantId: string): void {
    if (this.stopped) return;
    const taskIds = new Set(
      this.store.execution
        .list()
        .filter(
          (record) =>
            this.store.getTask(record.taskId, record.principal.principalKey)?.delegation?.binding
              .grantId === grantId,
        )
        .map((record) => record.taskId),
    );
    for (const taskId of taskIds) {
      const graphs = this.store.execution.list(taskId);
      const stored = requireTask(this.store, taskId, graphs[0].principal.principalKey);
      if (!stored.delegation || !this.ports.delegated) continue;
      for (const graph of graphs) {
        let receipt: ManagerSuspension | null = null;
        const batch = this.ports.queue.cancelWaitingForSuspension(graph.parentId, graph.requestId, {
          beforeCancel: (before) => {
            receipt = this.store.suspensions.reserve(graph, stored, before);
          },
          afterCancel: (after) => {
            if (receipt) this.store.suspensions.prove(receipt.id, after);
          },
        });
        for (const run of this.suspendedRuns(graph, batch)) {
          if (this.suspendedMessages.get(run.agentId) === run.clientMessageId) continue;
          this.suspendedMessages.set(run.agentId, run.clientMessageId);
          const cleanup = this.ports.delegated
            .interruptSuspended(stored.delegation, {
              taskId,
              agentId: run.agentId,
              clientMessageId: run.clientMessageId,
            })
            .catch((error) => {
              if (this.suspendedMessages.get(run.agentId) === run.clientMessageId)
                this.suspendedMessages.delete(run.agentId);
              this.failure(taskId, error, stored.task.proposal.revision);
            });
          const old = this.pending.get(taskId) ?? Promise.resolve();
          const next = Promise.allSettled([old, cleanup]).then(() => undefined);
          this.pending.set(taskId, next);
          void next.finally(() => {
            if (this.pending.get(taskId) === next) this.pending.delete(taskId);
          });
        }
      }
      if (!retired.has(stored.task.state))
        progressTask(
          this.store,
          stored,
          managerDigest([taskId, stored.task.revision, "lease-suspended"]),
          {
            state: "needs_input",
            failure: {
              code: "MANAGER_ACCESS_DENIED",
              message: "The connected computer's current task authority is unavailable.",
            },
          },
        );
    }
  }

  private suspendedRuns(
    graph: ManagerExecutionRecord,
    batch: QueuedTaskBatch | null,
  ): { agentId: string; clientMessageId: string }[] {
    if (batch)
      return batch.tasks
        .filter((task) => task.phase === "running" && task.messageId)
        .map((task) => ({ agentId: task.agentId, clientMessageId: task.messageId! }));
    // The closed queue cannot grant admission. Only a captured actual turn can request exact-message cleanup.
    return [...this.running.values()]
      .filter(
        (run) =>
          run.parentId === graph.parentId &&
          run.requestId === graph.requestId &&
          graph.steps.some(
            (step) =>
              step.queueTaskId === run.queueTaskId &&
              step.inspection?.placement.agentId === run.agentId,
          ),
      )
      .map((run) => ({ agentId: run.agentId, clientMessageId: run.messageId }));
  }
  shouldPreserveRunOnCreatorRevocation(agentId: string, revokedPrincipalId: string): boolean {
    if (this.stopped) return false;
    const run = this.running.get(agentId);
    if (!run) return false;
    try {
      run.assertCurrent();
      const record = this.store.execution
        .list()
        .find(
          (graph) =>
            graph.parentId === run.parentId &&
            graph.requestId === run.requestId &&
            ["published", "staging"].includes(graph.phase) &&
            graph.contracts &&
            graph.steps.some(
              (step) =>
                step.queueTaskId === run.queueTaskId &&
                step.inspection?.placement.agentId === agentId,
            ),
        );
      if (
        !record ||
        !record.principal.principalId ||
        record.principal.principalId === revokedPrincipalId
      )
        return false;
      this.store.execution.assertApproved(
        record.taskId,
        record.principal.principalKey,
        record.proposalRevision,
        record.proposalDigest,
        record.principal.authorityKey,
      );
      const queued = this.ports.queue.store
        .get(run.parentId, run.requestId)
        ?.tasks.find((task) => task.id === run.queueTaskId);
      if (queued?.phase !== "running" || queued.messageId !== run.messageId) return false;
      run.assertCurrent();
      return true;
    } catch {
      return false;
    }
  }
  isManagerExecutionRecovery(
    agentId: string,
    recovery: { turnId?: string; clientMessageId?: string },
  ): boolean {
    for (const graph of this.store.execution.list()) {
      const batch = this.ports.queue.store.get(graph.parentId, graph.requestId);
      for (const step of graph.steps.filter(
        (item) => item.inspection?.placement.agentId === agentId,
      )) {
        const queued = batch?.tasks.find(
          (task) => task.id === step.queueTaskId && task.agentId === agentId,
        );
        if (!queued?.messageId) continue;
        const witness = this.store.getExecutionWitness(
          queued.id,
          queued.messageId,
          graph.principal.principalKey,
        );
        if (recovery.clientMessageId === queued.messageId) {
          // Queue ownership survives a crash before its terminal/native proof; it does not qualify success.
          if (!witness || !recovery.turnId || witness.turnId === recovery.turnId) return true;
        } else if (
          !recovery.clientMessageId &&
          recovery.turnId &&
          witness?.turnId === recovery.turnId
        )
          return true;
      }
    }
    return false;
  }
  dispose(): void {
    this.stopped = true;
    for (const claim of this.adaptationClaims.values())
      claim.cancel(new ManagerError("MANAGER_UNAVAILABLE"));
    this.unsubscribeRemote?.();
    this.unsubscribeRemote = undefined;
    this.remoteGuards.clear();
    this.remoteTerminalGuards.clear();
    this.running.clear();
    this.suspendedMessages.clear();
    for (const id of this.timers.keys()) this.clearTimer(id);
  }
}
