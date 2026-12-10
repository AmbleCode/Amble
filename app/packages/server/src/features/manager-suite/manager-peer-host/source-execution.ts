import { randomUUID } from "node:crypto";
import type { ManagerTask } from "@getpaseo/protocol/manager";
import type { ManagerPeerPayload } from "@getpaseo/protocol/manager-peer";
import type {
  ManagerAuthority,
  ManagerRemoteInput,
  ManagerRemotePorts,
  ManagerCurrentRemoteSnapshot,
} from "../manager/index.js";
import type { createLocalManagerHost } from "../manager-host/index.js";
import { ManagerPeerError, managerPeerDigest } from "../manager-peer/index.js";
import {
  createManagerPeerExecutionEvidenceVerifier,
  type ManagerPeerExecutionControlPacket,
  type ManagerPeerExecutionEvidencePacket,
  type ManagerPeerExecutionReviewPacket,
  type ManagerPeerTerminal,
} from "../manager-peer-execution/index.js";
import type { ManagerPeerLink } from "./links-store.js";

type Host = ReturnType<typeof createLocalManagerHost>;
interface Capture {
  packet: ManagerPeerExecutionEvidencePacket;
  assertCurrent(): void;
}

/** Source signs only the exact persisted native operation; this adapter never allocates a foreign task. */
export function createManagerSourceExecution(ports: {
  host(): Host;
  link(
    input: Pick<ManagerRemoteInput, "task" | "hostId" | "projectId" | "workspaceId">,
  ): ManagerPeerLink;
  request(
    link: ManagerPeerLink,
    requestId: string,
    payload: ManagerPeerPayload,
    input?: ManagerRemoteInput,
    assertCurrent?: () => void,
    packet?: ManagerPeerExecutionControlPacket,
  ): Promise<unknown>;
  status(link: ManagerPeerLink, requestId: string): Promise<ManagerCurrentRemoteSnapshot>;
  evidence(grantId: string): Capture | undefined;
}) {
  const reviews = new Map<string, ManagerPeerExecutionReviewPacket>();
  // The latest review reply for each grant, with its own age and connection guard. Status polls
  // replace the grant's latest reply but not this one, so a saved review stays checkable, and a
  // newer review that says something else still refuses it.
  const replies = new Map<string, Capture>();
  const readReview = async (
    link: ManagerPeerLink,
    requestId: string,
    payload: ManagerPeerPayload,
  ) => {
    await ports.request(link, requestId, payload);
    const reply = ports.evidence(link.binding.grantId);
    if (reply?.packet.kind === "execution-review") replies.set(link.binding.grantId, reply);
    return reply;
  };
  const assertTerminals = (
    taskId: string,
    entries: ManagerPeerTerminal[],
    authority: ManagerAuthority,
  ) => {
    authority.assertCurrent();
    for (const entry of entries) {
      const actual = ports.host().service.getProducerTerminal(taskId, entry.stepId, authority);
      if (!actual || managerPeerDigest(actual) !== managerPeerDigest(entry))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    }
  };
  // Qualification reads the latest peer reply. A saved review passes its own reply instead.
  const validate = (
    packet: ManagerPeerExecutionEvidencePacket,
    authority: ManagerAuthority,
    reply = () => ports.evidence(packet.binding.grantId),
  ) => {
    const current = ports.host().service.getEffectiveExecution(packet.sourceTask.id, authority);
    if (
      managerPeerDigest(current.execution) !== managerPeerDigest(packet.execution) ||
      managerPeerDigest(current.approvedEnvelope) !==
        managerPeerDigest(packet.sourceTask.proposal) ||
      managerPeerDigest(current.plan ?? null) !== managerPeerDigest(packet.plan ?? null)
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    const assertCurrent = () => {
      current.assertCurrent();
      assertTerminals(packet.sourceTask.id, packet.producerTerminals, authority);
      const captured = reply();
      if (!captured || managerPeerDigest(captured.packet) !== managerPeerDigest(packet))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      captured.assertCurrent();
    };
    assertCurrent();
    return { assertCurrent };
  };
  const verifier = createManagerPeerExecutionEvidenceVerifier({
    async readCurrent(packet, authority) {
      const managerAuthority = authority as ManagerAuthority;
      const task = ports
        .host()
        .service.getEffectiveExecution(packet.sourceTask.id, managerAuthority).task;
      const link = ports.link({
        task,
        hostId: packet.binding.targetHostId,
        projectId: packet.binding.targetProjectId,
        workspaceId: packet.binding.targetWorkspaceId,
      });
      const reply = await readReview(link, `execution-review-read:${randomUUID()}`, {
        operation: "reviewEvidence",
        execution: packet.execution,
        attemptId: packet.kind === "execution-review" ? packet.inspection.attemptId : "unavailable",
        resultRevision: packet.sourceTask.resultRevision,
        deliverableIds: packet.sourceTask.deliverables.map((output) => output.id).slice(0, 12),
      });
      authority.assertCurrent();
      return reply?.packet;
    },
    validateExecution: async (packet, authority) => validate(packet, authority as ManagerAuthority),
    assertEvidenceCurrent: (packet, authority) =>
      validate(packet, authority as ManagerAuthority).assertCurrent(),
  });
  async function send(
    input: ManagerRemoteInput,
    authority: ManagerAuthority,
    payload: ManagerPeerPayload,
    packet?: ManagerPeerExecutionControlPacket,
  ): Promise<ManagerCurrentRemoteSnapshot> {
    if (!input.recordId || !input.execution) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const current = ports.host().service.getExecutionOperationForProof(
      {
        recordId: input.recordId,
        operation: payload.operation,
        requestId: input.requestId,
        ...(packet ? { packetDigest: packet.packetDigest } : {}),
      },
      authority,
    );
    if (
      managerPeerDigest(current.execution) !== managerPeerDigest(input.execution) ||
      managerPeerDigest(current.packet ?? null) !== managerPeerDigest(packet ?? null)
    )
      throw new ManagerPeerError("MANAGER_PEER_APPROVAL_REQUIRED");
    const link = ports.link(input);
    const assertCurrent = () => {
      current.assertCurrent();
      if (packet)
        assertTerminals(
          input.task.id,
          packet.kind === "execution-review-dispatch"
            ? packet.producerTerminals
            : packet.dependencies,
          authority,
        );
    };
    assertCurrent();
    const result = await ports.request(
      link,
      input.requestId,
      payload,
      input,
      assertCurrent,
      packet,
    );
    assertCurrent();
    if (!result) throw new ManagerPeerError("MANAGER_PEER_EXECUTION_UNCERTAIN");
    const observed = await ports.status(link, `execution-status:${input.requestId}`);
    observed.assertCurrent();
    if (
      payload.operation !== "associateExecution" &&
      managerPeerDigest(observed.snapshot.execution) !== managerPeerDigest(input.execution)
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    return observed;
  }
  const remote: Pick<
    ManagerRemotePorts,
    | "associate"
    | "startExecution"
    | "applyExecutionPlan"
    | "resumeExecution"
    | "startExecutionReview"
    | "qualifyExecutionReview"
  > = {
    associate: (input, authority) =>
      send(input, authority, { operation: "associateExecution", execution: input.execution! }),
    startExecution: (input, authority) =>
      send(
        input,
        authority,
        {
          operation: "acceptSubgraph",
          execution: input.packet.execution,
          stepIds: input.packet.stepIds,
          packetDigest: input.packet.packetDigest,
        },
        input.packet,
      ),
    applyExecutionPlan: (input, authority) =>
      send(
        input,
        authority,
        {
          operation: "applyExecutionPlan",
          execution: input.packet.execution,
          packetDigest: input.packet.packetDigest,
        },
        input.packet,
      ),
    startExecutionReview: (input, authority) =>
      send(
        input,
        authority,
        {
          operation: "acceptReview",
          execution: input.packet.execution,
          attemptId: input.packet.attemptId,
          resultRevision: input.packet.sourceTask.resultRevision,
          packetDigest: input.packet.packetDigest,
        },
        input.packet,
      ),
    resumeExecution: (input, authority) =>
      input.packet.kind === "execution-review-dispatch"
        ? send(
            input,
            authority,
            {
              operation: "resumeReview",
              execution: input.packet.execution,
              attemptId: input.packet.attemptId,
              resultRevision: input.packet.sourceTask.resultRevision,
              packetDigest: input.packet.packetDigest,
            },
            input.packet,
          )
        : send(
            input,
            authority,
            {
              operation: "resumeSubgraph",
              execution: input.packet.execution,
              stepIds: input.stepIds,
              packetDigest: input.packet.packetDigest,
            },
            input.packet,
          ),
    async qualifyExecutionReview(input, snapshot, authority) {
      const link = ports.link(input);
      const record = input.recordId && ports.host().store.remote.get(input.recordId);
      const original =
        record &&
        ports.host().store.remote.readExecutionDispatch(record.id, authority.principalKey);
      if (!original || original.kind !== "execution-review-dispatch")
        throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const captured = await readReview(link, `execution-review:${randomUUID()}`, {
        operation: "reviewEvidence",
        execution: original.execution,
        attemptId: original.attemptId,
        resultRevision: input.task.resultRevision,
        deliverableIds: input.task.deliverables.map((output) => output.id).slice(0, 12),
      });
      if (
        !captured ||
        captured.packet.kind !== "execution-review" ||
        snapshot.association.coreTaskId !== captured.packet.association.coreTaskId
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      const verified = await verifier.verifySourceReview(captured.packet, input.task, authority);
      if (verified.packet.kind !== "execution-review")
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      reviews.set(verified.packet.review.attemptId, verified.packet);
      return verified.packet.review;
    },
  };
  return {
    remote,
    async dependencies(
      input: { task: ManagerTask; execution: unknown; producerTerminals: ManagerPeerTerminal[] },
      authority: ManagerAuthority,
    ) {
      const current = ports.host().service.getEffectiveExecution(input.task.id, authority);
      if (managerPeerDigest(current.execution) !== managerPeerDigest(input.execution))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      const assertCurrent = () => {
        current.assertCurrent();
        assertTerminals(input.task.id, input.producerTerminals, authority);
      };
      assertCurrent();
      return { assertCurrent };
    },
    assertReviewCurrent(
      task: ManagerTask,
      review: NonNullable<ManagerTask["review"]>,
      authority: ManagerAuthority,
    ): boolean {
      const captured = reviews.get(review.attemptId);
      if (!captured) return false;
      if (
        captured.sourceTask.id !== task.id ||
        captured.sourceTask.resultRevision !== task.resultRevision ||
        managerPeerDigest(captured.review) !== managerPeerDigest(review)
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      validate(captured, authority, () => replies.get(captured.binding.grantId)).assertCurrent();
      return true;
    },
  };
}
