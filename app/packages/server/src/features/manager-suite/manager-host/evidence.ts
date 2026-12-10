import { createHash } from "node:crypto";
import type {
  ManagerDeliverable,
  ManagerIdentity,
  ManagerSelectedSource,
  ManagerTask,
} from "@getpaseo/protocol/manager";
import {
  ManagerError,
  managerDigest,
  type ManagerAuthority,
  type ManagerExecutionPorts,
} from "../manager/index.js";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";
import {
  createManagerReviewService,
  createManagerReviewRequest,
  createManagerExecutionReviewRequest,
  ManagerReviewExecutionContextSchema,
  type ManagerCanonicalReviewEvidence,
  type ManagerReviewInput,
  type ManagerReviewInspectionReceipt,
} from "../manager-review/index.js";
import type { AgentTimelineRow } from "../../../server/agent/agent-timeline-store-types.js";
import type { createManagerHostRuntime } from "./runtime.js";
import type { ManagerExecutionWitness } from "../manager/index.js";
import { resolveManagerOutputProducer, completedManagerOutputPaths } from "./output-producers.js";
import { createManagerExecutionContext } from "./execution-context.js";

export interface ManagerFileReference {
  hostId: string;
  projectId: string;
  workspaceId: string;
  path: string;
}
export interface ManagerEvidencePorts {
  runtime(): ReturnType<typeof createManagerHostRuntime>;
  readFile(
    ref: ManagerFileReference,
    authority: ManagerAuthority,
    maxBytes: number,
  ): Promise<{ bytes: Uint8Array; revision: string }>;
  snapshotFile(
    ref: ManagerFileReference,
    authority: ManagerAuthority,
    maxBytes: number,
  ): { bytes: Uint8Array; revision: string };
  readSources(
    manager: ManagerIdentity,
    sourceIds: string[],
    authority: ManagerAuthority,
    proposal: ManagerTask["proposal"],
  ): Promise<ManagerTask["proposal"]["sourceEvidence"]>;
  assertSourceCurrent(
    source: ManagerSelectedSource,
    evidence: ManagerTask["proposal"]["sourceEvidence"][number],
    authority: ManagerAuthority,
    task: ManagerTask,
  ): void;
  canonical(
    agentId: string,
  ): Promise<{ epoch: string; sequence: number; rows: AgentTimelineRow[] }>;
  assertCanonicalCurrent(
    agentId: string,
    epoch: string,
    sequence: number,
    nativeId: string,
  ): Promise<void>;
  checkOutcome(
    task: ManagerTask,
    review: NonNullable<ManagerTask["review"]>,
    receipt: ManagerReviewInspectionReceipt,
    authority: ManagerAuthority,
  ): Promise<void>;
  /** Reads the committed outcome turn, so callers must await it. */
  assertOutcome(
    task: ManagerTask,
    review: NonNullable<ManagerTask["review"]>,
    receipt: ManagerReviewInspectionReceipt,
    authority: ManagerAuthority,
  ): Promise<void>;
  assertRemoteReviewCurrent?(
    task: ManagerTask,
    review: NonNullable<ManagerTask["review"]>,
    authority: ManagerAuthority,
  ): void;
  delegated?: import("../manager/index.js").ManagerDelegatedPorts;
}

const byteDigest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const textDigest = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
function matchesCommittedWitness(
  canonical: { epoch: string; rows: AgentTimelineRow[] },
  witness: ManagerExecutionWitness,
  objective: string,
): boolean {
  const user = canonical.rows.find((row) => row.seq === witness.user.sequence);
  const assistant = canonical.rows.find((row) => row.seq === witness.assistant.sequence);
  return (
    canonical.epoch === witness.user.epoch &&
    witness.assistant.epoch === canonical.epoch &&
    user?.item.type === "user_message" &&
    user.item.clientMessageId === witness.messageId &&
    user.turnId === witness.turnId &&
    textDigest(user.item.text) === witness.user.textDigest &&
    textDigest(user.item.text) === witness.promptDigest &&
    assistant?.item.type === "assistant_message" &&
    assistant.turnId === witness.turnId &&
    textDigest(assistant.item.text) === witness.assistant.textDigest &&
    assistant.item.text === witness.assistant.text &&
    witness.objectiveDigest === textDigest(objective)
  );
}
function mimeType(path: string) {
  const extension = path.split(".").at(-1)?.toLowerCase();
  const types: Record<string, string> = {
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv",
    tsv: "text/tab-separated-values",
    pdf: "application/pdf",
    json: "application/json",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    md: "text/markdown",
    txt: "text/plain",
  };
  return types[extension ?? ""] ?? "application/octet-stream";
}

export function managerDeliverableId(
  taskId: string,
  output: Pick<ManagerFileReference, "hostId" | "workspaceId" | "path">,
): string {
  return managerDigest([taskId, output.hostId, output.workspaceId, output.path]);
}

/**
 * Runs the synchronous fences, then the awaited canonical reads, then the fences again: an output,
 * source or approval can change while a read is outstanding.
 */
export async function assertAcrossCanonicalRead(
  assertFences: () => void,
  read: () => Promise<void>,
): Promise<void> {
  assertFences();
  await read();
  assertFences();
}

/** Actual bytes and committed native turns qualify review. No model-authored receipt is admitted. */
export function createManagerEvidence(ports: ManagerEvidencePorts) {
  const executionContext = createManagerExecutionContext(ports);
  const canonicalReads = new Map<string, { epoch: string; sequence: number; nativeId: string }>();
  const currentSources = async (task: ManagerTask, authority: ManagerAuthority) => {
    const { identity } = ports
      .runtime()
      .store.requireManager(task.managerId, authority.principalKey);
    const actual = await ports.readSources(
      identity,
      task.proposal.sources.map((source) => source.id),
      authority,
      task.proposal,
    );
    authority.assertCurrent();
    if (
      actual.length !== task.proposal.sourceEvidence.length ||
      task.proposal.sourceEvidence.some(
        (previous) =>
          !actual.some(
            (fresh) => managerSourceEvidenceDigest(fresh) === managerSourceEvidenceDigest(previous),
          ),
      )
    )
      throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
    return actual;
  };
  const assertInspection = (
    task: ManagerTask,
    receipt: ManagerReviewInspectionReceipt,
    authority: ManagerAuthority,
  ) => {
    authority.assertCurrent();
    if (
      receipt.taskId !== task.id ||
      receipt.resultRevision !== task.resultRevision ||
      receipt.proposalDigest !== task.proposal.digest
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    for (const output of task.deliverables) {
      authority.assertScope({
        kind: "project",
        projectId: output.projectId,
        workspaceId: output.workspaceId,
        agentId: output.agentId,
      });
      const file = ports.snapshotFile(output, authority, Math.max(output.sizeBytes, 1));
      if (file.revision !== output.revision || byteDigest(file.bytes) !== output.digest)
        throw new ManagerError("MANAGER_RESULT_STALE");
    }
    for (const source of task.proposal.sources) {
      const evidence = task.proposal.sourceEvidence.find((item) => item.sourceId === source.id);
      if (!evidence) throw new ManagerError("MANAGER_SOURCE_UNAVAILABLE");
      ports.assertSourceCurrent(source, evidence, authority, task);
    }
  };
  const refreshInspection = async (task: ManagerTask, authority: ManagerAuthority) => {
    await currentSources(task, authority);
    for (const output of task.deliverables) {
      authority.assertScope({
        kind: "project",
        projectId: output.projectId,
        workspaceId: output.workspaceId,
        agentId: output.agentId,
      });
      const file = await ports.readFile(output, authority, Math.max(output.sizeBytes, 1));
      authority.assertCurrent();
      if (file.revision !== output.revision || byteDigest(file.bytes) !== output.digest)
        throw new ManagerError("MANAGER_RESULT_STALE");
    }
  };
  const readReviewEvidence = async (
    input: ManagerReviewInput,
  ): Promise<ManagerCanonicalReviewEvidence | undefined> => {
    const authority = input.authority as ManagerAuthority;
    const witness =
      input.queueTask.messageId &&
      ports
        .runtime()
        .store.execution.getExecutionWitness(
          input.queueTask.id,
          input.queueTask.messageId,
          authority.principalKey,
        );
    if (!witness || !input.inspectionReceipt) return undefined;
    const canonical = await ports.canonical(witness.agentId);
    authority.assertCurrent();
    if (!matchesCommittedWitness(canonical, witness, input.queueTask.objective)) return undefined;
    const reviewer = await ports.runtime().inspect(input.reviewer.placement, authority);
    if (
      reviewer.conversation?.nativeId !== witness.conversation.nativeId ||
      reviewer.conversation.provider !== witness.conversation.provider
    )
      return undefined;
    canonicalReads.set(witness.agentId, {
      epoch: canonical.epoch,
      sequence: canonical.sequence,
      nativeId: witness.conversation.nativeId,
    });
    const context =
      "executionContext" in input && input.executionContext !== undefined
        ? ManagerReviewExecutionContextSchema.parse(input.executionContext)
        : undefined;
    const request = context
      ? createManagerExecutionReviewRequest(
          input.task,
          input.queueTask.id,
          input.inspectionReceipt,
          context,
        )
      : createManagerReviewRequest(input.task, input.queueTask.id, input.inspectionReceipt);
    return {
      request,
      messageId: witness.messageId,
      reviewer,
      dispatch: {
        messageId: witness.messageId,
        turnId: witness.turnId,
        agentId: witness.agentId,
        hostId: witness.hostId,
        itemId: witness.user.itemId,
        epoch: witness.user.epoch,
        sequence: witness.user.sequence,
        requestDigest: request.requestDigest,
        textDigest: witness.user.textDigest,
        objectiveDigest: witness.objectiveDigest,
      },
      turnId: witness.turnId,
      itemId: witness.assistant.itemId,
      epoch: witness.assistant.epoch,
      sequence: witness.assistant.sequence,
      terminal: witness.terminal,
      text: witness.assistant.text,
      completedAt: witness.completedAt,
    };
  };
  const review = createManagerReviewService({
    readExecutionContext: (task, authority) =>
      executionContext.read(task, authority as ManagerAuthority),
    assertExecutionContextCurrent: (task, context, authority) =>
      executionContext.assertCurrent(task, context, authority as ManagerAuthority),
    inspectAgent: (placement, authority) =>
      ports.runtime().inspect(placement, authority as ManagerAuthority),
    readDeliverable: (output, options) =>
      ports.readFile(output, options.authority as ManagerAuthority, options.maxBytes),
    revalidateSources: (task, authority) => currentSources(task, authority as ManagerAuthority),
    readReviewEvidence,
    assertInspectionCurrent: (task, receipt, authority) =>
      assertInspection(task, receipt, authority as ManagerAuthority),
    assertEvidenceCurrent: async (input, evidence) => {
      const authority = input.authority as ManagerAuthority;
      const cursor = canonicalReads.get(evidence.reviewer.placement.agentId);
      if (!cursor) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      await assertAcrossCanonicalRead(
        () => assertInspection(input.task, input.inspectionReceipt!, authority),
        () =>
          ports.assertCanonicalCurrent(
            evidence.reviewer.placement.agentId,
            cursor.epoch,
            cursor.sequence,
            cursor.nativeId,
          ),
      );
    },
  });
  const outputSteps = (task: ManagerTask, authority: ManagerAuthority) => {
    authority.assertCurrent();
    const stored = ports.runtime().store.getTask(task.id, authority.principalKey);
    if (
      !stored ||
      stored.task.proposal.digest !== task.proposal.digest ||
      (stored.task.executionGeneration ?? 0) !== (task.executionGeneration ?? 0)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    return (
      stored.delegation?.effective?.projection.steps ??
      stored.executionPlan?.steps ??
      stored.delegation?.projection.steps ??
      task.proposal.steps
    );
  };
  const producerReceipt = (task: ManagerTask, authority: ManagerAuthority, stepId: string) =>
    ports.runtime().service.getCompletedProducerReceipt(task.id, stepId, authority);
  const completedOutputPaths = (
    task: ManagerTask,
    producers: Parameters<ManagerExecutionPorts["inspectResult"]>[1],
    authority: ManagerAuthority,
  ) =>
    completedManagerOutputPaths(outputSteps(task, authority), producers, (stepId) =>
      producerReceipt(task, authority, stepId),
    );
  const inspectOutputs = async (
    task: ManagerTask,
    producers: Parameters<ManagerExecutionPorts["inspectResult"]>[1],
    authority: ManagerAuthority,
    paths: ManagerFileReference[],
  ) => {
    const outputs: ManagerDeliverable[] = [];
    for (const target of paths) {
      if (
        outputs.some(
          (output) =>
            output.hostId === target.hostId &&
            output.workspaceId === target.workspaceId &&
            output.path === target.path,
        )
      )
        continue;
      const producer = resolveManagerOutputProducer(
        outputSteps(task, authority),
        target,
        producers,
        (stepId) => producerReceipt(task, authority, stepId),
      );
      const file = await ports.readFile(target, authority, 16 * 1024 * 1024);
      authority.assertCurrent();
      const actual = resolveManagerOutputProducer(
        outputSteps(task, authority),
        target,
        producers,
        (stepId) => producerReceipt(task, authority, stepId),
      );
      if (managerDigest(actual) !== managerDigest(producer))
        throw new ManagerError("MANAGER_RESULT_STALE");
      outputs.push({
        id: managerDeliverableId(task.id, target),
        name: target.path.replace(/\\/g, "/").split("/").at(-1)!,
        mimeType: mimeType(target.path),
        hostId: target.hostId,
        projectId: target.projectId,
        workspaceId: target.workspaceId,
        agentId: producer.inspection.placement.agentId,
        path: target.path,
        fileReference: managerDigest([target.hostId, target.workspaceId, target.path]),
        revision: file.revision,
        digest: byteDigest(file.bytes),
        sizeBytes: file.bytes.length,
        availability: "available",
      });
    }
    return outputs;
  };
  return {
    assertInspectionCurrent: assertInspection,
    inspectOutputs,
    completedOutputPaths,
    inspectResult: ((task, producers, authority) => {
      const paths = completedOutputPaths(task, producers, authority);
      if (
        !paths.some(
          (path) =>
            path.hostId === task.proposal.output.hostId &&
            path.projectId === task.proposal.output.projectId &&
            path.workspaceId === task.proposal.output.workspaceId &&
            path.path === task.proposal.output.path,
        )
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      return inspectOutputs(task, producers, authority, paths);
    }) satisfies ManagerExecutionPorts["inspectResult"],
    prepareExecutionReviewObjective: (async (task, attemptId, authority, context) => {
      const packet = await review.prepareExecutionReview(task, attemptId, authority, context);
      return { objective: packet.objective, inspectionReceipt: packet.inspectionReceipt };
    }) satisfies NonNullable<ManagerExecutionPorts["prepareExecutionReviewObjective"]>,
    qualifyExecutionReview: (async (input) => {
      const receipt = ports
        .runtime()
        .store.execution.getReviewInspectionReceipt(
          input.queueTask.id,
          input.authority.principalKey,
        );
      return review.qualifyExecutionReview({ ...input, inspectionReceipt: receipt ?? undefined });
    }) satisfies NonNullable<ManagerExecutionPorts["qualifyExecutionReview"]>,
    prepareReviewObjective: (async (task, attemptId, authority) => {
      const packet = await review.prepareReview(task, attemptId, authority);
      return { objective: packet.objective, inspectionReceipt: packet.inspectionReceipt };
    }) satisfies NonNullable<ManagerExecutionPorts["prepareReviewObjective"]>,
    qualifyReview: (async (input) => {
      const inspectionReceipt = ports
        .runtime()
        .store.execution.getReviewInspectionReceipt(
          input.queueTask.id,
          input.authority.principalKey,
        );
      return review.qualifyReview({ ...input, inspectionReceipt: inspectionReceipt ?? undefined });
    }) satisfies ManagerExecutionPorts["qualifyReview"],
    verifyOutcome: (async (task, _deliverables, verdict, authority) => {
      const receipt = ports
        .runtime()
        .store.execution.getReviewInspectionReceipt(verdict.attemptId, authority.principalKey);
      if (!receipt || verdict.status !== "passed")
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      assertInspection(task, receipt, authority);
      await ports.checkOutcome(task, verdict, receipt, authority);
      await refreshInspection(task, authority);
      assertInspection(task, receipt, authority);
    }) satisfies ManagerExecutionPorts["verifyOutcome"],
    assertOutcomeCurrent: (async (task, _deliverables, verdict, authority) => {
      const remote = !!verdict.reviewer && verdict.reviewer.hostId !== ports.runtime().store.hostId;
      const cursor = verdict.reviewer && canonicalReads.get(verdict.reviewer.agentId);
      const inspectionReceipt = () => {
        const receipt = ports
          .runtime()
          .store.execution.getReviewInspectionReceipt(verdict.attemptId, authority.principalKey);
        if (!receipt) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
        return receipt;
      };
      const assertFences = () => {
        assertInspection(task, inspectionReceipt(), authority);
        if (remote) {
          if (!ports.assertRemoteReviewCurrent) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
          ports.assertRemoteReviewCurrent(task, verdict, authority);
        } else if (!cursor) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      };
      const assertReviewerHead = async () => {
        if (remote) return;
        await ports.assertCanonicalCurrent(
          verdict.reviewer!.agentId,
          cursor!.epoch,
          cursor!.sequence,
          cursor!.nativeId,
        );
      };
      await assertAcrossCanonicalRead(assertFences, async () => {
        // Neither read can be fenced synchronously, so each covers the other: the outcome turn is
        // checked after the reviewer head, then the head again. The head comparison goes last
        // because it is the shortest window.
        await assertReviewerHead();
        await ports.assertOutcome(task, verdict, inspectionReceipt(), authority);
        await assertReviewerHead();
      });
    }) satisfies ManagerExecutionPorts["assertOutcomeCurrent"],
    async dispose() {
      review.close();
      await review.settled();
      canonicalReads.clear();
    },
  };
}
