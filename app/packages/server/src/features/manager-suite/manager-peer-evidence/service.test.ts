import { readFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  generateKeyPair,
  exportPublicKey,
  deriveSharedKey,
  importPublicKey,
} from "@getpaseo/relay/e2ee";
import { ManagerTaskSchema, type ManagerPlacement } from "@getpaseo/protocol/manager";
import { ManagerPeerEnrollmentSchema } from "@getpaseo/protocol/manager-peer";
import { createManagerTurnWitness } from "../manager/native-evidence/index.js";
import { createManagerReviewService } from "../manager-review/index.js";
import {
  ManagerPeerStore,
  ManagerPeerError,
  managerPeerPayloadDigest,
  createManagerPeerProofPort,
  createManagerPeerService,
  managerPeerChallengeRequest,
  type ManagerPeerPorts,
} from "../manager-peer/index.js";
import {
  createManagerPeerEvidenceVerifier,
  ManagerPeerEvidencePacketSchema,
  sealManagerPeerReviewDispatch,
  validateManagerPeerReviewDispatch,
  managerPeerReviewDispatchDigest,
  type ManagerPeerReviewPacket,
  type ManagerPeerEvidencePacket,
  type ManagerPeerEvidenceAuthority,
} from "./index.js";
import { managerPeerExecutionRef } from "../manager-peer-execution/index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const disposals: Array<() => void> = [];
afterEach(() => {
  for (const dispose of disposals.splice(0).toReversed()) dispose();
});
const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

/** Synthetic committed rows exercise the real canonical witness owner; no native provider is run. */
function witness(
  placement: ManagerPlacement,
  queueId: string,
  objective: string,
  prompt: string,
  text: string,
  nativeId: string,
) {
  const turnId = `${queueId}-turn`;
  const messageId = `${queueId}-message`;
  type Input = Parameters<typeof createManagerTurnWitness>[0];
  return createManagerTurnWitness({
    batch: { parentId: "native-target-manager", requestId: "native-batch" } as Input["batch"],
    task: { id: queueId, agentId: placement.agentId, messageId, objective } as Input["task"],
    hostId: placement.hostId,
    messageId,
    turnId,
    terminalTurnId: turnId,
    prompt,
    conversation: { provider: "codex", nativeId },
    committed: {
      epoch: `epoch-${queueId}`,
      rows: [
        {
          seq: 1,
          turnId,
          item: { type: "user_message", clientMessageId: messageId, text: prompt },
        },
        { seq: 2, turnId, item: { type: "assistant_message", text } },
      ] as Input["committed"]["rows"],
    },
  });
}

async function fixture(
  options: {
    scope?: "source-global" | "target-subgraph";
    content?: string;
    sourceProducer?: boolean;
    extraStep?: "no-output" | "identical-objective";
  } = {},
) {
  const directory = createTempDirSync("amble-peer-evidence-", { cleanup: "manual" });
  disposals.push(() => {
    if (
      path.dirname(path.resolve(directory)) !== path.resolve(tmpdir()) ||
      !path.basename(directory).startsWith("amble-peer-evidence-")
    )
      throw new Error("Invalid fixture directory");
    removeTempDirSync(directory);
  });
  const file = path.join(directory, "report.txt");
  writeFileSync(file, options.content ?? "Year 2025: 12\nYear 2026: 24");
  const bytes = readFileSync(file);
  const fileRevision = () => {
    const stat = statSync(file);
    return `${stat.ino}:${stat.size}:${stat.mtimeMs}`;
  };
  const revision = fileRevision();
  const target = { hostId: "target", projectId: "project", workspaceId: "workspace" };
  const source = { hostId: "source", projectId: "source-project", workspaceId: "source-workspace" };
  const producerPlacement: ManagerPlacement = {
    ...(options.sourceProducer ? source : target),
    agentId: "producer",
    parentAgentId: "native-target-manager",
  };
  const reviewerPlacement: ManagerPlacement = {
    ...target,
    agentId: "reviewer",
    parentAgentId: "native-target-manager",
  };
  const date = "2026-10-13T12:00:00.000Z";
  const sourceTask = ManagerTaskSchema.parse({
    id: "global-task",
    revision: 3,
    managerId: "source-manager",
    request: "Create annual report",
    outcome: "Annual report saved",
    state: "in_review",
    resultRevision: 1,
    createdAt: date,
    updatedAt: date,
    approved: {
      proposalRevision: 1,
      proposalDigest: "a".repeat(64),
      approvedAt: date,
      requestId: "human-approval",
    },
    proposal: {
      revision: 1,
      digest: "a".repeat(64),
      title: "Annual report",
      outcome: "Annual report saved",
      projects: [
        { ...target, name: "Target", hostName: "Computer B" },
        { ...source, name: "Source", hostName: "Computer A" },
      ],
      teamId: "team",
      teamName: "Report specialists",
      teamPurpose: "Reports",
      sources: [],
      manifestRevision: 1,
      sourceEvidence: [],
      steps: [
        {
          ...(options.sourceProducer ? source : target),
          id: "step",
          specialistId: "writer",
          title: "Write report",
          objective: "Save report",
          resource: { provider: "codex", model: "gpt-6.1-sol" },
          dependencyIds: [],
          dependencyFailure: "block",
          expectedOutputs: ["report.txt"],
          completionCriteria: ["Saved actual values"],
        },
      ],
      reviewer: {
        ...target,
        specialistId: "review-specialist",
        role: "Reviewer",
        resource: { provider: "codex", model: "gpt-6.1-sol" },
        criteria: ["Actual saved values"],
      },
      limits: { maxConcurrentWorkers: 2, runningSeconds: 300, reportedCostUsd: null },
      output: { ...target, path: "report.txt" },
    },
    deliverables: [
      {
        hostId: producerPlacement.hostId,
        projectId: producerPlacement.projectId,
        workspaceId: producerPlacement.workspaceId,
        agentId: producerPlacement.agentId,
        id: "output",
        name: "Annual report",
        mimeType: "text/plain",
        path: "report.txt",
        fileReference: "actual-output",
        revision,
        digest: sha(bytes),
        sizeBytes: bytes.length,
        availability: "available",
      },
    ],
  });
  if (options.extraStep)
    sourceTask.proposal.steps.push({
      ...structuredClone(sourceTask.proposal.steps[0]!),
      id: "step-2",
      objective:
        options.extraStep === "identical-objective" ? "Save report" : "Inspect selected evidence",
      expectedOutputs: [],
      dependencyIds: ["step"],
    });
  const sourceKeys = generateKeyPair();
  const targetKeys = generateKeyPair();
  const enrollment = ManagerPeerEnrollmentSchema.parse({
    version: 1,
    sourceHostId: "source",
    sourcePin: exportPublicKey(sourceKeys.publicKey),
    targetHostId: "target",
    targetPin: exportPublicKey(targetKeys.publicKey),
    targetProjectId: "project",
    targetWorkspaceId: "workspace",
    task: {
      id: sourceTask.id,
      managerId: sourceTask.managerId,
      request: sourceTask.request,
      outcome: sourceTask.outcome,
      proposal: sourceTask.proposal,
      approved: sourceTask.approved,
    },
  });
  const store = new ManagerPeerStore(path.join(directory, "peer.sqlite"));
  const grant = store.enroll(enrollment, {
    sourceIssuer: { principalId: "native-human-source", generation: "source-scope" },
    targetPrincipal: { principalId: "paired-target", generation: "target-scope" },
  });
  const coreTask = ManagerTaskSchema.parse({
    ...sourceTask,
    id: grant.binding.targetTaskId,
    managerId: "target-manager",
  });
  const scope = options.scope ?? "source-global";
  const task = scope === "source-global" ? sourceTask : coreTask;
  let active = true;
  const authority: ManagerPeerEvidenceAuthority = {
    assertCurrent() {
      if (!active) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    },
    async recheck() {
      this.assertCurrent();
    },
  };
  const reviewService = createManagerReviewService({
    async readDeliverable() {
      return { bytes: readFileSync(file), revision: fileRevision() };
    },
    async revalidateSources() {
      return [];
    },
    async inspectAgent() {
      return undefined;
    },
    async readReviewEvidence() {
      return undefined;
    },
    assertEvidenceCurrent() {},
    assertInspectionCurrent(_task, receipt) {
      if (
        receipt.outputs[0]?.deliverable.revision !== fileRevision() ||
        receipt.outputs[0].deliverable.digest !== sha(readFileSync(file))
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    },
  });
  disposals.push(() => {
    reviewService.close();
    store.close();
  });
  const prepared = await reviewService.prepareReview(task, "review-attempt", {
    ...authority,
    async recheck() {
      authority.assertCurrent();
    },
  });
  const verdict = JSON.stringify({
    ...prepared.request,
    verdict: "passed",
    summary: "Actual saved values reviewed",
  });
  const reviewerWitness = witness(
    reviewerPlacement,
    "review-attempt",
    prepared.objective,
    prepared.objective,
    verdict,
    "native-reviewer",
  );
  const limited = prepared.inspectionReceipt.outputs.some((output) => output.limited);
  const packet: ManagerPeerReviewPacket = ManagerPeerEvidencePacketSchema.parse({
    version: 1,
    kind: "review",
    binding: grant.binding,
    association: {
      aliasTargetTaskId: grant.binding.targetTaskId,
      coreTaskId: coreTask.id,
      coreProposalRevision: coreTask.proposal.revision,
      coreProposalDigest: coreTask.proposal.digest,
      sourceTaskId: sourceTask.id,
      sourceProposalRevision: sourceTask.proposal.revision,
      sourceProposalDigest: sourceTask.proposal.digest,
      sourceEnvelopeDigest: grant.binding.envelopeDigest,
      associationRevision: 1,
      operationReservationId: "actual-operation",
    },
    coreTask,
    producerPlacements: [producerPlacement],
    producerWitnesses: [
      witness(
        producerPlacement,
        "producer-step",
        "Save report",
        "Save report",
        "Saved report.txt",
        "native-producer",
      ),
    ],
    inspection: prepared.inspectionReceipt,
    reviewScope: scope,
    reviewedTask: task,
    reviewerPlacement,
    reviewerWitness,
    committedPrompt: prepared.objective,
    review: {
      attemptId: "review-attempt",
      resultRevision: task.resultRevision,
      status: "passed",
      reviewer: reviewerPlacement,
      turnId: reviewerWitness.turnId,
      itemId: reviewerWitness.assistant.itemId,
      evidenceDigest: sha("native-qualified-review"),
      outputDigests: [sha(bytes)],
      completedAt: reviewerWitness.completedAt,
      summary: limited
        ? "Actual saved values reviewed Review covers bounded stored content; omitted content remains unverified."
        : "Actual saved values reviewed",
    },
  });
  if (options.extraStep) {
    packet.producerPlacements.push(structuredClone(producerPlacement));
    packet.producerWitnesses.push(
      witness(
        producerPlacement,
        "producer-step-2",
        sourceTask.proposal.steps[1]!.objective,
        sourceTask.proposal.steps[1]!.objective,
        "Selected evidence inspected",
        "native-producer",
      ),
    );
  }
  let actual: ManagerPeerEvidencePacket = structuredClone(packet);
  let readHook: (() => void | Promise<void>) | undefined;
  const reader = vi.fn(async () => {
    await readHook?.();
    return structuredClone(actual);
  });
  const finalFence = vi.fn(() => {
    authority.assertCurrent();
    if (fileRevision() !== revision || sha(readFileSync(file)) !== sha(bytes))
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  });
  const verifier = createManagerPeerEvidenceVerifier({
    readCurrent: reader,
    assertEvidenceCurrent: finalFence,
  });
  return {
    packet,
    sourceTask,
    coreTask,
    authority,
    verifier,
    grant,
    store,
    sourceKeys,
    targetKeys,
    reader,
    finalFence,
    file,
    prepared,
    actual: (value: ManagerPeerEvidencePacket) => {
      actual = value;
    },
    hook: (value: () => void | Promise<void>) => {
      readHook = value;
    },
    revoke: () => {
      active = false;
    },
  };
}

describe("Private peer packet qualification with actual owner schemas/decoder and synthetic native records", () => {
  it.each(["acceptReview", "resumeReview"] as const)(
    "passes %s actual prepared inspection through the discriminated port once using real peer crypto",
    async (operation) => {
      const f = await fixture();
      const dispatch = sealManagerPeerReviewDispatch({
        version: 1,
        kind: "review-dispatch",
        binding: f.grant.binding,
        association: f.packet.association,
        sourceTask: f.sourceTask,
        producerStepIds: f.sourceTask.proposal.steps.map((step) => step.id),
        producerPlacements: f.packet.producerPlacements,
        producerWitnesses: f.packet.producerWitnesses,
        attemptId: "review-attempt",
        inspection: f.prepared.inspectionReceipt,
        objective: f.prepared.objective,
      });
      const payload = {
        operation,
        attemptId: dispatch.attemptId,
        resultRevision: 1,
        packetDigest: dispatch.packetDigest,
      };
      const executeReview = vi.fn(async (_grant, packet, authority, control) => {
        authority.assertCurrent();
        expect(packet).toEqual(dispatch);
        expect(control).toEqual(payload);
        return { kind: "accepted" as const, taskId: f.grant.binding.targetTaskId };
      });
      const ports: ManagerPeerPorts = {
        async verifyEnrollment() {
          throw new Error("Enrollment is not used in this fixture");
        },
        async currentTarget() {
          return f.authority;
        },
        async currentSource(_grant, _socket, observation) {
          observation.assertCurrent();
          return f.authority;
        },
        async currentExecution(grant) {
          return service.getCurrentExecutionObservation(grant.binding.grantId);
        },
        executeReview,
        assertReviewCurrent() {
          f.finalFence();
        },
      };
      const targetProof = createManagerPeerProofPort({
        hostId: "target",
        publicPin: f.grant.binding.targetPin,
        derivePeerSharedKey: (pin) => deriveSharedKey(f.targetKeys.secretKey, importPublicKey(pin)),
      });
      const sourceProof = createManagerPeerProofPort({
        hostId: "source",
        publicPin: f.grant.binding.sourcePin,
        derivePeerSharedKey: (pin) => deriveSharedKey(f.sourceKeys.secretKey, importPublicKey(pin)),
        assertSourceTaskCurrent: () => f.authority,
        assertSourceOperationCurrent(challenge) {
          if (challenge.payloadDigest !== managerPeerPayloadDigest(payload))
            throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
          f.finalFence();
          return { assertCurrent: () => f.finalFence() };
        },
      });
      const service = createManagerPeerService({
        store: f.store,
        proof: targetProof,
        ports,
        hostId: "target",
        publicPin: f.grant.binding.targetPin,
      });
      disposals.push(() => service.close());
      async function admit(requestId = "review-request") {
        const socket = {};
        const challenge = service.issueChallenge(
          socket,
          managerPeerChallengeRequest(
            f.grant.binding,
            requestId,
            payload,
            managerPeerExecutionRef({ proposal: f.grant.enrollment.task.proposal, generation: 0 }),
          ),
        );
        return service.admit(socket, await sourceProof.prove(challenge));
      }
      const first = await service.execute(await admit(), payload, dispatch);
      expect(first.state).toBe("completed");
      const replay = await service.execute(await admit(), payload, dispatch);
      expect(replay).toEqual(first);
      expect(executeReview).toHaveBeenCalledTimes(1);
      await expect(service.execute(await admit("missing-packet"), payload)).rejects.toMatchObject({
        code: "MANAGER_PEER_SCOPE_INVALID",
      });
      delete ports.assertReviewCurrent;
      await expect(
        service.execute(await admit("missing-port"), payload, dispatch),
      ).rejects.toMatchObject({ code: "MANAGER_PEER_UNAVAILABLE" });
    },
  );
  it("reuses actual saved-byte inspection and committed native witness owners for global review", async () => {
    const f = await fixture();
    const result = await f.verifier.verifySourceReview(f.packet, f.sourceTask, f.authority);
    expect(result.packet.kind).toBe("review");
    expect(result.producerNativeKeys).toEqual(['["codex","native-producer"]']);
    expect(f.reader).toHaveBeenCalledTimes(1);
    expect(f.finalFence).toHaveBeenCalledTimes(2);
    expect(f.prepared.inspectionReceipt.outputs[0]?.passages[0]?.text).toContain("Year 2025: 12");
  });
  it("never promotes an actual target-subgraph verdict to source-global completion", async () => {
    const f = await fixture({ scope: "target-subgraph" });
    expect((await f.verifier.verify(f.packet, f.authority)).packet.kind).toBe("review");
    await expect(
      f.verifier.verifySourceReview(f.packet, f.sourceTask, f.authority),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    const rewritten = structuredClone(f.packet);
    rewritten.reviewScope = "source-global";
    await expect(
      f.verifier.verifySourceReview(rewritten, f.sourceTask, f.authority),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
  });
  it("denies clone-session reviewer identity across hosts, and accepts independent actual placements", async () => {
    const f = await fixture({ sourceProducer: true });
    expect(
      (await f.verifier.verifySourceReview(f.packet, f.sourceTask, f.authority)).packet.kind,
    ).toBe("review");
    const cloned = structuredClone(f.packet);
    cloned.producerWitnesses[0]!.conversation.nativeId =
      cloned.reviewerWitness.conversation.nativeId;
    await expect(f.verifier.verify(cloned, f.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
  });
  it("refuses metadata-only committed prompts even when the queue objective echoes the helper", async () => {
    const f = await fixture();
    const altered = structuredClone(f.packet);
    altered.committedPrompt = "Only a filename and SHA, no actual content";
    altered.reviewerWitness = witness(
      altered.reviewerPlacement,
      "review-attempt",
      f.prepared.objective,
      altered.committedPrompt,
      f.packet.reviewerWitness.assistant.text,
      "native-reviewer",
    );
    await expect(f.verifier.verify(altered, f.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
  });
  it("denies wrong native turn/terminal/order/text/request/result/output/source identities", async () => {
    const f = await fixture();
    const variants: Array<(packet: ManagerPeerReviewPacket) => void> = [
      (packet) => {
        packet.reviewerWitness.terminal.turnId = "unrelated";
      },
      (packet) => {
        packet.reviewerWitness.user.sequence = packet.reviewerWitness.assistant.sequence;
      },
      (packet) => {
        packet.reviewerWitness.assistant.textDigest = "f".repeat(64);
      },
      (packet) => {
        packet.reviewerWitness.objectiveDigest = "f".repeat(64);
      },
      (packet) => {
        packet.review.resultRevision += 1;
      },
      (packet) => {
        packet.review.outputDigests = ["f".repeat(64)];
      },
      (packet) => {
        packet.association.coreTaskId = "phantom-native-task";
      },
      (packet) => {
        packet.association.sourceTaskId = "other-source-task";
      },
      (packet) => {
        packet.coreTask.deliverables[0]!.revision = "changed-output";
      },
      (packet) => {
        packet.reviewedTask.proposal.outcome = "Changed global outcome";
      },
    ];
    for (const change of variants) {
      const packet = structuredClone(f.packet);
      change(packet);
      await expect(f.verifier.verify(packet, f.authority)).rejects.toMatchObject({
        code: "MANAGER_PEER_SCOPE_INVALID",
      });
    }
  });
  it("actual current native placement/witness drift invalidates otherwise unchanged wire evidence", async () => {
    const f = await fixture();
    const changed = structuredClone(f.packet);
    changed.producerWitnesses[0]!.conversation.nativeId = "replaced-native-session";
    f.actual(changed);
    await expect(f.verifier.verify(f.packet, f.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
  });
  it("actual output removal/change and grant revocation during final awaits prevent delivery", async () => {
    const f = await fixture();
    f.hook(() => writeFileSync(f.file, "changed output"));
    await expect(f.verifier.verify(f.packet, f.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
    const revoked = await fixture();
    revoked.hook(() => revoked.revoke());
    await expect(revoked.verifier.verify(revoked.packet, revoked.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_REVOKED",
    });
  });
  it("requires real current adapters/final snapshot fences and rejects carrier-only/oversized packets", async () => {
    const f = await fixture();
    const missing = createManagerPeerEvidenceVerifier({});
    await expect(missing.verify(f.packet, f.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    await expect(
      f.verifier.verify(
        { ...f.packet, inspection: { inspectionDigest: "a".repeat(64) } },
        f.authority,
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_INVALID_REQUEST" });
    await expect(
      f.verifier.verify({ ...f.packet, padding: "x".repeat(1048576) }, f.authority),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_INVALID_REQUEST" });
  });
  it("retains actual bounded-context disclosure and denies a passed verdict with no extractable content", async () => {
    const f = await fixture({
      content: Array.from(
        { length: 40 },
        (_, index) => `${index}:${"saved text ".repeat(120)}`,
      ).join("\n"),
    });
    expect(f.prepared.inspectionReceipt.outputs[0]?.limited).toBe(true);
    expect((await f.verifier.verify(f.packet, f.authority)).packet.kind).toBe("review");
    const falseClaim = structuredClone(f.packet);
    falseClaim.review.summary = "Entire file verified";
    await expect(f.verifier.verify(falseClaim, f.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
    const empty = await fixture({ content: "" });
    await expect(empty.verifier.verify(empty.packet, empty.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
  });
  it("source-global task/result/context changes cannot reuse a valid native packet", async () => {
    const f = await fixture();
    const changed = structuredClone(f.sourceTask);
    changed.resultRevision += 1;
    await expect(
      f.verifier.verifySourceReview(f.packet, changed, f.authority),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    const cancelled = structuredClone(f.sourceTask);
    cancelled.state = "cancelled";
    await expect(
      f.verifier.verifySourceReview(f.packet, cancelled, f.authority),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    const actualCancelled = structuredClone(f.packet);
    actualCancelled.coreTask.state = "cancelled";
    f.actual(actualCancelled);
    await expect(f.verifier.verify(f.packet, f.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
  });
  it("dispatch binds the unchanged global identity, actual content receipt, attempt/result and exact helper", async () => {
    const f = await fixture();
    const dispatch = sealManagerPeerReviewDispatch({
      version: 1,
      kind: "review-dispatch",
      binding: f.grant.binding,
      association: f.packet.association,
      sourceTask: f.sourceTask,
      producerStepIds: f.sourceTask.proposal.steps.map((step) => step.id),
      producerPlacements: f.packet.producerPlacements,
      producerWitnesses: f.packet.producerWitnesses,
      attemptId: "review-attempt",
      inspection: f.prepared.inspectionReceipt,
      objective: f.prepared.objective,
    });
    const payload = {
      operation: "acceptReview" as const,
      attemptId: dispatch.attemptId,
      resultRevision: f.sourceTask.resultRevision,
      packetDigest: dispatch.packetDigest,
    };
    expect(validateManagerPeerReviewDispatch(dispatch, f.grant, payload)).toEqual(dispatch);
    expect(managerPeerReviewDispatchDigest(dispatch)).toBe(dispatch.packetDigest);
    const altered = structuredClone(dispatch);
    altered.sourceTask.id = f.coreTask.id;
    await expect(async () =>
      validateManagerPeerReviewDispatch(altered, f.grant, payload),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    const metadata = sealManagerPeerReviewDispatch({
      ...dispatch,
      objective: "Filename-only review",
    });
    expect(() =>
      validateManagerPeerReviewDispatch(metadata, f.grant, {
        ...payload,
        packetDigest: metadata.packetDigest,
      }),
    ).toThrowError(expect.objectContaining({ code: "MANAGER_PEER_SCOPE_INVALID" }));
  });
  it.each(["no-output", "identical-objective"] as const)(
    "requires exact aligned full producer coverage for %s steps while permitting repeated specialist turns",
    async (extraStep) => {
      const f = await fixture({ extraStep });
      const dispatch = sealManagerPeerReviewDispatch({
        version: 1,
        kind: "review-dispatch",
        binding: f.grant.binding,
        association: f.packet.association,
        sourceTask: f.sourceTask,
        producerStepIds: f.sourceTask.proposal.steps.map((step) => step.id),
        producerPlacements: f.packet.producerPlacements,
        producerWitnesses: f.packet.producerWitnesses,
        attemptId: "review-attempt",
        inspection: f.prepared.inspectionReceipt,
        objective: f.prepared.objective,
      });
      const payload = {
        operation: "acceptReview" as const,
        attemptId: dispatch.attemptId,
        resultRevision: f.sourceTask.resultRevision,
        packetDigest: dispatch.packetDigest,
      };
      expect(validateManagerPeerReviewDispatch(dispatch, f.grant, payload)).toEqual(dispatch);
      expect(dispatch.producerPlacements[0]!.agentId).toBe(dispatch.producerPlacements[1]!.agentId);
      expect(dispatch.producerWitnesses[0]!.queueTaskId).not.toBe(
        dispatch.producerWitnesses[1]!.queueTaskId,
      );
      const partial = sealManagerPeerReviewDispatch({
        ...dispatch,
        producerStepIds: ["step"],
        producerPlacements: dispatch.producerPlacements.slice(0, 1),
        producerWitnesses: dispatch.producerWitnesses.slice(0, 1),
      });
      expect(() =>
        validateManagerPeerReviewDispatch(partial, f.grant, {
          ...payload,
          packetDigest: partial.packetDigest,
        }),
      ).toThrow("MANAGER_PEER_SCOPE_INVALID");
      const foreign = sealManagerPeerReviewDispatch({
        ...dispatch,
        producerStepIds: ["step", "foreign"],
      });
      expect(() =>
        validateManagerPeerReviewDispatch(foreign, f.grant, {
          ...payload,
          packetDigest: foreign.packetDigest,
        }),
      ).toThrow("MANAGER_PEER_SCOPE_INVALID");
      const repeated = sealManagerPeerReviewDispatch({
        ...dispatch,
        producerWitnesses: [dispatch.producerWitnesses[0]!, dispatch.producerWitnesses[0]!],
      });
      expect(() =>
        validateManagerPeerReviewDispatch(repeated, f.grant, {
          ...payload,
          packetDigest: repeated.packetDigest,
        }),
      ).toThrow("MANAGER_PEER_SCOPE_INVALID");
    },
  );
  it.each(["provider", "placement", "objective", "text", "missing-step-id"])(
    "refuses private producer %s drift even with a newly sealed digest",
    async (change) => {
      const f = await fixture({ sourceProducer: true });
      const original = sealManagerPeerReviewDispatch({
        version: 1,
        kind: "review-dispatch",
        binding: f.grant.binding,
        association: f.packet.association,
        sourceTask: f.sourceTask,
        producerStepIds: ["step"],
        producerPlacements: f.packet.producerPlacements,
        producerWitnesses: f.packet.producerWitnesses,
        attemptId: "review-attempt",
        inspection: f.prepared.inspectionReceipt,
        objective: f.prepared.objective,
      });
      const packet = structuredClone(original);
      if (change === "provider") packet.producerWitnesses[0]!.conversation.provider = "claude";
      if (change === "placement") packet.producerPlacements[0]!.projectId = "foreign-project";
      if (change === "objective") packet.producerWitnesses[0]!.objectiveDigest = "f".repeat(64);
      if (change === "text")
        packet.producerWitnesses[0]!.assistant.text = "Uncommitted producer claim";
      if (change === "missing-step-id") {
        delete (packet as Partial<typeof packet>).producerStepIds;
        expect(() => sealManagerPeerReviewDispatch(packet)).toThrow();
        return;
      }
      const sealed = sealManagerPeerReviewDispatch(packet);
      expect(sealed.packetDigest).not.toBe(original.packetDigest);
      expect(() =>
        validateManagerPeerReviewDispatch(sealed, f.grant, {
          operation: "acceptReview",
          attemptId: sealed.attemptId,
          resultRevision: 1,
          packetDigest: sealed.packetDigest,
        }),
      ).toThrow("MANAGER_PEER_SCOPE_INVALID");
    },
  );
  it("acceptReview proof requires the actual native operation reservation and repeats it after key derivation", async () => {
    const f = await fixture();
    const payload = {
      operation: "acceptReview" as const,
      attemptId: "review-attempt",
      resultRevision: 1,
      packetDigest: "a".repeat(64),
    };
    const challenge = {
      version: 1 as const,
      binding: f.grant.binding,
      operation: payload.operation,
      requestId: "review-request",
      payloadDigest: managerPeerPayloadDigest(payload),
      challengeId: "challenge",
      nonce: Buffer.alloc(32, 3).toString("base64"),
      issuedAt: 100,
      expiresAt: 5100,
    };
    let prepared = true;
    const input = {
      hostId: f.grant.binding.sourceHostId,
      publicPin: f.grant.binding.sourcePin,
      assertSourceTaskCurrent: () => ({ assertCurrent() {} }),
      derivePeerSharedKey: () => {
        prepared = false;
        return new Uint8Array(32).fill(1);
      },
    };
    await expect(createManagerPeerProofPort(input).prove(challenge)).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    const proof = createManagerPeerProofPort({
      ...input,
      assertSourceOperationCurrent: () => ({
        assertCurrent() {
          if (!prepared) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        },
      }),
    });
    await expect(proof.prove(challenge)).rejects.toMatchObject({ code: "MANAGER_PEER_REVOKED" });
  });
});
