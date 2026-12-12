import { createHash } from "node:crypto";
import type { ManagerReview } from "@getpaseo/protocol/manager";
import type { ManagerPeerPayload } from "@getpaseo/protocol/manager-peer";
import {
  assertManagerAdaptation,
  managerConversationBinding,
  type ManagerAuthority,
  type ManagerDelegatedPorts,
} from "../manager/index.js";
import type { createLocalManagerHost } from "../manager-host/index.js";
import {
  ManagerPeerError,
  managerPeerDigest,
  type ManagerPeerGrant,
  type ManagerPeerAuthority,
} from "../manager-peer/index.js";
import {
  ManagerPeerExecutionEvidenceSchema,
  createManagerPeerExecutionReviewContext,
  type ManagerPeerExecutionPacket,
  type ManagerPeerExecutionReviewPacket,
  type ManagerPeerExecutionReviewDispatch,
  type ManagerPeerTerminal,
} from "../manager-peer-execution/index.js";
import {
  createManagerExecutionReviewRequest,
  ManagerReviewVerdictSchema,
} from "../manager-review/index.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import type { createManagerPeerHost } from "./management.js";
import type { ManagerExecutionWitness } from "../manager/native-evidence/index.js";

type Host = ReturnType<typeof createLocalManagerHost>;
type Peer = ReturnType<typeof createManagerPeerHost>;
const textDigest = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
function committedPrompt(
  timeline: Awaited<ReturnType<AgentManager["readCommittedTimeline"]>>,
  witness: ManagerExecutionWitness,
): string {
  const user = timeline.rows.find((row) => row.seq === witness.user.sequence);
  const assistant = timeline.rows.find((row) => row.seq === witness.assistant.sequence);
  if (
    user?.item.type !== "user_message" ||
    assistant?.item.type !== "assistant_message" ||
    user.item.clientMessageId !== witness.messageId ||
    user.turnId !== witness.turnId ||
    assistant.turnId !== witness.turnId ||
    timeline.epoch !== witness.user.epoch ||
    textDigest(user.item.text) !== witness.user.textDigest ||
    assistant.item.text !== witness.assistant.text
  )
    throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  return user.item.text;
}

/** Native semantic fences stay on the Target; Source execution is certified separately by the proof lease. */
export function createManagerTargetExecution(ports: {
  hostId: string;
  host(): Host;
  peer(): Peer;
  agents: AgentManager;
  target(grant: ManagerPeerGrant, requestId?: string): Promise<ManagerAuthority>;
  validate(
    grant: ManagerPeerGrant,
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }>;
  resource(
    selection: ManagerPeerExecutionReviewDispatch["sourceTask"]["proposal"]["reviewer"]["resource"],
    authority: ManagerAuthority,
  ): Promise<void>;
}) {
  const guards = new Map<string, () => void>();
  const local = (entry: ManagerPeerTerminal, grant: ManagerPeerGrant) =>
    entry.placement.hostId === grant.binding.targetHostId &&
    entry.placement.projectId === grant.binding.targetProjectId &&
    entry.placement.workspaceId === grant.binding.targetWorkspaceId;
  const assertTerminals = (
    grant: ManagerPeerGrant,
    entries: ManagerPeerTerminal[],
    authority: ManagerAuthority,
  ) => {
    authority.assertCurrent();
    const observed = ports.peer().service.getCurrentExecutionObservation(grant.binding.grantId);
    observed.assertCurrent();
    for (const entry of entries) {
      if (managerPeerDigest(entry.execution) !== managerPeerDigest(observed.execution))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      if (local(entry, grant)) {
        const actual = ports
          .host()
          .service.getProducerTerminal(grant.binding.targetTaskId, entry.stepId, authority);
        if (!actual || managerPeerDigest(actual) !== managerPeerDigest(entry))
          throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      }
    }
  };
  async function validatePacket(
    grant: ManagerPeerGrant,
    packet: ManagerPeerExecutionPacket,
    authority: ManagerAuthority,
  ) {
    const native = await ports.validate(grant, authority);
    const stored = ports.host().store.getTask(grant.binding.targetTaskId, authority.principalKey);
    if (
      !stored?.delegation ||
      managerPeerDigest(packet.sourceTask.proposal) !==
        managerPeerDigest(stored.approvedEnvelope) ||
      managerPeerDigest(packet.binding) !== managerPeerDigest(stored.delegation.binding) ||
      packet.association.coreTaskId !== stored.task.id ||
      packet.association.coreProposalDigest !== stored.task.proposal.digest ||
      packet.association.coreProposalRevision !== stored.task.proposal.revision ||
      packet.association.associationRevision !== stored.delegation.revision ||
      packet.association.operationReservationId !== stored.delegation.operationReservationId
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    if (packet.plan) assertManagerAdaptation(stored.approvedEnvelope!, packet.plan);
    const association = stored.delegation;
    for (const allocation of [
      ...(packet.plan?.steps ?? packet.sourceTask.proposal.steps),
      packet.sourceTask.proposal.reviewer,
    ].filter(
      (item) =>
        item.hostId === ports.hostId &&
        item.projectId === grant.binding.targetProjectId &&
        item.workspaceId === grant.binding.targetWorkspaceId,
    )) {
      await ports.resource(allocation.resource, authority);
      native.assertCurrent();
    }
    const entries = "producerTerminals" in packet ? packet.producerTerminals : packet.dependencies;
    const assertCurrent = () => {
      native.assertCurrent();
      const source = ports.peer().service.getCurrentExecutionObservation(grant.binding.grantId);
      source.assertCurrent();
      if (managerPeerDigest(source.execution) !== managerPeerDigest(packet.execution))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      const latest = ports.host().store.getTask(grant.binding.targetTaskId, authority.principalKey);
      if (
        !latest?.delegation ||
        ["cancelled", "complete", "uncertain"].includes(latest.task.state) ||
        managerPeerDigest(latest.durablePrincipal) !== managerPeerDigest(stored.durablePrincipal) ||
        managerPeerDigest(latest.delegation.binding) !== managerPeerDigest(association.binding)
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      const target = ports.host().service.getEffectiveExecution(latest.task.id, authority);
      if (
        target.execution.generation > packet.execution.generation ||
        (target.execution.generation === packet.execution.generation &&
          managerPeerDigest(target.execution) !== managerPeerDigest(packet.execution))
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      assertTerminals(grant, entries, authority);
    };
    assertCurrent();
    guards.set(
      packet.kind === "execution-review" || packet.kind === "execution-producers"
        ? managerPeerDigest(packet)
        : packet.packetDigest,
      assertCurrent,
    );
    return { assertCurrent };
  }
  const delegated: Pick<
    ManagerDelegatedPorts,
    "validateExecution" | "validateExecutionReview" | "executionDependencies"
  > = {
    async validateExecution(association, packet, authority) {
      const grant = ports.peer().grants.get(association.binding.grantId);
      if (!grant) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      return validatePacket(grant, packet, authority);
    },
    async validateExecutionReview(association, packet, authority) {
      const grant = ports.peer().grants.get(association.binding.grantId);
      if (!grant) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      const guard = await validatePacket(grant, packet, authority);
      return {
        ...guard,
        producers: packet.producerTerminals.map((entry) => ({
          placement: entry.placement,
          availability: "available" as const,
          conversation:
            entry.terminal.kind === "completed"
              ? entry.terminal.witness.conversation
              : entry.terminal.receipt.conversation,
        })),
      };
    },
    async executionDependencies(association, _stepIds, entries, authority) {
      const grant = ports.peer().grants.get(association.binding.grantId);
      if (!grant) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      const assertCurrent = () => assertTerminals(grant, entries, authority);
      assertCurrent();
      return { assertCurrent };
    },
  };
  async function reviewPacket(
    grant: ManagerPeerGrant,
    attemptId: string,
    peer: ManagerPeerAuthority,
    authority: ManagerAuthority,
  ) {
    const current = await ports.host().service.readDelegatedTask(peer, authority);
    const actual = await ports
      .host()
      .service.readDelegatedExecutionReview(attemptId, peer, authority);
    if (!actual.witness || !actual.queued || actual.queued.phase !== "completed")
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const packet = actual.packet;
    const witness = actual.witness;
    const timeline = await ports.agents.readCommittedTimeline(witness.agentId);
    const prompt = committedPrompt(timeline, witness);
    const context = createManagerPeerExecutionReviewContext(
      {
        proposal: packet.sourceTask.proposal,
        generation: packet.execution.generation,
        plan: packet.plan,
      },
      packet.producerTerminals,
    );
    const request = createManagerExecutionReviewRequest(
      packet.sourceTask,
      attemptId,
      packet.inspection,
      context,
    );
    const {
      verdict: status,
      summary,
      ...stamped
    } = ManagerReviewVerdictSchema.parse(JSON.parse(witness.assistant.text));
    if (managerPeerDigest(stamped) !== managerPeerDigest(request))
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    const placement = actual.record.steps[0]?.inspection?.placement;
    if (!placement) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const limited =
      packet.inspection.sourceLimited || packet.inspection.outputs.some((output) => output.limited);
    const review: ManagerReview = {
      attemptId,
      resultRevision: packet.sourceTask.resultRevision,
      status,
      reviewer: placement,
      turnId: witness.turnId,
      itemId: witness.assistant.itemId,
      evidenceDigest: textDigest(witness.assistant.text),
      outputDigests: request.outputDigests,
      summary: limited
        ? `${summary.slice(0, 1700)} Review covers bounded stored content; omitted content remains unverified.`
        : summary,
      completedAt: witness.completedAt,
    };
    for (const output of packet.sourceTask.deliverables.filter(
      (item) => item.hostId === ports.hostId,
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
    const scope = await validatePacket(grant, packet, authority);
    const assertCurrent = async () => {
      scope.assertCurrent();
      peer.assertCurrent();
      // Queued read: settle first, then read, so no publication can overtake an earlier write.
      await ports.agents.awaitTimelineSettled(witness.agentId);
      const cursor = await ports.agents.getTimelineHead(witness.agentId);
      // The task, lane or execution can change while the timeline read is awaited.
      scope.assertCurrent();
      peer.assertCurrent();
      const stored = ports.host().store.getTask(current.task.id, authority.principalKey);
      if (
        stored?.task.revision !== current.task.revision ||
        managerPeerDigest(
          managerConversationBinding(ports.agents.getAgent(witness.agentId)?.persistence),
        ) !== managerPeerDigest(witness.conversation) ||
        !cursor ||
        cursor.epoch !== timeline.epoch ||
        cursor.seq !== timeline.sequence
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      for (const output of packet.sourceTask.deliverables.filter(
        (item) => item.hostId === ports.hostId,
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
    await assertCurrent();
    const evidence = ManagerPeerExecutionEvidenceSchema.parse({
      version: 1,
      kind: "execution-review",
      binding: grant.binding,
      association: current.snapshot.association,
      sourceTask: packet.sourceTask,
      coreTask: current.task,
      execution: packet.execution,
      plan: packet.plan,
      producerTerminals: packet.producerTerminals,
      inspection: packet.inspection,
      reviewerPlacement: placement,
      reviewerWitness: witness,
      committedPrompt: prompt,
      review,
    }) as ManagerPeerExecutionReviewPacket;
    return { packet: evidence, assertCurrent };
  }
  return {
    delegated,
    reviewPacket,
    async currentExecution(grant: ManagerPeerGrant, peer: ManagerPeerAuthority) {
      const source = ports.peer().service.getCurrentExecutionObservation(grant.binding.grantId);
      peer.assertCurrent();
      source.assertCurrent();
      return source;
    },
    async validateExecution(
      grant: ManagerPeerGrant,
      packet: ManagerPeerExecutionPacket,
      peer: ManagerPeerAuthority,
    ) {
      const authority = await ports.target(grant, peer.requestId);
      const guard = await validatePacket(grant, packet, authority);
      return {
        assertCurrent() {
          peer.assertCurrent();
          guard.assertCurrent();
        },
      };
    },
    assertExecutionCurrent(
      _grant: ManagerPeerGrant,
      packet: ManagerPeerExecutionPacket,
      peer: ManagerPeerAuthority,
    ) {
      peer.assertCurrent();
      const guard = guards.get(
        "packetDigest" in packet ? packet.packetDigest : managerPeerDigest(packet),
      );
      if (!guard) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      guard();
    },
    async executeExecution(
      grant: ManagerPeerGrant,
      packet: ManagerPeerExecutionPacket,
      peer: ManagerPeerAuthority,
      control: ManagerPeerPayload,
    ) {
      const authority = await ports.target(grant, peer.requestId);
      if (packet.kind === "execution-plan" && control.operation === "applyExecutionPlan")
        await ports.host().service.applyDelegatedExecutionPlan(packet, peer, authority);
      else if (packet.kind === "execution-dispatch" && control.operation === "acceptSubgraph")
        await ports.host().service.acceptDelegatedExecution(packet, peer, authority);
      else if (
        (packet.kind === "execution-dispatch" && control.operation === "resumeSubgraph") ||
        (packet.kind === "execution-review-dispatch" && control.operation === "resumeReview")
      )
        await ports.host().service.resumeDelegatedExecution(packet, peer, authority, control);
      else if (packet.kind === "execution-review-dispatch" && control.operation === "acceptReview")
        await ports.host().service.acceptDelegatedExecutionReview(packet, peer, authority);
      else throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      peer.assertCurrent();
      authority.assertCurrent();
      const current = ports
        .host()
        .service.getEffectiveExecution(grant.binding.targetTaskId, authority);
      current.assertCurrent();
      if (managerPeerDigest(current.execution) !== managerPeerDigest(packet.execution))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      return control.operation === "applyExecutionPlan"
        ? {
            kind: "executionPlan" as const,
            taskId: grant.binding.targetTaskId,
            execution: current.execution,
          }
        : { kind: "accepted" as const, taskId: grant.binding.targetTaskId };
    },
  };
}
