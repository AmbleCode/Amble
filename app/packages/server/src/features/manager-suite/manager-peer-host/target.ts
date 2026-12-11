import { createHash } from "node:crypto";
import type { ManagerTask, ManagerReview } from "@getpaseo/protocol/manager";
import type { ManagerPeerEvidence, ManagerPeerPayload } from "@getpaseo/protocol/manager-peer";
import {
  managerDigest,
  managerProducerQueueTaskId,
  type ManagerAuthority,
  type ManagerDelegatedPorts,
} from "../manager/index.js";
import {
  captureManagerAuthority,
  type ManagerAuthorityPorts,
  type createLocalManagerHost,
} from "../manager-host/index.js";
import { createManagerPeerContent } from "../manager-peer-content/index.js";
import {
  ManagerPeerError,
  managerPeerDigest,
  type ManagerPeerGrant,
  type ManagerPeerAuthority,
  type ManagerPeerPorts,
} from "../manager-peer/index.js";
import {
  ManagerPeerEvidencePacketSchema,
  type ManagerPeerEvidencePacket,
} from "../manager-peer-evidence/index.js";
import { createManagerReviewRequest, ManagerReviewVerdictSchema } from "../manager-review/index.js";
import { managerConversationBinding } from "../manager/index.js";
import type { ManagerExecutionWitness } from "../manager/native-evidence/index.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { TaskQueueService } from "../../../server/agent/multitask-team/index.js";
import type { createManagerPeerHost } from "./management.js";
import { createManagerTargetExecution } from "./target-execution.js";

type Host = ReturnType<typeof createLocalManagerHost>;
type Peer = ReturnType<typeof createManagerPeerHost>;
function committedReviewPrompt(
  native: Awaited<ReturnType<AgentManager["readCommittedTimeline"]>>,
  witness: ManagerExecutionWitness,
): string {
  const user = native.rows.find((row) => row.seq === witness.user.sequence);
  const assistant = native.rows.find((row) => row.seq === witness.assistant.sequence);
  if (
    user?.item.type !== "user_message" ||
    assistant?.item.type !== "assistant_message" ||
    native.epoch !== witness.user.epoch ||
    user.turnId !== witness.turnId ||
    assistant.turnId !== witness.turnId ||
    user.item.clientMessageId !== witness.messageId ||
    textDigest(user.item.text) !== witness.user.textDigest ||
    assistant.item.text !== witness.assistant.text
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  return user.item.text;
}
const textDigest = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
/** Target authority always restores the approving target principal, independent of the source actor. */
export function createManagerPeerTarget(ports: {
  hostId: string;
  authority: ManagerAuthorityPorts;
  host(): Host;
  peer(): Peer;
  agents: AgentManager;
  queue: TaskQueueService;
  resource(
    selection: ManagerTask["proposal"]["reviewer"]["resource"],
    authority: ManagerAuthority,
  ): Promise<void>;
}) {
  const reads = new Map<string, { assertCurrent(): void | Promise<void>; digest: string }>();
  // Review guards queue a settled timeline read, so they are async and callers await them.
  const reviewGuards = new Map<string, () => Promise<void>>();
  const original = (grant: ManagerPeerGrant, requestId: string): ManagerAuthority => {
    const ref = grant.receipt.targetPrincipal;
    const authority = captureManagerAuthority(ports.authority, {
      requestId,
      origin: "continuation",
      localOwner: ref.principalId === "local-owner",
      ...(ref.principalId !== "local-owner" ? { principalId: ref.principalId } : {}),
      expectedAuthorityKey: ref.generation,
    });
    authority.assertScope({ kind: "host" });
    return {
      ...authority,
      origin: "delegated",
      durablePrincipal: { ...authority.durablePrincipal!, principalId: ref.principalId },
    };
  };
  async function validate(grant: ManagerPeerGrant, authority: ManagerAuthority) {
    authority.assertCurrent();
    const b = grant.binding;
    await ports.host().files.capturePlacement(
      {
        hostId: b.targetHostId,
        projectId: b.targetProjectId,
        workspaceId: b.targetWorkspaceId,
        path: ".",
      },
      authority,
    );
    const proposal = grant.enrollment.task.proposal;
    for (const allocation of [...proposal.steps, proposal.reviewer].filter(
      (p) =>
        p.hostId === b.targetHostId &&
        p.projectId === b.targetProjectId &&
        p.workspaceId === b.targetWorkspaceId,
    ))
      await ports.resource(allocation.resource, authority);
    const sources = proposal.sources.filter(
      (s) =>
        s.hostId === b.targetHostId &&
        s.projectId === b.targetProjectId &&
        s.workspaceId === b.targetWorkspaceId,
    );
    let actual = proposal.sourceEvidence.filter((e) => sources.some((s) => s.id === e.sourceId));
    try {
      for (const source of sources)
        ports
          .host()
          .assertNativeSourceCurrent(
            source,
            actual.find((e) => e.sourceId === source.id)!,
            authority,
          );
    } catch {
      actual = sources.length
        ? await ports.host().nativeSelectedKnowledge(
            sources.map((s) => s.id),
            authority,
          )
        : [];
    }
    for (const source of sources) {
      const expected = proposal.sourceEvidence.find((e) => e.sourceId === source.id);
      const found = actual.find((e) => e.sourceId === source.id);
      const strip = (value: typeof found) => {
        if (!value) return null;
        const { readAt: _readAt, ...body } = value;
        return body;
      };
      if (managerPeerDigest(strip(expected)) !== managerPeerDigest(strip(found)))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    }
    return {
      assertCurrent() {
        authority.assertCurrent();
        ports.host().files.assertPlacement(
          {
            hostId: b.targetHostId,
            projectId: b.targetProjectId,
            workspaceId: b.targetWorkspaceId,
            path: ".",
          },
          authority,
        );
        for (const source of sources) {
          const evidence = actual.find((e) => e.sourceId === source.id)!;
          ports.host().assertNativeSourceCurrent(source, evidence, authority);
        }
      },
    };
  }
  // The issuer lease is dispatch liveness. Reading finished, digest-bound content keeps the
  // grant, the native target guard and the recorded revision/digest checks, but not the lease.
  const assertLane = (grantId: string, finished: boolean) =>
    finished
      ? ports.peer().service.assertFinishedReadCurrent(grantId)
      : ports.peer().service.assertContinuationCurrent(grantId);
  // A dispatch authority paired with its finished-content view, for target-local inspection.
  const finishedViews = new WeakMap<ManagerAuthority, ManagerAuthority>();
  const target = async (grant: ManagerPeerGrant, requestId = "peer:target", finished = false) => {
    const authority = original(grant, requestId);
    const guard = await validate(grant, authority);
    const view = (finishedRead: boolean): ManagerAuthority => {
      const assertCurrent = () => {
        guard.assertCurrent();
        assertLane(grant.binding.grantId, finishedRead);
      };
      return {
        ...authority,
        assertCurrent,
        recheck: async () => {
          assertCurrent();
        },
      };
    };
    const value = view(finished);
    if (!finished) finishedViews.set(value, view(true));
    return value;
  };
  const peerAuthority = (
    grant: ManagerPeerGrant,
    requestId: string,
    finished = false,
  ): ManagerPeerAuthority => ({
    grant,
    requestId,
    reservationId: managerDigest([grant.binding.grantId, requestId, "read"]),
    ...(finished ? { finishedRead: true as const } : {}),
    assertCurrent() {
      assertLane(grant.binding.grantId, finished);
    },
  });
  const ensureAssociation = async (
    _grant: ManagerPeerGrant,
    peer: ManagerPeerAuthority,
    authority: ManagerAuthority,
  ) => {
    const resolved = await ports.host().service.resolve({ kind: "host" }, authority);
    peer.assertCurrent();
    await ports.host().service.associateDelegatedTask({ managerId: resolved.id }, peer, authority);
    return resolved.id;
  };
  const taskCurrent = (grant: ManagerPeerGrant, task: ManagerTask, authority: ManagerAuthority) => {
    authority.assertCurrent();
    const stored = ports.host().store.getTask(grant.binding.targetTaskId, authority.principalKey);
    if (
      !stored?.delegation ||
      stored.task.revision !== task.revision ||
      managerPeerDigest(stored.delegation.binding) !== managerPeerDigest(grant.binding)
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  };
  const outputsCurrent = (task: ManagerTask, authority: ManagerAuthority) => {
    authority.assertCurrent();
    for (const output of task.deliverables.filter(
      (item) => item.hostId === ports.hostId && item.availability === "available",
    ))
      ports
        .host()
        .files.assertFile(
          output,
          authority,
          output.revision,
          output.digest,
          Math.max(output.sizeBytes, 1),
        );
  };
  const content = createManagerPeerContent<ManagerAuthority>({
    lookup: async (grant, authority) => {
      const peer = peerAuthority(grant, authority.requestId, true);
      const record = await ports.host().service.readDelegatedTask(peer, authority);
      taskCurrent(grant, record.task, authority);
      return record.snapshot.deliverables;
    },
    readFile: (output, authority, maxBytes) =>
      ports.host().files.readFile(output, authority, maxBytes),
    snapshotFile: (output, authority, maxBytes) =>
      ports.host().files.snapshotFile(output, authority, maxBytes),
    assertDeliverableCurrent(grant, output, authority) {
      authority.assertCurrent();
      ports.peer().service.assertFinishedReadCurrent(grant.binding.grantId);
      const task = ports
        .host()
        .store.getTask(grant.binding.targetTaskId, authority.principalKey)?.task;
      if (!task?.deliverables.some((item) => managerPeerDigest(item) === managerPeerDigest(output)))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    },
  });
  const modern = createManagerTargetExecution({ ...ports, target, validate });
  const delegated: ManagerDelegatedPorts = {
    ...modern.delegated,
    async restoreAuthority(association) {
      const grant = ports.peer().grants.get(association.binding.grantId);
      if (!grant) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      return target(grant);
    },
    async validate(association, _task, authority) {
      const grant = ports.peer().grants.get(association.binding.grantId);
      if (!grant) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      const current = await validate(grant, authority);
      current.assertCurrent();
    },
    inspectResult: (_association, task, producers, authority) => {
      // Reading already-finished outputs is bound by their recorded revision and digest.
      const finished = finishedViews.get(authority) ?? authority;
      return ports
        .host()
        .evidence.inspectOutputs(
          task,
          producers,
          finished,
          ports.host().evidence.completedOutputPaths(task, producers, finished),
        );
    },
    async delivery(_association, task, authority) {
      authority.assertCurrent();
      return {
        ...task,
        proposal: {
          ...task.proposal,
          sourceEvidence: task.proposal.sourceEvidence.map((e) =>
            e.hostId === ports.hostId ? e : { ...e, availability: "denied", passages: [] },
          ),
        },
      };
    },
    async interruptSuspended(_association, run) {
      const actual = ports.agents.getAgent(run.agentId);
      if (
        actual?.activeForegroundTurnId &&
        actual.restartRecovery?.clientMessageId === run.clientMessageId
      )
        await ports.agents.cancelAgentRun(run.agentId);
    },
    async validateReview(association, packet, authority) {
      authority.assertCurrent();
      ports.peer().service.assertContinuationCurrent(association.binding.grantId);
      return {
        producers: packet.producerPlacements.map((placement, index) => ({
          placement,
          availability: "available",
          conversation: packet.producerWitnesses[index]!.conversation,
        })),
        assertCurrent() {
          authority.assertCurrent();
          ports.peer().service.assertContinuationCurrent(association.binding.grantId);
        },
      };
    },
    async dependencies(association, _stepIds, authority) {
      const assertCurrent = () => {
        authority.assertCurrent();
        ports.peer().service.assertContinuationCurrent(association.binding.grantId);
      };
      assertCurrent();
      return { assertCurrent };
    },
    assertCurrent(association, authority) {
      authority.assertCurrent();
      ports.peer().service.assertContinuationCurrent(association.binding.grantId);
    },
  };
  const execute: NonNullable<ManagerPeerPorts["execute"]> = async (grant, payload, peer) => {
    const authority = await target(grant, peer.requestId);
    if (payload.operation === "associateExecution") {
      await ensureAssociation(grant, peer, authority);
      const source = ports.peer().service.getCurrentExecutionObservation(grant.binding.grantId);
      source.assertCurrent();
      const evidence = {
        kind: "associated" as const,
        taskId: grant.binding.targetTaskId,
        execution: source.execution,
      };
      reads.set(peer.reservationId, {
        digest: managerPeerDigest(evidence),
        assertCurrent() {
          peer.assertCurrent();
          authority.assertCurrent();
          source.assertCurrent();
          const stored = ports
            .host()
            .store.getTask(grant.binding.targetTaskId, authority.principalKey);
          if (
            !stored?.delegation ||
            managerPeerDigest(stored.delegation.binding) !== managerPeerDigest(grant.binding)
          )
            throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        },
      });
      return evidence;
    }
    if (payload.operation === "resumeSubgraph") {
      await ports
        .host()
        .service.resumeDelegatedSubgraph({ stepIds: payload.stepIds }, peer, authority);
      return { kind: "accepted", taskId: grant.binding.targetTaskId };
    }
    if (payload.operation === "acceptSubgraph") {
      const managerId = await ensureAssociation(grant, peer, authority);
      await ports
        .host()
        .service.acceptDelegatedSubgraph({ managerId, stepIds: payload.stepIds }, peer, authority);
      return { kind: "accepted", taskId: grant.binding.targetTaskId };
    }
    if (payload.operation === "cancel") {
      await ports.host().service.cancelDelegatedSubgraph(peer, authority);
      return { kind: "cancelled", taskId: grant.binding.targetTaskId };
    }
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  };
  const readEvidence: NonNullable<ManagerPeerPorts["readEvidence"]> = async (
    grant,
    payload,
    peer,
  ) => {
    const authority = await target(grant, peer.requestId, peer.finishedRead === true);
    let evidence: ManagerPeerEvidence;
    let assertRead: () => void | Promise<void> = () => authority.assertCurrent();
    if (payload.operation === "discover") {
      const catalogue = await ports.host().nativeCatalogue(grant.binding.targetPin, authority);
      evidence = {
        kind: "discovery",
        projects: catalogue.projects
          .filter(
            (p) =>
              p.projectId === grant.binding.targetProjectId &&
              p.workspaceId === grant.binding.targetWorkspaceId,
          )
          .map((p) =>
            Object.assign({}, p, {
              sources: p.sources.filter((s) =>
                grant.enrollment.task.proposal.sources.some(
                  (x) => managerPeerDigest(x) === managerPeerDigest(s),
                ),
              ),
            }),
          ),
      };
    } else if (payload.operation === "selectedKnowledge") {
      evidence = {
        kind: "knowledge",
        sources: await ports.host().nativeSelectedKnowledge(payload.sourceIds, authority),
      };
    } else if (payload.operation === "outputBytes") {
      const read = await content.readChunk(grant, payload, authority, peer);
      evidence = read.evidence;
      assertRead = read.assertCurrent;
    } else if (payload.operation === "status") {
      if (!ports.host().store.getTask(grant.binding.targetTaskId, authority.principalKey)) {
        if (
          grant.enrollment.task.proposal.steps.some(
            (s) =>
              s.hostId === ports.hostId &&
              s.projectId === grant.binding.targetProjectId &&
              s.workspaceId === grant.binding.targetWorkspaceId,
          )
        )
          throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        await ensureAssociation(grant, peer, authority);
      }
      const value = await ports.host().service.readDelegatedTask(peer, authority);
      evidence = {
        kind: "status",
        taskId: value.task.id,
        taskRevision: value.task.revision,
        resultRevision: value.task.resultRevision,
        state: value.task.state,
        deliverables: value.snapshot.deliverables,
        ...(value.snapshot.review ? { review: value.snapshot.review } : {}),
      };
      assertRead = () => {
        taskCurrent(grant, value.task, authority);
        outputsCurrent(value.task, authority);
      };
    } else if (payload.operation === "reviewEvidence") {
      const actual = ports
        .host()
        .store.execution.list(grant.binding.targetTaskId)
        .some((record) => record.requestId === payload.attemptId && record.executionReviewDispatch);
      if (actual) {
        const captured = await modern.reviewPacket(grant, payload.attemptId, peer, authority);
        evidence = {
          kind: "review",
          review: captured.packet.review,
          inspectionDigest: captured.packet.inspection.inspectionDigest,
          sourceDigests: captured.packet.inspection.sourceDigests,
        };
        assertRead = captured.assertCurrent;
      } else {
        const packet = await reviewPacket(grant, payload.attemptId, peer, authority);
        evidence = {
          kind: "review",
          review: packet.review,
          inspectionDigest: packet.inspection.inspectionDigest,
          sourceDigests: packet.inspection.sourceDigests,
        };
        assertRead = async () => {
          taskCurrent(grant, packet.coreTask, authority);
          const guard = reviewGuards.get(payload.attemptId);
          if (!guard) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
          await guard();
        };
      }
    } else throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    peer.assertCurrent();
    await assertRead();
    reads.set(peer.reservationId, {
      digest: managerPeerDigest(evidence),
      async assertCurrent() {
        peer.assertCurrent();
        await assertRead();
        peer.assertCurrent();
      },
    });
    return evidence;
  };
  async function reviewPacket(
    grant: ManagerPeerGrant,
    attemptId: string,
    peer: ManagerPeerAuthority,
    authority: ManagerAuthority,
  ) {
    const actual = await ports.host().service.readDelegatedTask(peer, authority);
    const review = await ports.host().service.readDelegatedReview(attemptId, peer, authority);
    if (!review?.witness || !review.packet || !review.queued)
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const witness = review.witness;
    const native = await ports.agents.readCommittedTimeline(witness.agentId);
    const prompt = committedReviewPrompt(native, witness);
    const dispatch = review.packet;
    const request = createManagerReviewRequest(dispatch.sourceTask, attemptId, dispatch.inspection);
    const verdict = ManagerReviewVerdictSchema.parse(JSON.parse(witness.assistant.text));
    const { verdict: status, summary, ...stamped } = verdict;
    if (managerPeerDigest(request) !== managerPeerDigest(stamped))
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    const step = review.record.steps[0];
    if (!step?.inspection) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const limited =
      dispatch.inspection.sourceLimited || dispatch.inspection.outputs.some((o) => o.limited);
    const publicReview: ManagerReview = {
      attemptId,
      resultRevision: dispatch.sourceTask.resultRevision,
      status,
      reviewer: step.inspection.placement,
      turnId: witness.turnId,
      itemId: witness.assistant.itemId,
      evidenceDigest: managerPeerDigest([witness, dispatch.packetDigest]),
      outputDigests: request.outputDigests,
      summary: limited
        ? `${summary.slice(0, 1700)} Review covers bounded stored content; omitted content remains unverified.`
        : summary,
      completedAt: witness.completedAt,
    };
    for (const output of dispatch.sourceTask.deliverables.filter(
      (o) => o.hostId === ports.hostId,
    )) {
      const file = await ports
        .host()
        .files.readFile(output, authority, Math.max(output.sizeBytes, 1));
      if (
        file.revision !== output.revision ||
        createHash("sha256").update(file.bytes).digest("hex") !== output.digest
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    }
    const assertCurrent = async () => {
      taskCurrent(grant, actual.task, authority);
      peer.assertCurrent();
      // Queued read: settle first, then read, so no publication can overtake an earlier write.
      await ports.agents.awaitTimelineSettled(witness.agentId);
      const current = ports.agents.getAgent(witness.agentId);
      const cursor = await ports.agents.getTimelineHead(witness.agentId);
      if (
        managerPeerDigest(managerConversationBinding(current?.persistence)) !==
          managerPeerDigest(witness.conversation) ||
        !cursor ||
        cursor.epoch !== native.epoch ||
        cursor.seq !== native.sequence
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      for (const output of dispatch.sourceTask.deliverables.filter(
        (o) => o.hostId === ports.hostId,
      ))
        ports
          .host()
          .files.assertFile(
            output,
            authority,
            output.revision,
            output.digest,
            Math.max(output.sizeBytes, 1),
          );
      for (const source of dispatch.sourceTask.proposal.sources.filter(
        (s) => s.hostId === ports.hostId,
      )) {
        const evidence = dispatch.sourceTask.proposal.sourceEvidence.find(
          (e) => e.sourceId === source.id,
        );
        if (!evidence) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        ports.host().assertNativeSourceCurrent(source, evidence, authority);
      }
      // The task or lane can change while the timeline read is awaited.
      taskCurrent(grant, actual.task, authority);
      peer.assertCurrent();
    };
    await assertCurrent();
    reviewGuards.set(attemptId, assertCurrent);
    return ManagerPeerEvidencePacketSchema.parse({
      version: 1,
      kind: "review",
      binding: grant.binding,
      association: actual.snapshot.association,
      coreTask: actual.task,
      producerPlacements: dispatch.producerPlacements,
      producerWitnesses: dispatch.producerWitnesses,
      inspection: dispatch.inspection,
      reviewScope: "source-global",
      reviewedTask: dispatch.sourceTask,
      reviewerPlacement: step.inspection.placement,
      reviewerWitness: witness,
      committedPrompt: prompt,
      review: publicReview,
    }) as Extract<ManagerPeerEvidencePacket, { kind: "review" }>;
  }
  return {
    delegated,
    validate,
    target,
    original,
    targetPorts: {
      currentExecution: modern.currentExecution,
      validateExecution: modern.validateExecution,
      assertExecutionCurrent: modern.assertExecutionCurrent,
      executeExecution: modern.executeExecution,
      currentTarget: async (grant) => {
        const authority = original(grant, "peer:target-current");
        return validate(grant, authority);
      },
      currentSource: async (_grant, _socket, observation) => ({
        assertCurrent: observation.assertCurrent,
      }),
      execute,
      readEvidence,
      async executeReview(grant, packet, peer, control) {
        const authority = await target(grant, peer.requestId);
        if (control.operation === "resumeReview") {
          const existing = await ports
            .host()
            .service.readDelegatedReview(control.attemptId, peer, authority);
          if (!existing.packet || managerPeerDigest(existing.packet) !== managerPeerDigest(packet))
            throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
          await ports.host().service.resumeDelegatedReview(control.attemptId, peer, authority);
          return { kind: "accepted", taskId: grant.binding.targetTaskId };
        }
        const managerId = await ensureAssociation(grant, peer, authority);
        await ports.host().service.acceptDelegatedReview({ managerId, packet }, peer, authority);
        return { kind: "accepted", taskId: grant.binding.targetTaskId };
      },
      assertReviewCurrent(_grant, packet, peer) {
        peer.assertCurrent();
        if (packet.packetDigest.length !== 64)
          throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      },
      async assertEvidenceCurrent(_grant, _payload, evidence, peer) {
        const read = reads.get(peer.reservationId);
        if (!read || read.digest !== managerPeerDigest(evidence))
          throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        await read.assertCurrent();
      },
      async reconcile(grant, payload, peer) {
        const authority = await target(grant, peer.requestId);
        const record = ports
          .host()
          .store.getTask(grant.binding.targetTaskId, authority.principalKey);
        if (!record) return undefined;
        if (payload.operation === "associateExecution") {
          const source = ports.peer().service.getCurrentExecutionObservation(grant.binding.grantId);
          source.assertCurrent();
          return { kind: "associated", taskId: record.task.id, execution: source.execution };
        }
        if (payload.operation === "applyExecutionPlan") {
          const current = ports.host().service.getEffectiveExecution(record.task.id, authority);
          current.assertCurrent();
          if (managerPeerDigest(current.execution) !== managerPeerDigest(payload.execution))
            return undefined;
          return { kind: "executionPlan", taskId: record.task.id, execution: current.execution };
        }
        if (payload.operation === "cancel")
          return record.task.state === "cancelled"
            ? { kind: "cancelled", taskId: record.task.id }
            : undefined;
        if (payload.operation === "resumeSubgraph" || payload.operation === "resumeReview") {
          const resumed = await ports
            .host()
            .service.hasResumedDelegatedOperation(
              payload.operation === "resumeSubgraph"
                ? { stepIds: payload.stepIds }
                : { attemptId: payload.attemptId },
              peer,
              authority,
            );
          return resumed ? { kind: "accepted", taskId: record.task.id } : undefined;
        }
        if (payload.operation === "acceptSubgraph") {
          const admitted = ports
            .host()
            .store.execution.list()
            .filter(
              (r) =>
                r.taskId === record.task.id && r.role === "producer" && r.phase !== "cancelled",
            );
          if (
            payload.stepIds.every((id) =>
              admitted.some((r) => {
                const queued = ports.queue.store.get(r.parentId, r.requestId);
                return queued?.tasks.some(
                  (s) =>
                    s.id ===
                    managerProducerQueueTaskId(
                      record.task.id,
                      record.task.proposal.revision,
                      id,
                      record.task.executionGeneration ?? 0,
                    ),
                );
              }),
            )
          )
            return { kind: "accepted", taskId: record.task.id };
          return undefined;
        }
        if (payload.operation === "acceptReview") {
          if (payload.execution) {
            const found = await ports
              .host()
              .service.readDelegatedExecutionReview(payload.attemptId, peer, authority);
            return found ? { kind: "accepted", taskId: record.task.id } : undefined;
          }
          const found = await ports
            .host()
            .service.readDelegatedReview(payload.attemptId, peer, authority);
          return found ? { kind: "accepted", taskId: record.task.id } : undefined;
        }
        return undefined;
      },
      suspended(grant) {
        ports.host().service.suspendDelegatedGrant(grant.binding.grantId);
      },
    } satisfies Omit<ManagerPeerPorts, "verifyEnrollment">,
    async privateEvidence(
      payload: ManagerPeerPayload,
      result: { grantId: string; reservationId: string; requestId: string },
    ) {
      if (
        ![
          "status",
          "acceptSubgraph",
          "resumeSubgraph",
          "acceptReview",
          "resumeReview",
          "reviewEvidence",
          "associateExecution",
          "applyExecutionPlan",
        ].includes(payload.operation)
      )
        return undefined;
      const grant = ports.peer().grants.get(result.grantId);
      if (!grant) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      const peer: ManagerPeerAuthority = {
        ...peerAuthority(grant, result.requestId),
        reservationId: result.reservationId,
      };
      const authority = await target(grant, result.requestId);
      const record = await ports.host().service.readDelegatedTask(peer, authority);
      const modernReview =
        payload.operation === "reviewEvidence" &&
        ports
          .host()
          .store.execution.list(grant.binding.targetTaskId)
          .some((item) => item.requestId === payload.attemptId && item.executionReviewDispatch);
      const executionReview =
        modernReview && payload.operation === "reviewEvidence"
          ? await modern.reviewPacket(grant, payload.attemptId, peer, authority)
          : undefined;
      const packet =
        payload.operation === "reviewEvidence"
          ? (executionReview?.packet ??
            (await reviewPacket(grant, payload.attemptId, peer, authority)))
          : undefined;
      return {
        packet: {
          snapshot: record.snapshot,
          observedAt: Date.now(),
          ...(packet ? { evidence: packet } : {}),
        },
        async assertCurrent() {
          taskCurrent(grant, record.task, authority);
          outputsCurrent(record.task, authority);
          if (executionReview) await executionReview.assertCurrent();
          else if (packet) await reviewGuards.get(packet.inspection.attemptId)!();
        },
      };
    },
    async close() {
      content.close();
      await content.settled();
      reads.clear();
      reviewGuards.clear();
    },
  };
}
