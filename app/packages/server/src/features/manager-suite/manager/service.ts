import {
  ManagerIdentitySchema,
  ManagerInputSchema,
  ManagerProposalSchema,
  ManagerScopeSchema,
  ManagerSnapshotSchema,
  ManagerTaskSchema,
  ManagerTeamEditSchema,
  type ManagerIdentity,
  type ManagerPlacement,
  type ManagerScope,
  type ManagerSnapshot,
  type ManagerSupport,
  type ManagerTeam,
  type ManagerTeamEdit,
  type ManagerInput,
  type ManagerProposal,
  type ManagerProposalEdit,
  type ManagerProjectContext,
  type ManagerResourceSelection,
  type ManagerLimits,
  type ManagerSourceEvidence,
  type ManagerTask,
} from "@getpaseo/protocol/manager";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";
import { ManagerStore, type ConversationBinding, type StoredManagerTask } from "./store.js";
import type {
  ManagerDurablePrincipal,
  ManagerExecutionPorts,
  ManagerQueueHooks,
  ManagerFailedProducerReceipt,
} from "./execution-types.js";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";
import { ManagerExecutionController } from "./execution.js";
import type { ManagerAdaptationAdmission } from "./adaptation-admission.js";
import type { ManagerExecutionObservationCapture } from "./execution-observations.js";
import {
  managerEffectiveExecution,
  managerOutputContentDigest,
  type ManagerEffectiveExecution,
} from "./effective-execution.js";
import { admitManagerDelegatedExecution } from "./delegated-execution.js";
import type {
  ManagerPeerTerminal,
  ManagerPeerExecutionDispatch,
  ManagerPeerExecutionPlanPacket,
  ManagerPeerExecutionReviewDispatch,
} from "../manager-peer-execution/index.js";
import {
  approveTask,
  cancelTask,
  proposeTask,
  requireTask,
  updateTaskProposal,
  progressTask,
} from "./task-mutations.js";
import { managerGraphGroups } from "./graph.js";
import { QueuedTaskContractSchema } from "../../../server/agent/multitask-team/index.js";
import {
  createManagerDelegation,
  assertManagerDelegation,
  managerDelegatedProjection,
} from "./delegation.js";
import { ManagerPeerError, type ManagerPeerAuthority } from "../manager-peer/index.js";
import type { ManagerPeerPayload } from "@getpaseo/protocol/manager-peer";
import type { ManagerSourceTerminal } from "./source-terminal/index.js";
import {
  ManagerRemoteSnapshotSchema,
  type ManagerRemoteSnapshot,
  type ManagerRemoteInput,
} from "./remote-execution.js";
import {
  validateManagerPeerReviewDispatch,
  type ManagerPeerReviewDispatch,
} from "../manager-peer-evidence/index.js";
import {
  validateManagerPeerExecutionDispatch,
  validateManagerPeerExecutionReviewDispatch,
} from "../manager-peer-execution/index.js";
import type { ManagerProjectPorts, ManagerProjectReservation } from "./project-creation.js";
import {
  ManagerAdaptationInputSchema,
  ManagerExecutionPlanSchema,
  assertManagerAdaptation,
  type ManagerAdaptationInput,
} from "./adaptation.js";

/** Captured by the host authorization owner, never constructed from wire labels. */
export interface ManagerAuthority {
  principalKey: string;
  requestId: string;
  origin?: "user" | "coordinator" | "continuation" | "delegated";
  durablePrincipal?: ManagerDurablePrincipal;
  /** Request delivery lifetime only; restored continuation authority supplies its own lifetime. */
  signal?: AbortSignal;
  assertCurrent(): void;
  recheck(): Promise<void>;
  assertScope(scope: ManagerScope): void;
}
export type PlacementAvailability = NonNullable<ManagerPlacement["availability"]>;
export interface ManagerPlacementInspection {
  placement: ManagerPlacement;
  availability: PlacementAvailability;
  conversation?: ConversationBinding;
}
export interface ManagerServicePorts {
  store: ManagerStore;
  /** Reads the current project chat. It must never allocate a replacement. */
  resolveProject(
    scope: Extract<ManagerScope, { kind: "project" }>,
    authority: ManagerAuthority,
  ): Promise<ManagerPlacementInspection>;
  /** Uses the existing authorized Chats/conversation owner, without an initial provider turn. */
  allocateHost(
    input: {
      managerId: string;
      onCreated(anchor: { agentId: string; workspaceId: string }): Promise<void>;
    },
    authority: ManagerAuthority,
  ): Promise<{ agentId: string; workspaceId: string }>;
  inspectManager(
    identity: ManagerIdentity,
    authority: ManagerAuthority,
  ): Promise<{
    agentId: string;
    workspaceId: string;
    availability: PlacementAvailability;
  }>;
  inspectPlacement(
    placement: ManagerPlacement,
    authority: ManagerAuthority,
  ): Promise<ManagerPlacementInspection>;
  support?(): ManagerSupport;
  projectCatalog?(
    scope: ManagerScope,
    authority: ManagerAuthority,
  ): Promise<ManagerProjectContext[]>;
  authorizeProjectContext?(
    context: ManagerProjectContext,
    scope: ManagerScope,
    authority: ManagerAuthority,
  ): Promise<void>;
  discoverResources?(
    scope: ManagerScope,
    authority: ManagerAuthority,
  ): Promise<{ resources: ManagerResourceSelection[]; limits: ManagerLimits; incomplete: boolean }>;
  readSelectedKnowledge?(
    manager: ManagerIdentity,
    sourceIds: string[],
    authority: ManagerAuthority,
  ): Promise<ManagerSourceEvidence[]>;
  /** Actual selected-source readers overwrite all client/model supplied evidence. */
  prepareProposal?(
    manager: ManagerIdentity,
    proposal: ManagerProposal,
    authority: ManagerAuthority,
  ): Promise<ManagerProposal>;
  execution?: ManagerExecutionPorts;
  projects?: ManagerProjectPorts;
  filterTaskForDelivery?(
    task: ManagerTask,
    manager: ManagerIdentity,
    authority: ManagerAuthority,
  ): Promise<ManagerTask>;
  assertDeliveryCurrent(
    manager: ManagerIdentity,
    tasks: ManagerTask[],
    authority: ManagerAuthority,
    projects: ManagerProjectContext[],
  ): void;
}

function samePlacement(left: ManagerPlacement, right: ManagerPlacement): boolean {
  const fixedLeft = { ...left };
  const fixedRight = { ...right };
  delete fixedLeft.availability;
  delete fixedRight.availability;
  delete fixedLeft.predecessorAgentId;
  delete fixedRight.predecessorAgentId;
  return managerDigest(fixedLeft) === managerDigest(fixedRight);
}
const metadataOnlySupport: ManagerSupport = {
  coordinatorSupported: false,
  backgroundSupported: false,
  remoteSupported: false,
  supportedProviders: [],
  reasons: ["Manager execution is not yet available on this host."],
};

function canonicalSteps(steps: ManagerProposalEdit["steps"]): ManagerProposalEdit["steps"] {
  return steps.map((step) => ({
    ...step,
    objective: QueuedTaskContractSchema.shape.objective.parse(step.objective),
  }));
}

function assertExecutionActive(task: ManagerTask): void {
  if (["cancelled", "complete", "failed", "uncertain"].includes(task.state))
    throw new ManagerError("MANAGER_RESULT_STALE");
}

/** Resolves and presents durable metadata; does not own provider execution or a queue. */
export class ManagerService {
  private readonly resolving = new Map<string, Promise<ManagerIdentity>>();
  private readonly execution?: ManagerExecutionController;
  private readonly creatingProjects = new Map<string, Promise<void>>();
  private stopped = false;
  private readonly contextVersions = new WeakMap<ManagerProjectContext, string>();

  constructor(private readonly ports: ManagerServicePorts) {
    if (ports.execution)
      this.execution = new ManagerExecutionController(
        ports.store,
        ports.execution,
        ports.inspectPlacement,
        (task, authority) => this.validateApproved(task, authority),
        async (taskId, principalKey) => {
          await this.ensureApprovedProject(requireTask(ports.store, taskId, principalKey).task);
          await this.execution!.dispatch(taskId, principalKey);
        },
      );
  }

  getQueueHooks(): ManagerQueueHooks | undefined {
    return this.execution?.hooks;
  }

  /** Original current approver only. Missing receipts cannot be synthesized from a public terminal state. */
  getSourceTerminal(
    taskId: string,
    authority: ManagerAuthority,
  ): {
    terminal: ManagerSourceTerminal;
    task: ManagerTask;
    manager: ManagerIdentity;
    assertCurrent(): void;
  } {
    if (this.stopped) throw new ManagerError("MANAGER_UNAVAILABLE");
    authority.signal?.throwIfAborted();
    authority.assertCurrent();
    const stored = requireTask(this.ports.store, taskId, authority.principalKey);
    const { identity } = this.ports.store.requireManager(
      stored.task.managerId,
      authority.principalKey,
    );
    authority.assertScope(identity.scope);
    if (
      !stored.durablePrincipal ||
      managerDigest(stored.durablePrincipal) !== managerDigest(authority.durablePrincipal)
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    const terminal = this.ports.store.getSourceTerminal(taskId, authority.principalKey);
    if (!terminal) throw new ManagerError("MANAGER_UNAVAILABLE");
    const assertCurrent = () => {
      authority.signal?.throwIfAborted();
      authority.assertCurrent();
      authority.assertScope(identity.scope);
      const current = requireTask(this.ports.store, taskId, authority.principalKey);
      if (
        managerDigest(current.durablePrincipal) !== managerDigest(authority.durablePrincipal) ||
        managerDigest(this.ports.store.getSourceTerminal(taskId, authority.principalKey)) !==
          managerDigest(terminal)
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      authority.assertCurrent();
    };
    assertCurrent();
    return { terminal, task: stored.task, manager: identity, assertCurrent };
  }

  /** Actual completed step identity for host evidence composition; never authorizes a new run. */
  getEffectiveExecution(
    taskId: string,
    authority: ManagerAuthority,
  ): ManagerEffectiveExecution & { assertCurrent(): void } {
    if (this.stopped) throw new ManagerError("MANAGER_UNAVAILABLE");
    authority.assertCurrent();
    const stored = requireTask(this.ports.store, taskId, authority.principalKey);
    const { identity } = this.ports.store.requireManager(
      stored.task.managerId,
      authority.principalKey,
    );
    authority.assertScope(identity.scope);
    const value = managerEffectiveExecution(stored);
    const assertCurrent = () => {
      authority.signal?.throwIfAborted();
      authority.assertCurrent();
      authority.assertScope(identity.scope);
      const current = requireTask(this.ports.store, taskId, authority.principalKey);
      if (
        managerDigest([
          current.task.managerId,
          current.task.request,
          current.task.outcome,
          current.task.approved,
          current.durablePrincipal,
        ]) !==
          managerDigest([
            stored.task.managerId,
            stored.task.request,
            stored.task.outcome,
            stored.task.approved,
            stored.durablePrincipal,
          ]) ||
        (["cancelled", "complete", "failed", "uncertain"].includes(current.task.state) &&
          current.task.state !== stored.task.state) ||
        managerDigest(managerEffectiveExecution(current).execution) !==
          managerDigest(value.execution)
      )
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
    };
    assertCurrent();
    return { ...value, assertCurrent };
  }

  /** Trusted native reader only: fresh status observation, never execution or journal publication. */
  async readExecutionObservations(
    task: ManagerTask,
    authority: ManagerAuthority,
    previous?: ManagerExecutionObservationCapture,
  ): Promise<ManagerExecutionObservationCapture> {
    if (this.stopped || !this.execution) throw new ManagerError("MANAGER_UNAVAILABLE");
    const captured = await this.execution.readExecutionObservations(task, authority, previous);
    if (this.stopped) throw new ManagerError("MANAGER_UNAVAILABLE");
    captured.assertCurrent();
    return captured;
  }

  /** Trusted metadata fence for an opaque admission; it never calls native observation guards. */
  assertAdaptationMetadataCurrent(
    admission: ManagerAdaptationAdmission,
    task: ManagerTask,
  ): "before" | "applied" {
    if (this.stopped || !this.execution) throw new ManagerError("MANAGER_UNAVAILABLE");
    return this.execution.assertAdaptationMetadataCurrent(admission, task);
  }

  getProducerTerminal(
    taskId: string,
    stepId: string,
    authority: ManagerAuthority,
  ): ManagerPeerTerminal | undefined {
    if (!this.execution) throw new ManagerError("MANAGER_UNAVAILABLE");
    const current = this.getEffectiveExecution(taskId, authority);
    const stored = requireTask(this.ports.store, taskId, authority.principalKey);
    if (managerDigest(stored.durablePrincipal) !== managerDigest(authority.durablePrincipal))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    if (
      stored.delegation &&
      !managerDelegatedProjection(stored.delegation).steps.some((step) => step.id === stepId)
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const terminal = this.execution.getProducerTerminal(current.task, stepId);
    current.assertCurrent();
    return terminal;
  }

  getExecutionOperationForProof(
    input: { recordId: string; operation: string; requestId: string; packetDigest?: string },
    authority: ManagerAuthority,
  ) {
    const record = this.ports.store.remote.get(input.recordId);
    if (
      !record ||
      record.principal.principalKey !== authority.principalKey ||
      managerDigest(record.principal) !== managerDigest(authority.durablePrincipal)
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    const effective = this.getEffectiveExecution(record.taskId, authority);
    assertExecutionActive(effective.task);
    if (
      (record.execution &&
        managerDigest(record.execution) !== managerDigest(effective.execution)) ||
      (!record.execution && effective.execution.generation !== 0)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    const packet =
      input.operation === "applyExecutionPlan"
        ? this.ports.store.remote.readExecutionPlan(record.id, authority.principalKey)
        : this.ports.store.remote.readExecutionDispatch(record.id, authority.principalKey);
    if (input.operation === "associateExecution") {
      if (
        input.packetDigest !== undefined ||
        record.associationRequestId !== input.requestId ||
        record.phase !== "reserved"
      )
        throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    } else {
      const operation = this.ports.store.remote.getExecutionOperation(
        record.id,
        input.requestId,
        authority.principalKey,
      );
      if (
        !packet ||
        !operation ||
        operation.operation !== input.operation ||
        input.packetDigest !== packet.packetDigest ||
        operation.packetDigest !== input.packetDigest ||
        managerDigest(operation.execution) !== managerDigest(effective.execution)
      )
        throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    }
    effective.assertCurrent();
    const task = requireTask(this.ports.store, record.taskId, authority.principalKey).task;
    assertExecutionActive(task);
    return {
      record,
      packet,
      ...effective,
      assertCurrent: () => {
        effective.assertCurrent();
        const latest = this.ports.store.remote.get(record.id);
        if (
          !latest ||
          latest.phase === "cancelled" ||
          latest.associationRequestId !== record.associationRequestId ||
          managerDigest(
            input.operation === "applyExecutionPlan"
              ? this.ports.store.remote.readExecutionPlan(record.id, authority.principalKey)
              : this.ports.store.remote.readExecutionDispatch(record.id, authority.principalKey),
          ) !== managerDigest(packet)
        )
          throw new ManagerError("MANAGER_RESULT_STALE");
        if (input.operation !== "associateExecution") {
          const operation = this.ports.store.remote.getExecutionOperation(
            record.id,
            input.requestId,
            authority.principalKey,
          );
          if (
            !operation ||
            operation.operation !== input.operation ||
            operation.packetDigest !== input.packetDigest
          )
            throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
        }
      },
    };
  }

  getCompletedProducerReceipt(
    taskId: string,
    stepId: string,
    authority: ManagerAuthority,
  ): ManagerRemoteInput["dependencies"][number] | undefined {
    if (this.stopped || !this.execution) throw new ManagerError("MANAGER_UNAVAILABLE");
    authority.signal?.throwIfAborted();
    authority.assertCurrent();
    const stored = requireTask(this.ports.store, taskId, authority.principalKey);
    const { identity } = this.ports.store.requireManager(
      stored.task.managerId,
      authority.principalKey,
    );
    authority.assertScope(identity.scope);
    if (
      !stored.task.approved ||
      !stored.approvedEnvelope ||
      !stored.durablePrincipal ||
      !stored.authorityKey
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    this.ports.store.execution.assertApproved(
      taskId,
      authority.principalKey,
      stored.task.proposal.revision,
      stored.task.proposal.digest,
      stored.authorityKey,
      stored.executionPlan?.generation ?? 0,
    );
    if (
      stored.delegation &&
      !managerDelegatedProjection(stored.delegation).steps.some(
        (step) => step.id === stepId && step.hostId === this.ports.store.hostId,
      )
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const receipt = this.execution.getCompletedProducerReceipt(stored.task, stepId);
    authority.assertCurrent();
    const current = requireTask(this.ports.store, taskId, authority.principalKey);
    if (
      current.task.revision !== stored.task.revision ||
      managerDigest(current.executionPlan) !== managerDigest(stored.executionPlan)
    )
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    authority.signal?.throwIfAborted();
    return receipt;
  }
  /** Read-only native failure evidence. This does not grant continuation or qualify a successful result. */
  getFailedProducerReceipt(
    taskId: string,
    stepId: string,
    authority: ManagerAuthority,
  ): ManagerFailedProducerReceipt | undefined {
    if (this.stopped || !this.execution) throw new ManagerError("MANAGER_UNAVAILABLE");
    authority.signal?.throwIfAborted();
    authority.assertCurrent();
    const stored = requireTask(this.ports.store, taskId, authority.principalKey);
    const { identity } = this.ports.store.requireManager(
      stored.task.managerId,
      authority.principalKey,
    );
    authority.assertScope(identity.scope);
    if (
      !stored.task.approved ||
      !stored.approvedEnvelope ||
      !stored.durablePrincipal ||
      stored.authorityKey !== stored.durablePrincipal.authorityKey ||
      stored.task.approved.proposalRevision !== stored.task.proposal.revision ||
      stored.task.approved.proposalDigest !== stored.task.proposal.digest ||
      managerDigest(stored.approvedEnvelope) !== managerDigest(stored.task.proposal) ||
      ["cancelled", "uncertain"].includes(stored.task.state)
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    if (managerDigest(authority.durablePrincipal) !== managerDigest(stored.durablePrincipal))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    if (
      stored.delegation &&
      !stored.delegation.projection.steps.some(
        (step) => step.id === stepId && step.hostId === this.ports.store.hostId,
      )
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const receipt = this.execution.getFailedProducerReceipt(stored.task, stepId);
    authority.assertCurrent();
    const current = requireTask(this.ports.store, taskId, authority.principalKey);
    if (
      current.task.revision !== stored.task.revision ||
      managerDigest(current.executionPlan) !== managerDigest(stored.executionPlan)
    )
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    authority.signal?.throwIfAborted();
    return receipt;
  }
  async restore(): Promise<void> {
    for (const record of this.ports.store.listApprovedProjectTasks()) {
      if (["cancelled", "complete", "failed", "uncertain"].includes(record.task.state)) continue;
      try {
        await this.ensureApprovedProject(record.task);
        await this.execution?.dispatch(record.task.id, record.principalKey);
      } catch (error) {
        const current = requireTask(this.ports.store, record.task.id, record.principalKey);
        progressTask(
          this.ports.store,
          current,
          managerDigest([record.task.id, current.task.revision, "project-recovery"]),
          {
            state: "needs_input",
            failure: {
              code: error instanceof ManagerError ? error.code : "MANAGER_EXECUTION_UNCERTAIN",
              message:
                "The approved project's exact creation needs inspection before work can continue.",
            },
          },
        );
      }
    }
    await this.execution?.restore();
  }
  async settled(): Promise<void> {
    await Promise.allSettled(this.creatingProjects.values());
    await this.execution?.settled();
  }
  dispose(): void {
    this.stopped = true;
    this.execution?.dispose();
  }
  coordinatorIdle(agentId: string): void {
    this.execution?.coordinatorIdle(agentId);
  }
  shouldPreserveRunOnCreatorRevocation(agentId: string, revokedPrincipalId: string): boolean {
    return (
      this.execution?.shouldPreserveRunOnCreatorRevocation(agentId, revokedPrincipalId) ?? false
    );
  }
  isManagerExecutionRecovery(
    agentId: string,
    recovery: { turnId?: string; clientMessageId?: string },
  ): boolean {
    return this.execution?.isManagerExecutionRecovery(agentId, recovery) ?? false;
  }

  /** Host-private proof-admitted target path; never reachable through the coordinator catalog/RPC approve action. */
  /** Proof-admitted execution only; the native canonical task must already exist. */
  async acceptDelegatedExecution(
    packet: ManagerPeerExecutionDispatch,
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<ManagerRemoteSnapshot> {
    if (!this.execution || !this.ports.execution?.delegated)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const stored = await admitManagerDelegatedExecution(
      this.ports.store,
      this.ports.execution.delegated,
      packet,
      peer,
      target,
      (current) => this.execution!.assertCanAdapt(current.task.id, current.principalKey),
    );
    await this.execution.dispatchDelegatedExecution(stored, packet);
    peer.assertCurrent();
    target.assertCurrent();
    return this.readDelegatedSubgraph(peer, target);
  }

  /** Metadata plan admission never stages or allocates a specialist. */
  async applyDelegatedExecutionPlan(
    packet: ManagerPeerExecutionPlanPacket,
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<ManagerRemoteSnapshot> {
    if (!this.execution || !this.ports.execution?.delegated)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    await admitManagerDelegatedExecution(
      this.ports.store,
      this.ports.execution.delegated,
      packet,
      peer,
      target,
      (current) => this.execution!.assertCanAdapt(current.task.id, current.principalKey),
    );
    peer.assertCurrent();
    target.assertCurrent();
    return this.readDelegatedSubgraph(peer, target);
  }

  async acceptDelegatedExecutionReview(
    packet: ManagerPeerExecutionReviewDispatch,
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<ManagerRemoteSnapshot> {
    if (!this.execution || !this.ports.execution?.delegated)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const stored = await admitManagerDelegatedExecution(
      this.ports.store,
      this.ports.execution.delegated,
      packet,
      peer,
      target,
      (current) => this.execution!.assertCanAdapt(current.task.id, current.principalKey),
    );
    await this.execution.dispatchDelegatedReview(stored.task.id, target.principalKey, packet);
    peer.assertCurrent();
    target.assertCurrent();
    return this.readDelegatedSubgraph(peer, target);
  }

  async resumeDelegatedExecution(
    packet: ManagerPeerExecutionDispatch | ManagerPeerExecutionReviewDispatch,
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
    control: Extract<ManagerPeerPayload, { operation: "resumeSubgraph" | "resumeReview" }>,
  ): Promise<ManagerRemoteSnapshot> {
    if (!this.execution || !this.ports.execution?.delegated)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const stored = await admitManagerDelegatedExecution(
      this.ports.store,
      this.ports.execution.delegated,
      packet,
      peer,
      target,
      () => {
        throw new ManagerError("MANAGER_RESULT_STALE");
      },
    );
    const review = packet.kind === "execution-review-dispatch";
    if (control.operation === "resumeSubgraph" && packet.kind === "execution-dispatch")
      validateManagerPeerExecutionDispatch(packet, peer.grant, control);
    else if (control.operation === "resumeReview" && packet.kind === "execution-review-dispatch")
      validateManagerPeerExecutionReviewDispatch(packet, peer.grant, control);
    else throw new ManagerError("MANAGER_SCOPE_INVALID");
    const stepIds = control.operation === "resumeSubgraph" ? control.stepIds : [];
    await this.execution.resumeDelegated(
      stored.task.id,
      target.principalKey,
      stepIds,
      {
        requestId: peer.requestId,
        reservationId: peer.reservationId,
        role: review ? "reviewer" : "producer",
        stepIds,
        attemptId: review ? packet.attemptId : undefined,
      },
      packet,
    );
    peer.assertCurrent();
    target.assertCurrent();
    return this.readDelegatedSubgraph(peer, target);
  }

  async acceptDelegatedSubgraph(
    input: { managerId: string; stepIds: string[] },
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<{ taskId: string }> {
    return this.associateDelegated(input, peer, target);
  }

  /** Same approved target association and queue IDs; requires a current proof-admitted peer caller. */
  async resumeDelegatedSubgraph(
    input: { stepIds: string[] },
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<ManagerRemoteSnapshot> {
    await this.readDelegatedSubgraph(peer, target);
    const stored = requireTask(
      this.ports.store,
      peer.grant.binding.targetTaskId,
      target.principalKey,
    );
    if (
      !input.stepIds.length ||
      new Set(input.stepIds).size !== input.stepIds.length ||
      input.stepIds.some(
        (id) =>
          !managerDelegatedProjection(stored.delegation!).steps.some((step) => step.id === id),
      )
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    peer.assertCurrent();
    await this.execution!.resumeDelegated(stored.task.id, target.principalKey, input.stepIds, {
      requestId: peer.requestId,
      reservationId: peer.reservationId,
      role: "producer",
      stepIds: input.stepIds,
    });
    peer.assertCurrent();
    target.assertCurrent();
    return this.readDelegatedSubgraph(peer, target);
  }

  async resumeDelegatedReview(
    attemptId: string,
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<ManagerRemoteSnapshot> {
    const review = await this.readDelegatedReview(attemptId, peer, target);
    if (!review.record.reviewDispatch) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    peer.assertCurrent();
    await this.execution!.resumeDelegated(review.record.taskId, target.principalKey, [], {
      requestId: peer.requestId,
      reservationId: peer.reservationId,
      role: "reviewer",
      stepIds: [],
      attemptId,
    });
    peer.assertCurrent();
    target.assertCurrent();
    return this.readDelegatedSubgraph(peer, target);
  }

  async hasResumedDelegatedOperation(
    input: { stepIds: string[] } | { attemptId: string },
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<boolean> {
    await this.readDelegatedSubgraph(peer, target);
    const stored = requireTask(
      this.ports.store,
      peer.grant.binding.targetTaskId,
      target.principalKey,
    );
    if (
      "stepIds" in input &&
      (!input.stepIds.length ||
        new Set(input.stepIds).size !== input.stepIds.length ||
        input.stepIds.some(
          (id) =>
            !managerDelegatedProjection(stored.delegation!).steps.some((step) => step.id === id),
        ))
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const operation =
      "attemptId" in input
        ? {
            requestId: peer.requestId,
            reservationId: peer.reservationId,
            role: "reviewer" as const,
            stepIds: [],
            attemptId: input.attemptId,
          }
        : {
            requestId: peer.requestId,
            reservationId: peer.reservationId,
            role: "producer" as const,
            stepIds: input.stepIds,
          };
    const resumed = this.execution!.wasDelegatedOperationResumed(stored, operation);
    peer.assertCurrent();
    target.assertCurrent();
    return resumed;
  }

  private async associateDelegated(
    input: { managerId: string; stepIds: string[] },
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
    reviewOnly = false,
  ): Promise<{ taskId: string }> {
    if (!this.execution || !this.ports.execution?.delegated)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const association = createManagerDelegation(peer, target, this.ports.store.hostId);
    const { identity } = this.ports.store.requireManager(input.managerId, target.principalKey);
    await this.current(target, identity.scope);
    if (
      identity.scope.kind === "project" &&
      (identity.scope.projectId !== association.binding.targetProjectId ||
        identity.scope.workspaceId !== association.binding.targetWorkspaceId)
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    if (
      (!input.stepIds.length && !reviewOnly) ||
      new Set(input.stepIds).size !== input.stepIds.length ||
      input.stepIds.some((id) => !association.projection.steps.some((step) => step.id === id))
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const now = new Date().toISOString();
    const task = ManagerTaskSchema.parse({
      ...association.enrollment.task,
      id: association.binding.targetTaskId,
      managerId: identity.id,
      revision: 0,
      state: "queued",
      resultRevision: 0,
      deliverables: [],
      createdAt: now,
      updatedAt: now,
    });
    task.delegated = {
      sourceHostId: association.binding.sourceHostId,
      sourceTaskId: association.binding.sourceTaskId,
      sourceManagerId: association.binding.sourceManagerId,
      proposalRevision: association.binding.proposalRevision,
      proposalDigest: association.binding.proposalDigest,
    };
    await this.ports.execution.delegated.validate(association, task, target);
    peer.assertCurrent();
    this.ports.execution.delegated.assertCurrent(association, target);
    this.ports.store.mutateTask(
      {
        managerId: identity.id,
        principalKey: target.principalKey,
        requestId: `manager:${managerDigest([association.binding, "associate"])}`,
        assertCurrent: () => {
          peer.assertCurrent();
          this.ports.execution!.delegated!.assertCurrent(association, target);
        },
      },
      {
        action: "delegate",
        binding: association.binding,
        enrollment: association.enrollment,
        managerId: identity.id,
      },
      () => {
        const previous = this.ports.store.getTask(task.id, target.principalKey);
        if (previous) {
          if (
            !previous.delegation ||
            previous.task.managerId !== identity.id ||
            managerDigest(previous.delegation.binding) !== managerDigest(association.binding) ||
            managerDigest(previous.delegation.enrollment) !==
              managerDigest(association.enrollment) ||
            managerDigest(previous.durablePrincipal) !== managerDigest(target.durablePrincipal)
          )
            throw new ManagerError("MANAGER_REVISION_CONFLICT");
          return previous;
        }
        return {
          version: 1,
          principalKey: target.principalKey,
          task,
          delegation: association,
          approvedEnvelope: task.proposal,
          durablePrincipal: target.durablePrincipal,
          authorityKey: target.durablePrincipal!.authorityKey,
        };
      },
    );
    // The real canonical task and immutable alias association are now durable, before any stage/create.
    if (input.stepIds.length)
      await this.execution.dispatchDelegated(task.id, target.principalKey, input.stepIds);
    peer.assertCurrent();
    target.assertCurrent();
    return { taskId: task.id };
  }

  async acceptDelegatedReview(
    input: { managerId: string; packet: ManagerPeerReviewDispatch },
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<{ taskId: string; attemptId: string }> {
    const packet = validateManagerPeerReviewDispatch(input.packet, peer.grant, {
      operation: "acceptReview",
      attemptId: input.packet.attemptId,
      resultRevision: input.packet.sourceTask.resultRevision,
      packetDigest: input.packet.packetDigest,
    });
    const accepted = await this.associateDelegated(
      { managerId: input.managerId, stepIds: [] },
      peer,
      target,
      true,
    );
    await this.execution!.dispatchDelegatedReview(accepted.taskId, target.principalKey, packet);
    peer.assertCurrent();
    target.assertCurrent();
    return { ...accepted, attemptId: packet.attemptId };
  }

  associateDelegatedTask(
    input: { managerId: string },
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<{ taskId: string }> {
    return this.associateDelegated({ ...input, stepIds: [] }, peer, target, true);
  }

  async readDelegatedReview(
    attemptId: string,
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ) {
    await this.readDelegatedSubgraph(peer, target);
    const record = this.ports.store.execution
      .list(peer.grant.binding.targetTaskId)
      .find(
        (item) => item.role === "reviewer" && item.requestId === attemptId && item.reviewDispatch,
      );
    if (!record || !this.ports.execution) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const stored = requireTask(this.ports.store, record.taskId, target.principalKey);
    const current = await this.ports.execution.delegated!.validateReview(
      stored.delegation!,
      record.reviewDispatch!,
      target,
    );
    const queued = this.ports.execution.queue.store.get(record.parentId, record.requestId)
      ?.tasks[0];
    const witness = queued?.messageId
      ? this.ports.store.getExecutionWitness(queued.id, queued.messageId, target.principalKey)
      : null;
    current.assertCurrent();
    peer.assertCurrent();
    target.assertCurrent();
    return { record, packet: record.reviewDispatch!, queued, witness };
  }

  async readDelegatedExecutionReview(
    attemptId: string,
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ) {
    await this.readDelegatedSubgraph(peer, target);
    const stored = requireTask(
      this.ports.store,
      peer.grant.binding.targetTaskId,
      target.principalKey,
    );
    const effective = managerEffectiveExecution(stored);
    const record = this.ports.store.execution
      .list(stored.task.id)
      .find(
        (item) =>
          item.role === "reviewer" &&
          item.requestId === attemptId &&
          item.executionReviewDispatch &&
          managerDigest(item.execution) === managerDigest(effective.execution),
      );
    if (!record || !this.ports.execution?.delegated?.validateExecutionReview)
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const guard = await this.ports.execution.delegated.validateExecutionReview(
      stored.delegation!,
      record.executionReviewDispatch!,
      target,
    );
    const queued = this.ports.execution.queue.store.get(record.parentId, record.requestId)
      ?.tasks[0];
    const witness = queued?.messageId
      ? this.ports.store.getExecutionWitness(queued.id, queued.messageId, target.principalKey)
      : null;
    guard.assertCurrent();
    peer.assertCurrent();
    target.assertCurrent();
    if (
      managerDigest(
        managerEffectiveExecution(
          requireTask(this.ports.store, stored.task.id, target.principalKey),
        ).execution,
      ) !== managerDigest(effective.execution)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    return { record, packet: record.executionReviewDispatch!, queued, witness };
  }

  async readDelegatedSubgraph(
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<ManagerRemoteSnapshot> {
    peer.assertCurrent();
    target.assertCurrent();
    if (!this.execution || !this.ports.execution?.delegated)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const stored = requireTask(
      this.ports.store,
      peer.grant.binding.targetTaskId,
      target.principalKey,
    );
    if (
      !stored.delegation ||
      target.origin !== "delegated" ||
      managerDigest(stored.durablePrincipal) !== managerDigest(target.durablePrincipal) ||
      managerDigest(stored.delegation.binding) !== managerDigest(peer.grant.binding)
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    const snapshot = this.execution.delegatedSnapshot(stored);
    this.ports.execution.delegated.assertCurrent(stored.delegation, target);
    peer.assertCurrent();
    return ManagerRemoteSnapshotSchema.parse(snapshot);
  }

  async readDelegatedTask(peer: ManagerPeerAuthority, target: ManagerAuthority) {
    const snapshot = await this.readDelegatedSubgraph(peer, target);
    const stored = requireTask(
      this.ports.store,
      snapshot.binding.targetTaskId,
      target.principalKey,
    );
    peer.assertCurrent();
    target.assertCurrent();
    return {
      task: stored.task,
      projection: managerDelegatedProjection(stored.delegation!),
      execution: managerEffectiveExecution(stored).execution,
      plan: stored.executionPlan,
      association: snapshot.association,
      snapshot,
    };
  }

  async cancelDelegatedSubgraph(
    peer: ManagerPeerAuthority,
    target: ManagerAuthority,
  ): Promise<{ taskId: string }> {
    await this.readDelegatedSubgraph(peer, target);
    const id = peer.grant.binding.targetTaskId;
    await this.execution!.cancel(id, target);
    const stored = requireTask(this.ports.store, id, target.principalKey);
    cancelTask(
      this.ports.store,
      { action: "cancel", taskId: id, expectedRevision: stored.task.revision },
      { ...target, requestId: peer.requestId },
    );
    return { taskId: id };
  }

  suspendDelegatedGrant(grantId: string): void {
    this.execution?.suspendDelegatedGrant(grantId);
  }

  private async current(authority: ManagerAuthority, scope: ManagerScope): Promise<void> {
    if (this.stopped) throw new ManagerError("MANAGER_UNAVAILABLE");
    authority.signal?.throwIfAborted();
    authority.assertCurrent();
    authority.assertScope(scope);
    authority.signal?.throwIfAborted();
    await authority.recheck();
    if (this.stopped) throw new ManagerError("MANAGER_UNAVAILABLE");
    authority.assertCurrent();
    authority.assertScope(scope);
  }

  private assertProposalScope(
    manager: ManagerIdentity,
    proposal: ManagerProposal,
    task?: ManagerTask,
  ): void {
    const targets = [
      ...proposal.projects,
      ...proposal.steps,
      proposal.reviewer,
      proposal.output,
      ...proposal.sources,
      ...proposal.sourceEvidence,
      ...(task?.deliverables ?? []),
    ];
    for (const target of targets) {
      if (
        manager.scope.kind === "project" &&
        (target.hostId !== manager.hostId || target.projectId !== manager.scope.projectId)
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
    }
    if (task?.review?.reviewer && !this.inScope(task.review.reviewer, manager.scope))
      throw new ManagerError("MANAGER_SCOPE_INVALID");
  }

  private async prepare(
    manager: ManagerIdentity,
    edit: ManagerProposalEdit,
    revision: number,
    authority: ManagerAuthority,
  ): Promise<{ proposal: ManagerProposal; projectReservationId?: string }> {
    if (!this.ports.execution || !this.ports.prepareProposal)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    edit = { ...edit, steps: canonicalSteps(edit.steps) };
    let reservation: ManagerProjectReservation | undefined;
    if (edit.newProject) {
      if (manager.scope.kind !== "host" || !this.ports.projects)
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      await this.current(authority, manager.scope);
      const previous = this.ports.store.projects.find(
        manager.id,
        authority.principalKey,
        authority.requestId,
      );
      if (previous && previous.draftDigest !== managerDigest(edit))
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      if (previous) reservation = previous;
      else {
        const planned = await this.ports.projects.planNewProject(manager, edit, authority);
        planned.assertCurrent();
        await this.current(authority, manager.scope);
        planned.assertCurrent();
        reservation = this.ports.store.projects.reserve(
          manager,
          edit,
          { proposal: planned.proposal, reservationId: planned.reservationId },
          authority,
        );
      }
      edit = reservation.proposal;
    }
    const draft = ManagerProposalSchema.parse({ ...edit, revision, digest: "0".repeat(64) });
    managerGraphGroups(draft.steps);
    if (draft.steps.some((step) => step.specialistId === draft.reviewer.specialistId))
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    this.assertProposalScope(manager, draft);
    await this.current(authority, manager.scope);
    const plannedGuard = reservation
      ? await this.ports.projects!.validatePlannedProject(
          { proposal: draft, reservation },
          authority,
          "propose",
        )
      : undefined;
    await this.ports.execution.authorizeData({
      manager,
      proposal: draft,
      authority,
      purpose: "propose",
    });
    const selected = await this.ports.prepareProposal(manager, draft, authority);
    await this.current(authority, manager.scope);
    this.assertProposalScope(manager, selected);
    const { digest: _digest, ...selectedBody } = selected;
    const body = { ...selectedBody, steps: canonicalSteps(selectedBody.steps) };
    const proposal = ManagerProposalSchema.parse({
      ...body,
      revision,
      digest: managerDigest({ ...body, revision }),
    });
    await this.ports.execution.authorizeData({ manager, proposal, authority, purpose: "propose" });
    await this.execution?.validateLimits(proposal, authority);
    await this.current(authority, manager.scope);
    plannedGuard?.assertCurrent();
    if (reservation)
      this.ports.store.projects.require(
        reservation.id,
        manager.id,
        authority.principalKey,
        proposal,
      );
    return { proposal, projectReservationId: reservation?.id };
  }

  private async validateApproved(
    task: ManagerTask,
    authority: ManagerAuthority,
    purpose: "approve" | "execute" = "execute",
  ): Promise<void> {
    for (const step of task.proposal.steps) {
      const objective = QueuedTaskContractSchema.shape.objective.safeParse(step.objective);
      if (!objective.success || objective.data !== step.objective)
        throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    }
    const { identity } = this.ports.store.requireManager(task.managerId, authority.principalKey);
    const delegated = this.ports.store.getTask(task.id, authority.principalKey)?.delegation;
    if (delegated) {
      assertManagerDelegation(delegated, this.ports.store.hostId);
      if (!this.ports.execution?.delegated || authority.origin !== "delegated")
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      await this.current(authority, identity.scope);
      await this.ports.execution.delegated.validate(delegated, task, authority);
      this.ports.execution.delegated.assertCurrent(delegated, authority);
      authority.assertCurrent();
      return;
    }
    this.assertProposalScope(identity, task.proposal, task);
    if (!this.ports.execution || !this.ports.prepareProposal)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    await this.current(authority, identity.scope);
    let plannedGuard: { assertCurrent(): void } | undefined;
    if (task.proposal.newProject && purpose === "approve") {
      const stored = requireTask(this.ports.store, task.id, authority.principalKey);
      if (!this.ports.projects || !stored.projectReservationId || identity.scope.kind !== "host")
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      const reservation = this.ports.store.projects.require(
        stored.projectReservationId,
        identity.id,
        authority.principalKey,
        task.proposal,
      );
      plannedGuard = await this.ports.projects.validatePlannedProject(
        { task, proposal: task.proposal, reservation },
        authority,
        purpose,
      );
    }
    await this.ports.execution.authorizeData({
      manager: identity,
      proposal: task.proposal,
      task,
      authority,
      purpose,
    });
    const fresh = await this.ports.prepareProposal(identity, task.proposal, authority);
    await this.current(authority, identity.scope);
    plannedGuard?.assertCurrent();
    // Read timestamps vary; actual revisions, bytes, placement and selected descriptors do not.
    const evidenceKeys = (proposal: ManagerProposal) =>
      proposal.sourceEvidence.map(managerSourceEvidenceDigest);
    if (
      managerDigest(evidenceKeys(fresh)) !== managerDigest(evidenceKeys(task.proposal)) ||
      managerDigest({ ...fresh, sourceEvidence: [], digest: undefined }) !==
        managerDigest({ ...task.proposal, sourceEvidence: [], digest: undefined })
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
  }

  async discoverContext(managerId: string, authority: ManagerAuthority) {
    const snapshot = await this.snapshot(managerId, authority);
    const resources = await this.ports.discoverResources?.(snapshot.manager.scope, authority);
    await this.current(authority, snapshot.manager.scope);
    return {
      manager: snapshot.manager,
      projects: snapshot.projects ?? [],
      teams: snapshot.teams,
      resources: resources?.resources ?? [],
      limits: resources?.limits ?? {
        maxConcurrentWorkers: null,
        runningSeconds: null,
        reportedCostUsd: null,
      },
      incomplete: resources?.incomplete ?? true,
    };
  }

  async readSelectedKnowledge(
    managerId: string,
    sourceIds: string[],
    authority: ManagerAuthority,
  ): Promise<ManagerSourceEvidence[]> {
    const { identity } = this.ports.store.requireManager(managerId, authority.principalKey);
    await this.checkManager(identity, authority);
    if (!this.ports.readSelectedKnowledge) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
    const result = await this.ports.readSelectedKnowledge(identity, sourceIds, authority);
    await this.current(authority, identity.scope);
    return result;
  }

  async dispatchApproved(taskId: string, authority: ManagerAuthority): Promise<void> {
    const record = requireTask(this.ports.store, taskId, authority.principalKey);
    try {
      await this.ensureApprovedProject(record.task);
      await this.validateApproved(record.task, authority);
      if (!this.execution) throw new ManagerError("MANAGER_UNAVAILABLE");
      await this.execution.dispatch(taskId, authority.principalKey);
    } catch (error) {
      if (!(error instanceof ManagerPeerError) || error.code !== "MANAGER_PEER_UNAVAILABLE")
        throw error;
      await this.current(
        authority,
        this.ports.store.requireManager(record.task.managerId, authority.principalKey).identity
          .scope,
      );
      if (!this.retainPendingEnrollment(record)) throw error;
    }
  }

  private retainPendingEnrollment(record: ReturnType<typeof requireTask>): boolean {
    const pending = this.ports.store
      .listApprovedPeerTasks()
      .find(
        (current) =>
          current.task.id === record.task.id && current.principalKey === record.principalKey,
      );
    if (
      !pending ||
      ["cancelled", "failed", "complete", "uncertain"].includes(pending.task.state) ||
      managerDigest(pending.task.approved) !== managerDigest(record.task.approved) ||
      managerDigest(pending.durablePrincipal) !== managerDigest(record.durablePrincipal) ||
      this.ports.store.execution.list(record.task.id).length ||
      this.ports.store.remote
        .list(record.task.id)
        .some((operation) => operation.phase !== "reserved") ||
      this.ports.store.projects
        .listCreations()
        .some((creation) => creation.taskId === record.task.id && creation.state !== "reserved")
    )
      return false;
    const failure = {
      code: "MANAGER_UNAVAILABLE",
      message: "Waiting for this task's approved computer connection to be enrolled.",
    };
    if (
      pending.task.state !== "needs_input" ||
      managerDigest(pending.task.failure) !== managerDigest(failure)
    )
      progressTask(
        this.ports.store,
        pending,
        managerDigest([pending.task.id, pending.task.revision, "pending-peer-enrollment"]),
        {
          state: "needs_input",
          failure,
        },
      );
    return true;
  }

  private async ensureApprovedProject(task: ManagerTask): Promise<void> {
    if (!task.proposal.newProject) return;
    if (!this.ports.projects || !this.ports.execution)
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const manager = this.ports.store.getManager(task.managerId)!;
    const stored = requireTask(this.ports.store, task.id, manager.principalKey);
    const creation = this.ports.store.projects.reserveCreation(stored);
    const pending = this.creatingProjects.get(creation.id);
    if (pending) return pending;
    const work = this.createApprovedProject(stored, creation.id);
    this.creatingProjects.set(creation.id, work);
    try {
      await work;
    } finally {
      if (this.creatingProjects.get(creation.id) === work)
        this.creatingProjects.delete(creation.id);
    }
  }

  private async createApprovedProject(
    stored: ReturnType<typeof requireTask>,
    operationId: string,
  ): Promise<void> {
    const { identity } = this.ports.store.requireManager(
      stored.task.managerId,
      stored.principalKey,
    );
    const authority = await this.ports.execution!.restoreAuthority(
      stored.durablePrincipal!,
      identity,
      stored.approvedEnvelope!,
    );
    await this.current(authority, identity.scope);
    if (managerDigest(authority.durablePrincipal) !== managerDigest(stored.durablePrincipal))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    const reservation = this.ports.store.projects.require(
      stored.projectReservationId!,
      identity.id,
      stored.principalKey,
      stored.approvedEnvelope!,
    );
    const input = {
      task: stored.task,
      approved: stored.approvedEnvelope!,
      reservation,
      operationId,
    };
    const assertCurrent = () => {
      if (this.stopped) throw new ManagerError("MANAGER_UNAVAILABLE");
      authority.assertCurrent();
      const current = requireTask(this.ports.store, stored.task.id, stored.principalKey);
      if (
        identity.scope.kind !== "host" ||
        current.projectReservationId !== reservation.id ||
        managerDigest(current.task.approved) !== managerDigest(stored.task.approved) ||
        managerDigest(current.durablePrincipal) !== managerDigest(stored.durablePrincipal) ||
        ["cancelled", "failed", "uncertain"].includes(current.task.state)
      )
        throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    };
    const projectAuthority = { ...authority, assertCurrent };
    assertCurrent();
    const existing = this.ports.store.projects.getCreation(operationId)!;
    if (
      existing.state === "created" ||
      !this.ports.store.projects.begin(operationId, assertCurrent)
    ) {
      const inspected = await this.ports.projects!.inspectApprovedProject(input, projectAuthority);
      assertCurrent();
      if (!inspected) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      inspected.assertCurrent();
      this.ports.store.projects.finish(operationId, "created", () => {
        assertCurrent();
        inspected.assertCurrent();
      });
      return;
    }
    try {
      const created = await this.ports.projects!.createApprovedProject(input, projectAuthority);
      await this.current(projectAuthority, identity.scope);
      this.ports.store.projects.finish(operationId, "created", () => {
        assertCurrent();
        created.assertCurrent();
      });
    } catch (error) {
      this.ports.store.projects.finish(operationId, "uncertain");
      throw error;
    }
  }

  assertTaskManager(taskId: string, managerId: string, authority: ManagerAuthority): void {
    authority.assertCurrent();
    if (requireTask(this.ports.store, taskId, authority.principalKey).task.managerId !== managerId)
      throw new ManagerError("MANAGER_SCOPE_INVALID");
  }

  /** Coordinator-only execution edit; never changes the original human proposal or approval. */
  async adaptApproved(
    inputValue: ManagerAdaptationInput,
    authority: ManagerAuthority,
  ): Promise<void> {
    if (authority.origin !== "coordinator" || !this.execution || !this.ports.execution?.adaptation)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    const adaptation = this.ports.execution.adaptation;
    const input = ManagerAdaptationInputSchema.parse(inputValue);
    input.steps = canonicalSteps(input.steps);
    const stored = requireTask(this.ports.store, input.taskId, authority.principalKey);
    if (stored.executionPlan?.requestId === authority.requestId) {
      if (stored.executionPlan.inputDigest !== managerDigest(input))
        throw new ManagerError("MANAGER_INVALID_REQUEST");
      await this.dispatchApproved(input.taskId, authority);
      return;
    }
    if (
      !stored.approvedEnvelope ||
      !stored.task.approved ||
      !stored.durablePrincipal ||
      stored.delegation ||
      ["complete", "cancelled", "uncertain"].includes(stored.task.state)
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const { identity } = this.ports.store.requireManager(
      stored.task.managerId,
      authority.principalKey,
    );
    await this.checkManager(identity, authority);
    const actor = await this.ports.execution.restoreAuthority(
      stored.durablePrincipal,
      identity,
      stored.approvedEnvelope,
    );
    if (managerDigest(actor.durablePrincipal) !== managerDigest(stored.durablePrincipal))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    const plan = ManagerExecutionPlanSchema.parse({
      version: 1,
      generation: input.expectedGeneration + 1,
      proposalRevision: stored.approvedEnvelope.revision,
      proposalDigest: stored.approvedEnvelope.digest,
      steps: input.steps,
      reason: input.reason,
      previousOutputsDigest: managerDigest(stored.task.deliverables),
      requestId: authority.requestId,
      inputDigest: managerDigest(input),
    });
    assertManagerAdaptation(stored.approvedEnvelope, plan);
    await this.execution.withAdaptationAdmission(stored, authority, actor, async (admission) => {
      await this.validateApproved(stored.task, actor);
      admission.assertCurrent();
      await this.execution!.refreshAdaptationEvidence(stored, actor, plan, admission);
      admission.assertCanAdapt();
      const guard = await adaptation.validate({ task: stored.task, plan, admission }, actor);
      admission.assertCurrent();
      if (
        typeof guard.assertCurrent !== "function" ||
        typeof guard.assertAppliedCurrent !== "function"
      )
        throw new ManagerError("MANAGER_UNAVAILABLE");
      await this.current(actor, identity.scope);
      admission.assertCanAdapt();
      let applied: StoredManagerTask | undefined;
      const assertApplied = () => {
        if (
          !applied ||
          managerDigest(requireTask(this.ports.store, input.taskId, authority.principalKey)) !==
            managerDigest(applied)
        )
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
      };
      this.ports.store.mutateTask(
        {
          managerId: identity.id,
          principalKey: authority.principalKey,
          requestId: authority.requestId,
          assertCurrent: () => {
            authority.assertCurrent();
            actor.assertCurrent();
            if (applied) {
              const successor = applied;
              this.execution!.withAppliedAdaptationFence(admission, successor, () => {
                admission.assertAppliedCurrent(successor);
                assertApplied();
                guard.assertAppliedCurrent();
                assertApplied();
                authority.assertCurrent();
                actor.assertCurrent();
                admission.assertAppliedCurrent(successor);
              });
            } else {
              admission.assertCanAdapt();
              guard.assertCurrent();
            }
          },
        },
        { action: "adaptApproved", input },
        () => {
          const current = requireTask(this.ports.store, input.taskId, authority.principalKey);
          if (
            current.task.revision !== input.expectedRevision ||
            (current.executionPlan?.generation ?? 0) !== input.expectedGeneration ||
            managerDigest(current.approvedEnvelope) !== managerDigest(stored.approvedEnvelope) ||
            managerDigest(current.durablePrincipal) !== managerDigest(stored.durablePrincipal)
          )
            throw new ManagerError("MANAGER_REVISION_CONFLICT");
          applied = {
            ...current,
            executionPlan: plan,
            repairContentDigest: managerOutputContentDigest(current.task.deliverables),
            task: ManagerTaskSchema.parse({
              ...current.task,
              executionGeneration: plan.generation,
              revision: current.task.revision + 1,
              resultRevision: current.task.resultRevision + 1,
              state: "queued",
              queue: undefined,
              review: undefined,
              failure: undefined,
              updatedAt: new Date().toISOString(),
            }),
          };
          return applied;
        },
      );
    });
    await this.dispatchApproved(input.taskId, authority);
  }

  async handle(inputValue: ManagerInput, authority: ManagerAuthority): Promise<ManagerSnapshot> {
    authority.assertCurrent();
    const input = ManagerInputSchema.parse(inputValue);
    if (input.action === "resolve")
      return this.snapshot((await this.resolve(input.scope, authority)).id, authority);
    if (input.action === "snapshot") return this.snapshot(input.managerId, authority, input.cursor);
    const managerId =
      "managerId" in input
        ? input.managerId
        : requireTask(this.ports.store, input.taskId, authority.principalKey).task.managerId;
    const { identity } = this.ports.store.requireManager(managerId, authority.principalKey);
    await this.checkManager(identity, authority);
    await this.action(input, identity, authority);
    return this.snapshot(managerId, authority);
  }

  private async action(
    input: Exclude<ManagerInput, { action: "resolve" | "snapshot" }>,
    identity: ManagerIdentity,
    authority: ManagerAuthority,
  ): Promise<void> {
    switch (input.action) {
      case "propose": {
        const prepared = await this.prepare(identity, input.proposal, 0, authority);
        proposeTask(
          this.ports.store,
          input,
          prepared.proposal,
          authority,
          prepared.projectReservationId,
        );
        break;
      }
      case "updateProposal": {
        if (requireTask(this.ports.store, input.taskId, authority.principalKey).delegation)
          throw new ManagerError("MANAGER_ACCESS_DENIED");
        this.execution?.assertCanRevise(input.taskId);
        const old = requireTask(this.ports.store, input.taskId, authority.principalKey).task;
        const prepared = await this.prepare(
          identity,
          input.proposal,
          old.proposal.revision + 1,
          authority,
        );
        updateTaskProposal(
          this.ports.store,
          input,
          prepared.proposal,
          authority,
          prepared.projectReservationId,
        );
        break;
      }
      case "approve": {
        if (requireTask(this.ports.store, input.taskId, authority.principalKey).delegation)
          throw new ManagerError("MANAGER_ACCESS_DENIED");
        const task = requireTask(this.ports.store, input.taskId, authority.principalKey).task;
        await this.validateApproved(task, authority, "approve");
        approveTask(this.ports.store, input, authority);
        await this.dispatchApproved(input.taskId, authority);
        break;
      }
      case "cancel": {
        cancelTask(this.ports.store, input, authority);
        await this.execution?.cancel(input.taskId, authority);
        break;
      }
      case "saveTeam":
        await this.saveTeam(input.managerId, input.team, input.expectedRevision, authority);
        break;
      case "rollover":
        await this.rollover(
          input.managerId,
          input.teamId,
          input.specialistId,
          input.expectedRevision,
          input.placement,
          authority,
        );
        break;
      case "setProjectContext":
        await this.setProjectContext(input, identity, authority);
        break;
    }
  }

  private async projectContexts(
    identity: ManagerIdentity,
    authority: ManagerAuthority,
  ): Promise<ManagerProjectContext[]> {
    if (!this.ports.projectCatalog || !this.ports.authorizeProjectContext) return [];
    const catalog = await this.ports.projectCatalog(identity.scope, authority);
    await this.current(authority, identity.scope);
    const result: ManagerProjectContext[] = [];
    for (const actual of catalog) {
      const persisted = this.ports.store.getProjectContext(
        identity.id,
        actual,
        authority.principalKey,
      );
      const context = {
        ...actual,
        description: persisted?.description ?? actual.description,
        sources: persisted?.sources ?? actual.sources,
        revision: persisted?.revision ?? actual.revision,
      };
      this.contextVersions.set(
        context,
        managerDigest(
          persisted
            ? {
                revision: persisted.revision,
                description: persisted.description,
                sources: persisted.sources,
              }
            : null,
        ),
      );
      await this.ports.authorizeProjectContext(context, identity.scope, authority);
      await this.current(authority, identity.scope);
      result.push(context);
    }
    return result.slice(0, 100);
  }

  private async setProjectContext(
    input: Extract<ManagerInput, { action: "setProjectContext" }>,
    identity: ManagerIdentity,
    authority: ManagerAuthority,
  ): Promise<void> {
    const catalog = await this.projectContexts(identity, authority);
    const actual = catalog.find(
      (item) =>
        item.hostId === input.hostId &&
        item.projectId === input.projectId &&
        item.workspaceId === input.workspaceId,
    );
    if (!actual || !this.ports.authorizeProjectContext)
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const context = { ...actual, description: input.description, sources: input.sources };
    await this.ports.authorizeProjectContext(context, identity.scope, authority);
    await this.current(authority, identity.scope);
    this.ports.store.contexts.save({
      managerId: identity.id,
      principalKey: authority.principalKey,
      requestId: authority.requestId,
      assertCurrent: () => authority.assertCurrent(),
      context,
      expectedRevision: input.expectedRevision,
    });
  }

  async resolve(scopeInput: ManagerScope, authority: ManagerAuthority): Promise<ManagerIdentity> {
    const scope = ManagerScopeSchema.parse(scopeInput);
    await this.current(authority, scope);
    const key = this.ports.store.resolutionKey(scope);
    const pending = this.resolving.get(key);
    if (pending) {
      const identity = await pending;
      await this.current(authority, scope);
      this.ports.store.requireManager(identity.id, authority.principalKey);
      return identity;
    }
    const operation = this.resolveOwned(scope, authority);
    this.resolving.set(key, operation);
    try {
      return await operation;
    } finally {
      if (this.resolving.get(key) === operation) this.resolving.delete(key);
    }
  }

  private async resolveOwned(
    scope: ManagerScope,
    authority: ManagerAuthority,
  ): Promise<ManagerIdentity> {
    let projectAnchor: ManagerPlacementInspection | undefined;
    if (scope.kind === "project") {
      projectAnchor = await this.ports.resolveProject(scope, authority);
      await this.current(authority, scope);
      if (
        projectAnchor.availability !== "available" ||
        projectAnchor.placement.hostId !== this.ports.store.hostId ||
        projectAnchor.placement.projectId !== scope.projectId ||
        projectAnchor.placement.workspaceId !== scope.workspaceId ||
        projectAnchor.placement.agentId !== scope.agentId
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
    }
    authority.assertCurrent();
    const { record, fresh } = this.ports.store.reserveResolution(scope, authority.principalKey);
    if (record.state === "resolved" && record.identity) {
      await this.checkManager(record.identity, authority);
      return record.identity;
    }
    if (!fresh) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const allocating = this.ports.store.beginResolution(record);
    try {
      const onCreated = async (anchor: { agentId: string; workspaceId: string }) => {
        // Association is durable even if access retires before the allocation reply.
        this.ports.store.bindResolution(allocating, anchor);
      };
      const anchor = projectAnchor
        ? {
            agentId: projectAnchor.placement.agentId,
            workspaceId: projectAnchor.placement.workspaceId,
          }
        : await this.ports.allocateHost({ managerId: record.managerId, onCreated }, authority);
      const identity = this.ports.store.bindResolution(allocating, anchor);
      await this.checkManager(identity, authority);
      return identity;
    } catch (error) {
      this.ports.store.markResolutionUncertain(allocating);
      throw error;
    }
  }

  private async checkManager(
    identity: ManagerIdentity,
    authority: ManagerAuthority,
  ): Promise<void> {
    await this.current(authority, identity.scope);
    this.ports.store.requireManager(identity.id, authority.principalKey);
    const inspected = await this.ports.inspectManager(identity, authority);
    await this.current(authority, identity.scope);
    if (
      inspected.availability !== "available" ||
      inspected.agentId !== identity.agentId ||
      inspected.workspaceId !== identity.workspaceId
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
  }

  private inScope(placement: ManagerPlacement, scope: ManagerScope): boolean {
    return (
      scope.kind === "host" ||
      (placement.hostId === this.ports.store.hostId && placement.projectId === scope.projectId)
    );
  }

  private async inspect(
    placement: ManagerPlacement,
    specialistId: string,
    authority: ManagerAuthority,
    scope: ManagerScope,
  ): Promise<ManagerPlacementInspection> {
    if (!this.inScope(placement, scope)) throw new ManagerError("MANAGER_SCOPE_INVALID");
    await this.current(authority, scope);
    const inspected = await this.ports.inspectPlacement(placement, authority);
    await this.current(authority, scope);
    if (!samePlacement(placement, inspected.placement))
      return { placement, availability: "changed" };
    const expected = this.ports.store.getConversationBinding(
      specialistId,
      placement.agentId,
      authority.principalKey,
    );
    if (
      expected &&
      inspected.conversation &&
      managerDigest(expected) !== managerDigest(inspected.conversation)
    )
      return { placement, availability: "changed" };
    if (expected && !inspected.conversation && inspected.availability === "available")
      return { placement, availability: "unknown" };
    return inspected;
  }

  async saveTeam(
    managerId: string,
    teamInput: ManagerTeamEdit,
    expectedRevision: number | undefined,
    authority: ManagerAuthority,
  ): Promise<ManagerTeam> {
    const team = ManagerTeamEditSchema.parse(teamInput);
    const { identity } = this.ports.store.requireManager(managerId, authority.principalKey);
    await this.checkManager(identity, authority);
    if (
      identity.scope.kind === "project" &&
      team.scope.kind === "project" &&
      (team.scope.hostId !== identity.hostId || team.scope.projectId !== identity.scope.projectId)
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const conversations: Record<string, ConversationBinding> = {};
    for (const member of team.members)
      for (const placement of member.placements) {
        const inspected = await this.inspect(placement, member.id, authority, identity.scope);
        if (inspected.availability !== "available") throw new ManagerError("MANAGER_SCOPE_INVALID");
        if (inspected.conversation) conversations[placement.agentId] = inspected.conversation;
      }
    await this.current(authority, identity.scope);
    return this.ports.store.saveTeam({
      managerId,
      team,
      expectedRevision,
      conversations,
      principalKey: authority.principalKey,
      requestId: authority.requestId,
      assertCurrent: () => authority.assertCurrent(),
    });
  }

  async rollover(
    managerId: string,
    teamId: string,
    specialistId: string,
    expectedRevision: number,
    placement: ManagerPlacement,
    authority: ManagerAuthority,
  ): Promise<ManagerTeam> {
    const { identity } = this.ports.store.requireManager(managerId, authority.principalKey);
    await this.checkManager(identity, authority);
    const inspected = await this.inspect(placement, specialistId, authority, identity.scope);
    if (inspected.availability !== "available") throw new ManagerError("MANAGER_SCOPE_INVALID");
    await this.current(authority, identity.scope);
    return this.ports.store.rollover({
      managerId,
      teamId,
      specialistId,
      expectedRevision,
      placement,
      conversation: inspected.conversation,
      principalKey: authority.principalKey,
      requestId: authority.requestId,
      assertCurrent: () => authority.assertCurrent(),
    });
  }

  private assertProjectContextsCurrent(
    managerId: string,
    projects: ManagerProjectContext[],
    authority: ManagerAuthority,
  ): void {
    for (const context of projects) {
      const persisted = this.ports.store.getProjectContext(
        managerId,
        context,
        authority.principalKey,
      );
      if (
        this.contextVersions.get(context) !==
        managerDigest(
          persisted
            ? {
                revision: persisted.revision,
                description: persisted.description,
                sources: persisted.sources,
              }
            : null,
        )
      )
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
    }
  }

  async snapshot(
    managerId: string,
    authority: ManagerAuthority,
    cursor?: string,
  ): Promise<ManagerSnapshot> {
    const { identity } = this.ports.store.requireManager(managerId, authority.principalKey);
    await this.checkManager(identity, authority);
    const page = this.ports.store.page(managerId, authority.principalKey, cursor);
    const pageRevision = this.ports.store.requireManager(
      managerId,
      authority.principalKey,
    ).revision;
    const teams: ManagerTeam[] = [];
    const tasks: ManagerTask[] = [];
    for (const task of page.tasks) {
      const delegated = this.ports.store.getTask(task.id, authority.principalKey)?.delegation;
      if (delegated) {
        if (!this.ports.execution?.delegated) throw new ManagerError("MANAGER_UNAVAILABLE");
        const delivered = await this.ports.execution.delegated.delivery(delegated, task, authority);
        await this.current(authority, identity.scope);
        const local = (value: { hostId: string; projectId: string; workspaceId: string }) =>
          value.hostId === identity.hostId &&
          value.projectId === delegated.binding.targetProjectId &&
          value.workspaceId === delegated.binding.targetWorkspaceId;
        if (
          delivered.proposal.sourceEvidence.some(
            (source) => !local(source) && source.passages.length,
          )
        )
          throw new ManagerError("MANAGER_ACCESS_DENIED");
        tasks.push(delivered);
        continue;
      }
      this.assertProposalScope(identity, task.proposal, task);
      if (!this.ports.execution) throw new ManagerError("MANAGER_UNAVAILABLE");
      await this.ports.execution.authorizeData({
        manager: identity,
        proposal: task.proposal,
        task,
        authority,
        purpose: "deliver",
      });
      await this.current(authority, identity.scope);
      const filtered = this.ports.filterTaskForDelivery
        ? await this.ports.filterTaskForDelivery(task, identity, authority)
        : task;
      await this.current(authority, identity.scope);
      tasks.push(filtered);
    }
    const projects = await this.projectContexts(identity, authority);
    for (const team of page.teams) {
      const members: ManagerTeam["members"] = [];
      for (const member of team.members) {
        const placements: ManagerPlacement[] = [];
        for (const placement of member.placements.filter((item) =>
          this.inScope(item, identity.scope),
        )) {
          const inspected = await this.inspect(placement, member.id, authority, identity.scope);
          placements.push({ ...placement, availability: inspected.availability });
        }
        members.push({ ...member, placements });
      }
      teams.push({ ...team, members });
    }
    await this.current(authority, identity.scope);
    const record = this.ports.store.requireManager(managerId, authority.principalKey);
    if (record.revision !== pageRevision) throw new ManagerError("MANAGER_REVISION_CONFLICT");
    if (!this.ports.assertDeliveryCurrent && (tasks.length || projects.length))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    this.assertProjectContextsCurrent(managerId, projects, authority);
    this.ports.assertDeliveryCurrent?.(identity, tasks, authority, projects);
    authority.assertCurrent();
    authority.signal?.throwIfAborted();
    return ManagerSnapshotSchema.parse({
      version: 1,
      revision: record.revision,
      manager: ManagerIdentitySchema.parse(identity),
      teams,
      tasks,
      projects,
      support: this.ports.support?.() ?? metadataOnlySupport,
      nextCursor: page.nextCursor,
    });
  }
}

export function createManagerService(ports: ManagerServicePorts): ManagerService {
  return new ManagerService(ports);
}
