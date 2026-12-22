import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  generateKeyPair,
  exportPublicKey,
  deriveSharedKey,
  importPublicKey,
} from "@getpaseo/relay/e2ee";
import { ManagerTaskSchema, type ManagerPlacement } from "@getpaseo/protocol/manager";
import {
  ManagerPeerEnrollmentSchema,
  type ManagerPeerPayload,
} from "@getpaseo/protocol/manager-peer";
import {
  createManagerTurnWitness,
  createManagerFailedTurnReceipt,
  managerProducerQueueTaskId,
} from "../manager/native-evidence/index.js";
import { ManagerExecutionPlanSchema } from "../manager/execution-plan/index.js";
import { assertManagerAdaptation } from "../manager/index.js";
import { captureManagerAuthority } from "../manager-host/index.js";
import {
  createManagerReviewService,
  createManagerReviewRequest,
  createManagerReviewPrompt,
  type ManagerReviewPorts,
  type ManagerReviewExecutionContext,
  type ManagerReviewAuthority,
} from "../manager-review/index.js";
import {
  ManagerPeerStore,
  ManagerPeerError,
  managerPeerDigest,
  createManagerPeerService,
  createManagerPeerProofPort,
  managerPeerChallengeRequest,
  type ManagerPeerPorts,
} from "../manager-peer/index.js";
import {
  managerPeerExecutionRef,
  managerPeerExecutionDigest,
  assertManagerPeerTerminal,
  sealManagerPeerExecutionPacket,
  validateManagerPeerExecutionDispatch,
  validateManagerPeerExecutionPlan,
  validateManagerPeerExecutionReviewDispatch,
  createManagerPeerExecutionReviewContext,
  ManagerPeerExecutionEvidenceSchema,
  createManagerPeerExecutionEvidenceVerifier,
  type ManagerPeerTerminal,
  type ManagerPeerExecutionDispatch,
  type ManagerPeerExecutionPlanPacket,
  type ManagerPeerExecutionReviewDispatch,
  type ManagerPeerExecutionControlPacket,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const dispose: Array<() => void> = [];
afterEach(() => {
  for (const close of dispose.splice(0).toReversed()) close();
});
const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

/** Synthetic native event/timeline inputs exercise the real receipt owner; no provider or network runs. */
function native(
  placement: ManagerPlacement,
  queueId: string,
  objective: string,
  text: string,
  nativeId: string,
  failed = false,
) {
  const turnId = `${queueId}-turn`,
    messageId = `${queueId}-message`;
  type Input = Parameters<typeof createManagerTurnWitness>[0];
  const input: Input = {
    batch: { parentId: placement.parentAgentId, requestId: `batch-${queueId}` } as Input["batch"],
    task: { id: queueId, agentId: placement.agentId, messageId, objective } as Input["task"],
    hostId: placement.hostId,
    messageId,
    turnId,
    terminalTurnId: turnId,
    prompt: objective,
    conversation: { provider: "codex", nativeId },
    committed: {
      epoch: `epoch-${queueId}`,
      rows: [
        {
          seq: 1,
          turnId,
          item: { type: "user_message", clientMessageId: messageId, text: objective },
        },
        ...(!failed ? [{ seq: 2, turnId, item: { type: "assistant_message", text } }] : []),
      ] as Input["committed"]["rows"],
    },
  };
  return failed ? createManagerFailedTurnReceipt(input) : createManagerTurnWitness(input);
}

async function fixture(
  generation = 1,
  policy: "block" | "continue" = "continue",
  extraLocal = false,
) {
  const root = createTempDirSync("amble-peer-execution-", { cleanup: "manual" });
  dispose.push(() => {
    if (
      path.dirname(path.resolve(root)) !== path.resolve(tmpdir()) ||
      !path.basename(root).startsWith("amble-peer-execution-")
    )
      throw new Error("Invalid fixture root");
    removeTempDirSync(root);
  });
  const file = path.join(root, "report.csv");
  writeFileSync(file, "year,value\n2025,12\n2026,24\n");
  const bytes = readFileSync(file);
  const revision = () => `${statSync(file).ino}:${statSync(file).size}:${statSync(file).mtimeMs}`;
  const source = { hostId: "source", projectId: "source-project", workspaceId: "source-workspace" };
  const target = { hostId: "target", projectId: "target-project", workspaceId: "target-workspace" };
  const date = "2026-10-13T12:00:00.000Z";
  const task = ManagerTaskSchema.parse({
    id: "global-task",
    managerId: "global-manager",
    revision: 5,
    state: "in_review",
    resultRevision: 1,
    executionGeneration: generation,
    request: "Save actual report",
    outcome: "Actual annual values saved",
    createdAt: date,
    updatedAt: date,
    approved: {
      proposalRevision: 1,
      proposalDigest: "a".repeat(64),
      approvedAt: date,
      requestId: "actual-human",
    },
    proposal: {
      revision: 1,
      digest: "a".repeat(64),
      title: "Report",
      outcome: "Actual annual values saved",
      projects: [
        { ...source, name: "Source", hostName: "A" },
        { ...target, name: "Target", hostName: "B" },
      ],
      teamId: "team",
      teamName: "Report team",
      teamPurpose: "Reports",
      sources: [],
      sourceEvidence: [],
      manifestRevision: 1,
      steps: [
        {
          ...source,
          id: "collect",
          specialistId: "collector",
          title: "Collect",
          objective: "Collect selected values",
          resource: { provider: "codex", model: "gpt-6.1-sol" },
          dependencyIds: [],
          dependencyFailure: "block",
          expectedOutputs: ["input.csv"],
          completionCriteria: ["Values located"],
        },
        {
          ...target,
          id: "save",
          specialistId: "writer",
          title: "Save",
          objective: "Save report.csv",
          resource: { provider: "codex", model: "gpt-6.1-sol" },
          dependencyIds: ["collect"],
          dependencyFailure: policy,
          expectedOutputs: ["report.csv"],
          completionCriteria: ["Actual values saved"],
        },
      ],
      reviewer: {
        ...target,
        specialistId: "checker",
        role: "Reviewer",
        resource: { provider: "codex", model: "gpt-6.1-sol" },
        criteria: ["Saved values match outcome"],
      },
      limits: { maxConcurrentWorkers: 2, runningSeconds: 300, reportedCostUsd: null },
      output: { ...target, path: "report.csv" },
    },
    deliverables: [
      {
        ...target,
        agentId: "writer-agent",
        id: "actual-report",
        name: "Report",
        mimeType: "text/csv",
        path: "report.csv",
        fileReference: "actual-reference",
        revision: revision(),
        digest: sha(bytes),
        sizeBytes: bytes.length,
        availability: "available",
      },
    ],
  });
  if (extraLocal)
    task.proposal.steps.push({
      ...task.proposal.steps[1]!,
      id: "verify",
      specialistId: "finisher",
      title: "Verify",
      objective: "Verify saved output",
      dependencyIds: ["save"],
      expectedOutputs: [],
    });
  const plan =
    generation > 0
      ? ManagerExecutionPlanSchema.parse({
          version: 1,
          generation,
          proposalRevision: 1,
          proposalDigest: task.proposal.digest,
          reason: "Repair using approved saved values",
          steps: task.proposal.steps.map((step) => ({
            ...step,
            objective: step.id === "save" ? "Save repaired report.csv" : step.objective,
          })),
          previousOutputsDigest: sha("actual prior output baseline fixture"),
          requestId: "actual-adaptation",
          inputDigest: sha("actual-adaptation-input"),
        })
      : undefined;
  const identity = { proposal: task.proposal, generation, plan };
  const execution = managerPeerExecutionRef(identity);
  const sourceKeys = generateKeyPair(),
    targetKeys = generateKeyPair();
  const sourcePin = exportPublicKey(sourceKeys.publicKey),
    targetPin = exportPublicKey(targetKeys.publicKey);
  const enrollment = ManagerPeerEnrollmentSchema.parse({
    version: 1,
    sourceHostId: "source",
    sourcePin,
    targetHostId: "target",
    targetPin,
    targetProjectId: target.projectId,
    targetWorkspaceId: target.workspaceId,
    task: {
      id: task.id,
      managerId: task.managerId,
      request: task.request,
      outcome: task.outcome,
      proposal: task.proposal,
      approved: task.approved,
    },
  });
  const store = new ManagerPeerStore(path.join(root, "peer.sqlite"));
  dispose.push(() => store.close());
  const grant = store.enroll(enrollment, {
    sourceIssuer: { principalId: "source-human", generation: "source-scope" },
    targetPrincipal: { principalId: "target-human", generation: "target-scope" },
  });
  const coreTask = ManagerTaskSchema.parse({
    ...task,
    id: grant.binding.targetTaskId,
    managerId: "target-manager",
    proposal: {
      ...task.proposal,
      revision: 2,
      digest: "b".repeat(64),
      steps: task.proposal.steps.filter((step) => step.hostId === "target"),
    },
    approved: { ...task.approved, proposalRevision: 2, proposalDigest: "b".repeat(64) },
  });
  const association = {
    aliasTargetTaskId: grant.binding.targetTaskId,
    coreTaskId: coreTask.id,
    coreProposalRevision: 2,
    coreProposalDigest: coreTask.proposal.digest,
    sourceTaskId: task.id,
    sourceProposalRevision: 1,
    sourceProposalDigest: task.proposal.digest,
    sourceEnvelopeDigest: grant.binding.envelopeDigest,
    associationRevision: 1,
    operationReservationId: "native-operation",
  };
  const placements: ManagerPlacement[] = [
    { ...source, agentId: "collector-agent", parentAgentId: "source-parent" },
    { ...target, agentId: "writer-agent", parentAgentId: "target-parent" },
  ];
  if (extraLocal)
    placements.push({ ...target, agentId: "finisher-agent", parentAgentId: "target-parent" });
  const terminals: ManagerPeerTerminal[] = task.proposal.steps.map((step, index) => {
    const owner =
      index === 0
        ? {
            coreTaskId: task.id,
            proposalRevision: 1,
            proposalDigest: task.proposal.digest,
            executionGeneration: generation,
          }
        : {
            coreTaskId: coreTask.id,
            proposalRevision: 2,
            proposalDigest: coreTask.proposal.digest,
            executionGeneration: generation,
          };
    const queue = managerProducerQueueTaskId(
      owner.coreTaskId,
      owner.proposalRevision,
      step.id,
      generation,
    );
    const effective = (plan?.steps ?? task.proposal.steps)[index]!;
    const receipt = native(
      placements[index]!,
      queue,
      effective.objective,
      "Saved actual report",
      `native-${step.id}`,
      index === 0,
    );
    return {
      stepId: step.id,
      owner,
      execution,
      placement: placements[index]!,
      terminal:
        index === 0
          ? {
              kind: "failed",
              receipt: receipt as ReturnType<typeof createManagerFailedTurnReceipt>,
            }
          : { kind: "completed", witness: receipt as ReturnType<typeof createManagerTurnWitness> },
    };
  });
  const context = createManagerPeerExecutionReviewContext(identity, terminals);
  let active = true;
  const current = () => {
    if (!active) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  };
  const authority = { assertCurrent: current, recheck: async () => current() };
  const ports: ManagerReviewPorts = {
    readDeliverable: async () => ({ bytes: readFileSync(file), revision: revision() }),
    revalidateSources: async () => [],
    inspectAgent: async () => undefined,
    readReviewEvidence: async () => undefined,
    assertEvidenceCurrent: async () => current(),
    readExecutionContext: async () => structuredClone(context),
    assertExecutionContextCurrent: (_task, value) => {
      current();
      expect(value).toEqual(context);
    },
    assertInspectionCurrent: (_task, receipt) => {
      current();
      if (
        receipt.outputs[0]?.deliverable.digest !== sha(readFileSync(file)) ||
        receipt.outputs[0].deliverable.revision !== revision()
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    },
  };
  const review = createManagerReviewService(ports);
  dispose.push(() => review.close());
  const prepared = await review.prepareExecutionReview(task, "review-attempt", authority, context);
  const reviewerPlacement: ManagerPlacement = {
    ...target,
    agentId: "checker-agent",
    parentAgentId: "target-parent",
  };
  const reviewerWitness = native(
    reviewerPlacement,
    "review-attempt",
    prepared.objective,
    JSON.stringify({
      ...prepared.request,
      verdict: "passed",
      summary: "Actual saved values reviewed",
    }),
    "independent-review",
  ) as ReturnType<typeof createManagerTurnWitness>;
  const packet = ManagerPeerExecutionEvidenceSchema.parse({
    version: 1,
    kind: "execution-review",
    binding: grant.binding,
    association,
    sourceTask: task,
    execution,
    plan,
    coreTask,
    producerTerminals: terminals,
    inspection: prepared.inspectionReceipt,
    reviewerPlacement,
    reviewerWitness,
    committedPrompt: prepared.objective,
    review: {
      attemptId: "review-attempt",
      resultRevision: 1,
      status: "passed",
      reviewer: reviewerPlacement,
      turnId: reviewerWitness.turnId,
      itemId: reviewerWitness.assistant.itemId,
      evidenceDigest: sha(reviewerWitness.assistant.text),
      outputDigests: task.deliverables.map((output) => output.digest),
      completedAt: reviewerWitness.completedAt,
      summary: "Actual saved values reviewed",
    },
  });
  return {
    root,
    file,
    task,
    coreTask,
    grant,
    store,
    plan,
    identity,
    execution,
    association,
    terminals,
    context,
    prepared,
    packet,
    authority,
    ports,
    review,
    revoke: () => {
      active = false;
    },
    sourceKeys,
    targetKeys,
  };
}

type ExecutionFixture = Awaited<ReturnType<typeof fixture>>;

function executionReviewInput(f: ExecutionFixture) {
  if (f.packet.kind !== "execution-review") throw new Error("Expected execution review fixture");
  const packet = f.packet,
    witness = packet.reviewerWitness;
  const reviewer = {
    placement: packet.reviewerPlacement,
    availability: "available",
    conversation: witness.conversation,
  };
  const producers = f.terminals.map((entry) => ({
    placement: entry.placement,
    availability: "available",
    conversation: (entry.terminal.kind === "completed"
      ? entry.terminal.witness
      : entry.terminal.receipt
    ).conversation,
  }));
  f.ports.inspectAgent = async (placement) =>
    [reviewer, ...producers].find(
      (agent) => managerPeerDigest(agent.placement) === managerPeerDigest(placement),
    );
  f.ports.readReviewEvidence = async () => ({
    request: f.prepared.request,
    messageId: witness.messageId,
    dispatch: {
      messageId: witness.messageId,
      turnId: witness.turnId,
      agentId: witness.agentId,
      hostId: witness.hostId,
      itemId: witness.user.itemId,
      epoch: witness.user.epoch,
      sequence: witness.user.sequence,
      requestDigest: f.prepared.request.requestDigest,
      textDigest: witness.promptDigest,
      objectiveDigest: witness.objectiveDigest,
    },
    reviewer,
    turnId: witness.turnId,
    itemId: witness.assistant.itemId,
    epoch: witness.assistant.epoch,
    sequence: witness.assistant.sequence,
    terminal: witness.terminal,
    text: witness.assistant.text,
    completedAt: witness.completedAt,
  });
  f.ports.assertEvidenceCurrent = async (input) => {
    f.authority.assertCurrent();
    f.ports.assertInspectionCurrent(input.task, input.inspectionReceipt!, input.authority);
  };
  return {
    task: f.task,
    reviewer,
    producers,
    authority: f.authority,
    inspectionReceipt: f.prepared.inspectionReceipt,
    executionContext: f.context,
    queueTask: {
      id: "review-attempt",
      agentId: reviewer.placement.agentId,
      phase: "completed",
      messageId: witness.messageId,
      objective: f.prepared.objective,
    },
  };
}

/** The native port has no capture until its actual read; every fence verifies current typed terminals. */
function coldExecutionReview(
  f: ExecutionFixture,
  beforeRead: () => Promise<void> = async () => {},
  nativeAuthority?: ManagerReviewAuthority,
) {
  let capture: ManagerReviewExecutionContext | undefined;
  const observations: string[] = [];
  const derive = () => createManagerPeerExecutionReviewContext(f.identity, f.terminals);
  const read = vi.fn(async (_task: typeof f.task, authority: ManagerReviewAuthority) => {
    if (nativeAuthority) expect(authority).toBe(nativeAuthority);
    observations.push("read");
    const observed = derive();
    await beforeRead();
    capture = observed;
    return observed;
  });
  const fence = vi.fn(
    (
      _task: typeof f.task,
      context: ManagerReviewExecutionContext,
      authority: ManagerReviewAuthority,
    ) => {
      if (nativeAuthority) expect(authority).toBe(nativeAuthority);
      observations.push("fence");
      f.authority.assertCurrent();
      if (
        !capture ||
        managerPeerDigest(capture) !== managerPeerDigest(context) ||
        managerPeerDigest(capture) !== managerPeerDigest(derive())
      )
        throw new Error("Native execution capture is missing or stale");
    },
  );
  const readDeliverable = vi.fn(f.ports.readDeliverable);
  const readReviewEvidence = vi.fn(f.ports.readReviewEvidence);
  const service = createManagerReviewService({
    ...f.ports,
    readExecutionContext: read,
    assertExecutionContextCurrent: fence,
    readDeliverable,
    readReviewEvidence,
  });
  dispose.push(() => service.close());
  return { service, observations, read, fence, readDeliverable, readReviewEvidence };
}

/** These native test ports require both full structural scope and the exact original actor reference. */
function identityBoundExecutionReview(
  f: ExecutionFixture,
  options: {
    awaitBytes?: () => Promise<void>;
    beforeBytes?: () => void;
    finalChange?: "inspection" | "evidence";
    developer?: { projectIds: string[] };
  } = {},
) {
  const input = executionReviewInput(f);
  const captured = captureManagerAuthority(
    {
      principal: (id) =>
        id === "execution-native-principal"
          ? {
              permissions: [
                "workspace.read",
                "workspace.write",
                "workspace.manage",
                "daemon.manage",
              ],
              ...(options.developer ? { developer: options.developer } : {}),
            }
          : null,
    },
    {
      principalId: "execution-native-principal",
      requestId: "native-review",
      origin: "continuation",
    },
  );
  const authority = {
    ...captured,
    assertCurrent() {
      captured.assertCurrent();
      f.authority.assertCurrent();
      if (options.developer)
        for (const project of f.task.proposal.projects)
          captured.assertScope({ kind: "project", ...project });
    },
    async recheck() {
      await captured.recheck();
      f.authority.assertCurrent();
    },
    assertScope(scope: Parameters<typeof captured.assertScope>[0]) {
      captured.assertScope(scope);
      f.authority.assertCurrent();
    },
  };
  const binding = { taskId: f.task.id, proposalDigest: f.task.proposal.digest };
  const nativeBindings = new WeakMap<ManagerReviewAuthority, typeof binding>([
    [authority, binding],
  ]);
  const assertNative = (actual: ManagerReviewAuthority) => {
    expect(actual).toBe(authority);
    expect(nativeBindings.get(actual)).toBe(binding);
    expect((actual as typeof authority).principalKey).toBe(authority.principalKey);
    expect((actual as typeof authority).durablePrincipal).toBe(authority.durablePrincipal);
    (actual as typeof authority).assertScope({
      kind: "project",
      projectId: f.task.proposal.output.projectId,
      workspaceId: f.task.proposal.output.workspaceId,
      agentId: f.task.deliverables[0]!.agentId,
    });
  };
  const original = { ...f.ports };
  f.ports.inspectAgent = vi.fn(async (placement, actual) => {
    assertNative(actual);
    return original.inspectAgent(placement, actual);
  });
  f.ports.revalidateSources = vi.fn(async (task, actual) => {
    assertNative(actual);
    const sources = await original.revalidateSources(task, actual);
    options.beforeBytes?.();
    return sources;
  });
  f.ports.readDeliverable = vi.fn(async (output, readOptions) => {
    assertNative(readOptions.authority);
    expect(Object.keys(readOptions).sort()).toEqual(["authority", "maxBytes", "signal"]);
    const file = await original.readDeliverable(output, readOptions);
    await options.awaitBytes?.();
    return file;
  });
  f.ports.readReviewEvidence = vi.fn(async (value) => {
    assertNative(value.authority);
    return original.readReviewEvidence(value);
  });
  f.ports.assertInspectionCurrent = vi.fn((task, receipt, actual) => {
    assertNative(actual);
    original.assertInspectionCurrent(task, receipt, actual);
    if (options.finalChange === "inspection") completeCollectedTerminal(f);
  });
  f.ports.assertEvidenceCurrent = vi.fn(async (value, evidence) => {
    assertNative(value.authority);
    await original.assertEvidenceCurrent(value, evidence);
    if (options.finalChange === "evidence") completeCollectedTerminal(f);
  });
  const cold = coldExecutionReview(f, async () => {}, authority);
  return { ...cold, authority, input: { ...input, authority }, ports: f.ports };
}

/** Real bytes and sealed terminal vectors, with a bounded native observation clock injected only here. */
function refreshingExecutionReview(
  f: ExecutionFixture,
  options: {
    duringRead?: (count: number) => Promise<void>;
    duringBytes?: () => Promise<void>;
    finalChange?: (stage: "inspection" | "evidence") => void;
    expireOnRecheck?: boolean;
    developer?: { projectIds: string[] };
    signal?: AbortSignal;
  } = {},
) {
  const bound = identityBoundExecutionReview(f, { developer: options.developer });
  const authority: typeof bound.authority & { signal?: AbortSignal } = bound.authority;
  if (options.signal) authority.signal = options.signal;
  let now = 0,
    refreshedExpired = 0,
    readCount = 0;
  let capture: { digest: string; observedAt: number } | undefined;
  let nativeTask: typeof f.task | undefined;
  const taskDigest = managerPeerDigest(f.task);
  const vector = () =>
    managerPeerDigest({
      task: f.task,
      execution: managerPeerExecutionRef(f.identity),
      terminals: f.terminals,
      outputBytes: sha(readFileSync(f.file)),
    });
  const expected = vector();
  const assertActor = () => {
    authority.assertCurrent();
    if (authority.signal?.aborted) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  };
  const assertVector = (task: typeof f.task, actual: ManagerReviewAuthority) => {
    expect(actual).toBe(authority);
    expect(task).toBe(nativeTask);
    assertActor();
    if (managerPeerDigest(task) !== taskDigest || vector() !== expected)
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  };
  const recheck = authority.recheck.bind(authority);
  authority.recheck = async () => {
    await recheck();
    if (options.expireOnRecheck !== false) now += 5001;
  };
  const read = vi.fn(async (task: typeof f.task, actual: ManagerReviewAuthority) => {
    nativeTask ??= task;
    assertVector(task, actual);
    if (capture && now >= capture.observedAt + 5000) refreshedExpired++;
    const observed = createManagerPeerExecutionReviewContext(f.identity, f.terminals);
    await options.duringRead?.(++readCount);
    assertVector(task, actual);
    capture = { digest: expected, observedAt: now };
    return observed;
  });
  const fence = vi.fn(
    (
      task: typeof f.task,
      context: ManagerReviewExecutionContext,
      actual: ManagerReviewAuthority,
    ) => {
      assertVector(task, actual);
      if (!capture || now < capture.observedAt || now >= capture.observedAt + 5000)
        throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
      if (
        capture.digest !== expected ||
        managerPeerDigest(context) !==
          managerPeerDigest(createManagerPeerExecutionReviewContext(f.identity, f.terminals))
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    },
  );
  const ports: ManagerReviewPorts = {
    ...bound.ports,
    readExecutionContext: read,
    assertExecutionContextCurrent: fence,
    readDeliverable: vi.fn(async (output, readOptions) => {
      const file = await bound.ports.readDeliverable(output, readOptions);
      await options.duringBytes?.();
      now += 5001;
      return file;
    }),
    readReviewEvidence: vi.fn(async (input) => {
      const evidence = await bound.ports.readReviewEvidence(input);
      now += 5001;
      return evidence;
    }),
    assertInspectionCurrent: vi.fn((task, receipt, actual) => {
      bound.ports.assertInspectionCurrent(task, receipt, actual);
      options.finalChange?.("inspection");
    }),
    assertEvidenceCurrent: vi.fn(async (input, evidence) => {
      await bound.ports.assertEvidenceCurrent(input, evidence);
      options.finalChange?.("evidence");
    }),
  };
  const service = createManagerReviewService(ports);
  dispose.push(() => service.close());
  return {
    service,
    authority,
    input: { ...bound.input, authority },
    ports,
    read,
    fence,
    refreshedExpired: () => refreshedExpired,
    expire: () => {
      now += 5001;
    },
  };
}

function changeExecutionVector(f: ExecutionFixture, change: string) {
  const entry = f.terminals[0]!;
  const terminal = entry.terminal;
  if (terminal.kind !== "failed") throw new Error("Expected sealed failed terminal");
  switch (change) {
    case "task work":
      f.task.proposal.steps[0]!.objective += " changed";
      break;
    case "execution ref":
      f.identity.generation++;
      break;
    case "result":
      f.task.resultRevision++;
      break;
    case "task body":
      f.task.request += " changed";
      break;
    case "native key":
      terminal.receipt.conversation.nativeId += " changed";
      break;
    case "queue identity":
      terminal.receipt.queueTaskId += " changed";
      break;
    case "terminal digest":
      terminal.receipt.objectiveDigest = "0".repeat(64);
      break;
    case "output bytes":
      writeFileSync(f.file, "year,value\n2026,999\n");
      break;
    default:
      throw new Error("Unknown execution mutation");
  }
}

function completeCollectedTerminal(f: ExecutionFixture) {
  const entry = f.terminals[0]!;
  if (entry.terminal.kind !== "failed") throw new Error("Expected actual failed receipt fixture");
  const previous = entry.terminal.receipt;
  entry.terminal = {
    kind: "completed",
    witness: native(
      entry.placement,
      previous.queueTaskId,
      (f.plan?.steps ?? f.task.proposal.steps)[0]!.objective,
      "Actual terminal successor",
      previous.conversation.nativeId,
    ) as ReturnType<typeof createManagerTurnWitness>,
  };
}

function executionGate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("actual owner execution identities and native terminal carriers", () => {
  it("proof-admits typed plans/dispatch through native semantic ports and persists the same SQLite mutation reservation without replay", async () => {
    const f = await fixture();
    const dispatch = sealManagerPeerExecutionPacket<ManagerPeerExecutionDispatch>({
      version: 1,
      kind: "execution-dispatch",
      binding: f.grant.binding,
      association: f.association,
      sourceTask: f.task,
      execution: f.execution,
      plan: f.plan,
      stepIds: ["save"],
      dependencies: [f.terminals[0]!],
    });
    const plan = sealManagerPeerExecutionPacket<ManagerPeerExecutionPlanPacket>({
      version: 1,
      kind: "execution-plan",
      binding: f.grant.binding,
      association: f.association,
      sourceTask: f.task,
      execution: f.execution,
      plan: f.plan!,
      stepIds: ["save"],
      dependencies: [],
    });
    const prepared = new Map<string, ManagerPeerExecutionControlPacket>([
      [dispatch.packetDigest, dispatch],
      [plan.packetDigest, plan],
    ]);
    const semantic = vi.fn((packet: typeof dispatch | typeof plan) => {
      assertManagerAdaptation(f.task.proposal, packet.plan!);
      f.authority.assertCurrent();
    });
    let effects = 0,
      unknown = false;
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
      assertSourceOperationCurrent: (challenge) => {
        if (managerPeerDigest(challenge.execution) !== managerPeerDigest(f.execution))
          throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
        return f.authority;
      },
    });
    const ports: ManagerPeerPorts = {
      verifyEnrollment: async () => {
        throw new Error("Uses actual fixture grant store");
      },
      currentTarget: async () => f.authority,
      currentSource: async (_grant, _socket, observation) => {
        observation.assertCurrent();
        return f.authority;
      },
      currentExecution: async (grant) =>
        service.getCurrentExecutionObservation(grant.binding.grantId),
      validateExecution: async (_grant, packet, authority) => {
        authority.assertCurrent();
        if (packet.kind !== "execution-plan" && packet.kind !== "execution-dispatch")
          throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
        if (managerPeerDigest(prepared.get(packet.packetDigest)) !== managerPeerDigest(packet))
          throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
        semantic(packet);
        return { assertCurrent: () => semantic(packet) };
      },
      assertExecutionCurrent: (_grant, _packet, authority) => authority.assertCurrent(),
      executeExecution: async (_grant, packet, authority, payload) => {
        authority.assertCurrent();
        expect(authority.reservationId).toBeTruthy();
        effects++;
        await Promise.resolve();
        if (unknown) throw new Error("Unknown native operation acknowledgement fixture");
        if (payload.operation === "applyExecutionPlan")
          return {
            kind: "executionPlan",
            taskId: f.grant.binding.targetTaskId,
            execution: f.execution,
          };
        expect(packet).toEqual(dispatch);
        return { kind: "accepted", taskId: f.grant.binding.targetTaskId };
      },
    };
    let store = f.store;
    const create = () =>
      createManagerPeerService({
        store,
        proof: targetProof,
        ports,
        hostId: "target",
        publicPin: f.grant.binding.targetPin,
      });
    let service = create();
    dispose.push(() => {
      service.close();
      store.close();
    });
    async function request(payload: ManagerPeerPayload, packet: unknown, requestId: string) {
      const socket = {};
      const challenge = service.issueChallenge(
        socket,
        managerPeerChallengeRequest(f.grant.binding, requestId, payload, f.execution),
      );
      const admitted = await service.admit(socket, await sourceProof.prove(challenge));
      return service.execute(admitted, payload, packet);
    }
    const planControl = {
      operation: "applyExecutionPlan" as const,
      execution: f.execution,
      packetDigest: plan.packetDigest,
    };
    const applied = await request(planControl, plan, "apply-generation");
    expect(applied.state).toBe("completed");
    expect(applied.execution).toEqual(f.execution);
    expect(effects).toBe(1);
    expect(await request(planControl, plan, "apply-generation")).toEqual(applied);
    expect(effects).toBe(1);
    unknown = true;
    const control = {
      operation: "acceptSubgraph" as const,
      stepIds: ["save"],
      execution: f.execution,
      packetDigest: dispatch.packetDigest,
    };
    const pending = await request(control, dispatch, "dispatch-generation");
    expect(pending.state).toBe("uncertain");
    expect(effects).toBe(2);
    service.close();
    store.close();
    store = new ManagerPeerStore(path.join(f.root, "peer.sqlite"));
    service = create();
    unknown = false;
    expect(await request(control, dispatch, "dispatch-generation")).toEqual(pending);
    expect(effects).toBe(2);
    await expect(
      request({ ...control, packetDigest: plan.packetDigest }, plan, "dispatch-generation"),
    ).rejects.toThrow();
    expect(effects).toBe(2);
    expect(semantic).toHaveBeenCalled();
    delete ports.validateExecution;
    await expect(request(control, dispatch, "missing-native-owner")).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    expect(effects).toBe(2);
  });
  it("binds full original proposal and actual plan; target projections, grant generations and missing positive plans cannot substitute", async () => {
    const f = await fixture();
    expect(managerPeerExecutionDigest(f.identity)).toBe(
      managerPeerDigest({ proposal: f.task.proposal, generation: 1, plan: f.plan }),
    );
    expect(() => managerPeerExecutionRef({ proposal: f.task.proposal, generation: 1 })).toThrow();
    expect(managerPeerExecutionRef({ proposal: f.coreTask.proposal, generation: 0 })).not.toEqual(
      managerPeerExecutionRef({ proposal: f.task.proposal, generation: 0 }),
    );
    const unrelatedGrantGeneration = { ...f.grant.binding, generation: 999 };
    expect(managerPeerExecutionRef(f.identity)).toEqual(f.execution);
    expect(unrelatedGrantGeneration.generation).not.toBe(f.execution.generation);
  });
  it("uses actual owning target core identity and generation queue helper and never upgrades a native failure to success", async () => {
    const f = await fixture();
    for (const entry of f.terminals)
      expect(() => assertManagerPeerTerminal(entry, f.identity)).not.toThrow();
    const target = structuredClone(f.terminals[1]!);
    target.owner.coreTaskId = f.task.id;
    expect(() => assertManagerPeerTerminal(target, f.identity)).toThrow();
    const stale = structuredClone(f.terminals[1]!);
    stale.owner.executionGeneration = 0;
    expect(() => assertManagerPeerTerminal(stale, f.identity)).toThrow();
    const bad = structuredClone(f.terminals[0]!);
    bad.terminal = {
      kind: "completed",
      witness:
        bad.terminal.kind === "failed" ? (bad.terminal.receipt as never) : bad.terminal.witness,
    };
    expect(() => assertManagerPeerTerminal(bad, f.identity)).toThrow();
    const falseTerminal = structuredClone(f.terminals[0]!);
    if (falseTerminal.terminal.kind === "failed")
      falseTerminal.terminal.receipt.terminal.turnId = "unrelated-terminal";
    expect(() => assertManagerPeerTerminal(falseTerminal, f.identity)).toThrow();
  });
  it("accepts only selected effective target steps and original continue policy with exact external native failure coverage", async () => {
    const f = await fixture();
    const packet = sealManagerPeerExecutionPacket<ManagerPeerExecutionDispatch>({
      version: 1,
      kind: "execution-dispatch",
      binding: f.grant.binding,
      association: f.association,
      sourceTask: f.task,
      execution: f.execution,
      plan: f.plan,
      stepIds: ["save"],
      dependencies: [f.terminals[0]!],
    });
    const payload = {
      operation: "acceptSubgraph" as const,
      execution: f.execution,
      packetDigest: packet.packetDigest,
      stepIds: ["save"],
    };
    expect(validateManagerPeerExecutionDispatch(packet, f.grant, payload)).toEqual(packet);
    for (const steps of [["collect"], ["save", "save"], ["foreign"], []])
      expect(() =>
        validateManagerPeerExecutionDispatch(packet, f.grant, { ...payload, stepIds: steps }),
      ).toThrow();
    const missing = sealManagerPeerExecutionPacket<ManagerPeerExecutionDispatch>({
      ...packet,
      dependencies: [],
    });
    expect(() =>
      validateManagerPeerExecutionDispatch(missing, f.grant, {
        ...payload,
        packetDigest: missing.packetDigest,
      }),
    ).toThrow();
    const original = structuredClone(f.task.proposal);
    original.steps[1]!.dependencyFailure = "block";
    const identity = { ...f.identity, proposal: original };
    const changed = structuredClone(f.terminals);
    for (const entry of changed) entry.execution = managerPeerExecutionRef(identity);
    expect(() => createManagerPeerExecutionReviewContext(identity, changed)).toThrow();
  });
  it("admits an empty target plan projection as metadata and demands no future native dispatch", async () => {
    const f = await fixture();
    const moved = ManagerExecutionPlanSchema.parse({
      ...f.plan,
      steps: structuredClone(f.plan!.steps),
    });
    for (const step of moved.steps)
      Object.assign(step, {
        hostId: "source",
        projectId: "source-project",
        workspaceId: "source-workspace",
        expectedOutputs: ["input.csv"],
      });
    expect(() => assertManagerAdaptation(f.task.proposal, moved)).not.toThrow();
    const execution = managerPeerExecutionRef({ ...f.identity, plan: moved });
    const packet = sealManagerPeerExecutionPacket<ManagerPeerExecutionPlanPacket>({
      version: 1,
      kind: "execution-plan",
      binding: f.grant.binding,
      association: f.association,
      sourceTask: f.task,
      execution,
      plan: moved,
      stepIds: [],
      dependencies: [],
    });
    expect(
      validateManagerPeerExecutionPlan(packet, f.grant, {
        operation: "applyExecutionPlan",
        execution,
        packetDigest: packet.packetDigest,
      }),
    ).toEqual(packet);
    const forged = sealManagerPeerExecutionPacket<ManagerPeerExecutionPlanPacket>({
      ...packet,
      stepIds: ["save"],
    });
    expect(() =>
      validateManagerPeerExecutionPlan(forged, f.grant, {
        operation: "applyExecutionPlan",
        execution,
        packetDigest: forged.packetDigest,
      }),
    ).toThrow();
  });
  it("resumes only a certified subset through the unchanged original dispatch frame, while accept remains exact and foreign/empty/duplicate IDs deny", async () => {
    const f = await fixture(1, "continue", true);
    const packet = sealManagerPeerExecutionPacket<ManagerPeerExecutionDispatch>({
      version: 1,
      kind: "execution-dispatch",
      binding: f.grant.binding,
      association: f.association,
      sourceTask: f.task,
      execution: f.execution,
      plan: f.plan,
      stepIds: ["save", "verify"],
      dependencies: [f.terminals[0]!],
    });
    const original = structuredClone(packet);
    const payload = {
      operation: "resumeSubgraph" as const,
      stepIds: ["verify"],
      execution: f.execution,
      packetDigest: packet.packetDigest,
    };
    expect(validateManagerPeerExecutionDispatch(packet, f.grant, payload)).toEqual(original);
    expect(packet).toEqual(original);
    expect(() =>
      validateManagerPeerExecutionDispatch(packet, f.grant, {
        ...payload,
        operation: "acceptSubgraph",
      }),
    ).toThrow();
    for (const stepIds of [[], ["verify", "verify"], ["collect"], ["foreign"]])
      expect(() =>
        validateManagerPeerExecutionDispatch(packet, f.grant, { ...payload, stepIds }),
      ).toThrow();
    const withoutCurrentPredecessor = sealManagerPeerExecutionPacket<ManagerPeerExecutionDispatch>({
      ...packet,
      dependencies: [],
    });
    expect(() =>
      validateManagerPeerExecutionDispatch(withoutCurrentPredecessor, f.grant, {
        ...payload,
        packetDigest: withoutCurrentPredecessor.packetDigest,
      }),
    ).toThrow();
  });
  it("delivers actual saved CSV content and truthful failed summaries while preserving the successful legacy request/prompt path", async () => {
    const f = await fixture();
    expect(
      f.prepared.inspectionReceipt.outputs[0]!.passages.map((p) => p.text).join("\n"),
    ).toContain("2026");
    expect(f.context.steps.map((step) => step.status)).toEqual(["failed", "completed"]);
    expect(f.prepared.objective).toContain("continuation policy grants no waiver");
    expect(f.prepared.objective).not.toContain("native-collect");
    expect(f.prepared.objective).not.toContain(f.terminals[0]!.owner.coreTaskId + "-queue");
    expect(f.prepared.request.requestDigest).not.toBe(
      createManagerReviewRequest(f.task, "review-attempt", f.prepared.inspectionReceipt)
        .requestDigest,
    );
    expect(
      createManagerReviewPrompt(f.task, "review-attempt", f.prepared.inspectionReceipt),
    ).not.toContain("executionContext");
    const dispatch = sealManagerPeerExecutionPacket<ManagerPeerExecutionReviewDispatch>({
      version: 1,
      kind: "execution-review-dispatch",
      binding: f.grant.binding,
      association: f.association,
      sourceTask: f.task,
      execution: f.execution,
      plan: f.plan,
      producerTerminals: f.terminals,
      attemptId: "review-attempt",
      inspection: f.prepared.inspectionReceipt,
      objective: f.prepared.objective,
    });
    const payload = {
      operation: "acceptReview" as const,
      execution: f.execution,
      attemptId: "review-attempt",
      resultRevision: 1,
      packetDigest: dispatch.packetDigest,
    };
    expect(validateManagerPeerExecutionReviewDispatch(dispatch, f.grant, payload)).toEqual(
      dispatch,
    );
    const old = sealManagerPeerExecutionPacket<ManagerPeerExecutionReviewDispatch>({
      ...dispatch,
      objective: createManagerReviewPrompt(f.task, "review-attempt", f.prepared.inspectionReceipt),
    });
    expect(() =>
      validateManagerPeerExecutionReviewDispatch(old, f.grant, {
        ...payload,
        packetDigest: old.packetDigest,
      }),
    ).toThrow();
  });
  it("requires real native context ports and rejects content changed after actual preparation", async () => {
    const f = await fixture();
    const noNative = createManagerReviewService({ ...f.ports, readExecutionContext: undefined });
    dispose.push(() => noNative.close());
    await expect(
      noNative.prepareExecutionReview(f.task, "review-attempt", f.authority, f.context),
    ).rejects.toThrow();
    writeFileSync(f.file, "year,value\n2026,999\n");
    await expect(
      f.review.prepareExecutionReview(f.task, "review-attempt", f.authority, f.context),
    ).rejects.toThrow();
  });
  it("qualifies the execution-context reviewer through actual saved bytes and canonical owner evidence; changed context cannot reuse the verdict", async () => {
    const f = await fixture();
    const input = executionReviewInput(f);
    expect((await f.review.qualifyExecutionReview(input)).status).toBe("passed");
    const changed = structuredClone(f.context);
    changed.steps[0]!.status = "completed";
    await expect(
      f.review.qualifyExecutionReview({ ...input, executionContext: changed }),
    ).rejects.toThrow();
    writeFileSync(f.file, "year,value\n2026,999\n");
    expect((await f.review.qualifyExecutionReview(input)).status).toBe("stale");
  });
  it.each(["rejects", "revokes the authority"])(
    "refuses an execution review when the awaited evidence fence %s",
    async (change) => {
      const f = await fixture();
      const input = executionReviewInput(f);
      let revoked = false;
      const authority = {
        assertCurrent() {
          if (revoked) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
          f.authority.assertCurrent();
        },
        recheck: () => f.authority.recheck(),
      };
      f.ports.assertEvidenceCurrent = async () => {
        await new Promise((resolve) => setImmediate(resolve));
        if (change === "rejects") throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        revoked = true;
      };
      await expect(f.review.qualifyExecutionReview({ ...input, authority })).rejects.toThrow(
        "MANAGER_REVIEW_REQUIRED",
      );
    },
  );
  it("initializes cold native execution context before preparation and qualification fences", async () => {
    const f = await fixture();
    const input = executionReviewInput(f);
    const preparing = coldExecutionReview(f);
    await expect(
      preparing.service.prepareExecutionReview(f.task, "review-attempt", f.authority, f.context),
    ).resolves.toEqual(f.prepared);
    expect(preparing.observations[0]).toBe("read");
    expect(preparing.fence).toHaveBeenCalled();
    expect(preparing.readDeliverable).toHaveBeenCalled();
    // Qualification has its own genuinely cold native capture, not a preparation prewarm.
    const qualifying = coldExecutionReview(f);
    expect((await qualifying.service.qualifyExecutionReview(input)).status).toBe("passed");
    expect(qualifying.observations[0]).toBe("read");
    expect(qualifying.fence).toHaveBeenCalled();
    expect(qualifying.readReviewEvidence).toHaveBeenCalled();
  });
  it("preserves full native scope and exact original WeakMap actor identity through every execution-review native port", async () => {
    const f = await fixture();
    const bound = identityBoundExecutionReview(f);
    await expect(
      bound.service.prepareExecutionReview(f.task, "review-attempt", bound.authority, f.context),
    ).resolves.toEqual(f.prepared);
    expect((await bound.service.qualifyExecutionReview(bound.input)).status).toBe("passed");
    expect(bound.ports.inspectAgent).toHaveBeenCalled();
    expect(bound.ports.revalidateSources).toHaveBeenCalled();
    expect(bound.ports.readDeliverable).toHaveBeenCalled();
    expect(bound.ports.readReviewEvidence).toHaveBeenCalled();
    expect(bound.ports.assertInspectionCurrent).toHaveBeenCalled();
    expect(bound.ports.assertEvidenceCurrent).toHaveBeenCalled();
  });
  it.each(["prepare", "qualify"] as const)(
    "refreshes expired actual execution observations for %s while reading real saved bytes and sealed native terminals",
    async (operation) => {
      const f = await fixture();
      const refreshed = refreshingExecutionReview(f);
      if (operation === "prepare") {
        const prepared = await refreshed.service.prepareExecutionReview(
          f.task,
          "review-attempt",
          refreshed.authority,
          f.context,
        );
        expect(prepared).toEqual(f.prepared);
        expect(
          prepared.inspectionReceipt.outputs[0]!.passages.map((p) => p.text).join("\n"),
        ).toContain("2026");
      } else {
        expect((await refreshed.service.qualifyExecutionReview(refreshed.input)).status).toBe(
          "passed",
        );
        expect(refreshed.ports.readReviewEvidence).toHaveBeenCalled();
        expect(refreshed.ports.assertEvidenceCurrent).toHaveBeenCalled();
      }
      expect(refreshed.refreshedExpired()).toBeGreaterThan(0);
      expect(refreshed.ports.readDeliverable).toHaveBeenCalled();
      expect(refreshed.ports.assertInspectionCurrent).toHaveBeenCalled();
      expect(refreshed.fence).toHaveBeenCalled();
    },
  );
  it.each(["prepare", "qualify"] as const)(
    "retains %s approval when an unrelated Developer project is revoked during actual native refresh",
    async (operation) => {
      const f = await fixture();
      const developer = { projectIds: ["source-project", "target-project", "unrelated"] };
      const refreshed = refreshingExecutionReview(f, {
        developer,
        duringRead: async (count) => {
          if (count === 1) developer.projectIds.pop();
          await Promise.resolve();
        },
      });
      if (operation === "prepare")
        await expect(
          refreshed.service.prepareExecutionReview(
            f.task,
            "review-attempt",
            refreshed.authority,
            f.context,
          ),
        ).resolves.toEqual(f.prepared);
      else
        expect((await refreshed.service.qualifyExecutionReview(refreshed.input)).status).toBe(
          "passed",
        );
      expect(refreshed.refreshedExpired()).toBeGreaterThan(0);
    },
  );
  it.each([
    "revoked actor",
    "revoked scope",
    "signal",
    "task work",
    "execution ref",
    "result",
    "task body",
    "native key",
    "queue identity",
    "terminal digest",
    "output bytes",
  ] as const)(
    "denies preparation and qualification after %s during a held actual native refresh without rebasing its initial vector",
    async (race) => {
      for (const operation of ["prepare", "qualify"] as const) {
        const f = await fixture();
        const entered = executionGate(),
          release = executionGate();
        const signal = new AbortController();
        const developer = { projectIds: ["source-project", "target-project"] };
        const refreshed = refreshingExecutionReview(f, {
          developer,
          signal: signal.signal,
          duringRead: async (count) => {
            if (count !== 1) return;
            entered.resolve();
            await release.promise;
          },
        });
        const running =
          operation === "prepare"
            ? refreshed.service.prepareExecutionReview(
                f.task,
                "review-attempt",
                refreshed.authority,
                f.context,
              )
            : refreshed.service.qualifyExecutionReview(refreshed.input);
        const denied = expect(running).rejects.toMatchObject({ code: "MANAGER_REVIEW_REQUIRED" });
        await entered.promise;
        if (race === "revoked actor") f.revoke();
        else if (race === "revoked scope") developer.projectIds.pop();
        else if (race === "signal") signal.abort();
        else changeExecutionVector(f, race);
        release.resolve();
        await denied;
        expect(refreshed.ports.readDeliverable).not.toHaveBeenCalled();
        expect(refreshed.ports.readReviewEvidence).not.toHaveBeenCalled();
        expect(refreshed.ports.assertInspectionCurrent).not.toHaveBeenCalled();
        expect(refreshed.ports.assertEvidenceCurrent).not.toHaveBeenCalled();
      }
    },
  );
  it.each(["revoked actor", "revoked scope", "signal"] as const)(
    "checks the original actor immediately after native bytes await on %s before starting another refresh",
    async (race) => {
      for (const operation of ["prepare", "qualify"] as const) {
        const f = await fixture();
        const entered = executionGate(),
          release = executionGate();
        const signal = new AbortController();
        const developer = { projectIds: ["source-project", "target-project"] };
        const refreshed = refreshingExecutionReview(f, {
          developer,
          signal: signal.signal,
          duringBytes: async () => {
            entered.resolve();
            await release.promise;
          },
        });
        const running =
          operation === "prepare"
            ? refreshed.service.prepareExecutionReview(
                f.task,
                "review-attempt",
                refreshed.authority,
                f.context,
              )
            : refreshed.service.qualifyExecutionReview(refreshed.input);
        const denied = expect(running).rejects.toMatchObject({ code: "MANAGER_REVIEW_REQUIRED" });
        await entered.promise;
        const nativeReadCount = refreshed.read.mock.calls.length;
        if (race === "revoked actor") f.revoke();
        else if (race === "revoked scope") developer.projectIds.pop();
        else signal.abort();
        release.resolve();
        await denied;
        expect(refreshed.read.mock.calls).toHaveLength(nativeReadCount);
        expect(refreshed.ports.readDeliverable).toHaveBeenCalledOnce();
        expect(refreshed.ports.readReviewEvidence).not.toHaveBeenCalled();
        expect(refreshed.ports.assertInspectionCurrent).not.toHaveBeenCalled();
        expect(refreshed.ports.assertEvidenceCurrent).not.toHaveBeenCalled();
      }
    },
  );
  it("denies qualification when its input signal aborts during actual native refresh", async () => {
    const f = await fixture();
    const entered = executionGate(),
      release = executionGate();
    const controller = new AbortController();
    const refreshed = refreshingExecutionReview(f, {
      duringRead: async (count) => {
        if (count !== 1) return;
        entered.resolve();
        await release.promise;
      },
    });
    const running = refreshed.service.qualifyExecutionReview({
      ...refreshed.input,
      signal: controller.signal,
    });
    const denied = expect(running).rejects.toMatchObject({ code: "MANAGER_REVIEW_REQUIRED" });
    await entered.promise;
    controller.abort();
    release.resolve();
    await denied;
    expect(refreshed.ports.readDeliverable).not.toHaveBeenCalled();
    expect(refreshed.ports.readReviewEvidence).not.toHaveBeenCalled();
  });
  it.each(["observation expiry", "native key", "terminal digest", "output bytes"] as const)(
    "retains strict synchronous final preparation/qualification fences on %s without async recovery",
    async (race) => {
      for (const operation of ["prepare", "qualify"] as const) {
        const f = await fixture();
        let readsAtFinal = -1;
        const refreshed = refreshingExecutionReview(f, {
          finalChange: (stage) => {
            if (stage !== (operation === "prepare" ? "inspection" : "evidence")) return;
            readsAtFinal = refreshed.read.mock.calls.length;
            if (race === "observation expiry") refreshed.expire();
            else changeExecutionVector(f, race);
          },
        });
        const running =
          operation === "prepare"
            ? refreshed.service.prepareExecutionReview(
                f.task,
                "review-attempt",
                refreshed.authority,
                f.context,
              )
            : refreshed.service.qualifyExecutionReview(refreshed.input);
        await expect(running).rejects.toMatchObject({ code: "MANAGER_REVIEW_REQUIRED" });
        expect(readsAtFinal).toBeGreaterThan(0);
        expect(refreshed.read.mock.calls).toHaveLength(readsAtFinal);
      }
    },
  );
  it.each(["prepare", "qualify"] as const)(
    "denies %s when native synchronous final inspection/evidence changes the execution context",
    async (operation) => {
      const f = await fixture();
      const bound = identityBoundExecutionReview(f, {
        finalChange: operation === "prepare" ? "inspection" : "evidence",
      });
      const running =
        operation === "prepare"
          ? bound.service.prepareExecutionReview(
              f.task,
              "review-attempt",
              bound.authority,
              f.context,
            )
          : bound.service.qualifyExecutionReview(bound.input);
      await expect(running).rejects.toMatchObject({ code: "MANAGER_REVIEW_REQUIRED" });
      expect(
        operation === "prepare"
          ? bound.ports.assertInspectionCurrent
          : bound.ports.assertEvidenceCurrent,
      ).toHaveBeenCalled();
    },
  );
  it.each([
    ["prepare", "revoked actor"],
    ["prepare", "changed native terminal"],
    ["qualify", "revoked actor"],
    ["qualify", "changed native terminal"],
  ] as const)(
    "denies %s after %s during original-actor native bytes await",
    async (operation, race) => {
      const f = await fixture();
      const entered = executionGate(),
        release = executionGate();
      let first = true;
      const bound = identityBoundExecutionReview(f, {
        awaitBytes: async () => {
          if (!first) return;
          first = false;
          entered.resolve();
          await release.promise;
        },
      });
      const running =
        operation === "prepare"
          ? bound.service.prepareExecutionReview(
              f.task,
              "review-attempt",
              bound.authority,
              f.context,
            )
          : bound.service.qualifyExecutionReview(bound.input);
      const denied = expect(running).rejects.toMatchObject({ code: "MANAGER_REVIEW_REQUIRED" });
      await entered.promise;
      if (race === "revoked actor") f.revoke();
      else completeCollectedTerminal(f);
      release.resolve();
      await denied;
      expect(bound.ports.readDeliverable).toHaveBeenCalledOnce();
      expect(bound.ports.assertEvidenceCurrent).not.toHaveBeenCalled();
    },
  );
  it.each(["revoked actor", "changed native terminal"] as const)(
    "denies %s before native bytes through the original-actor source callback",
    async (race) => {
      const f = await fixture();
      const bound = identityBoundExecutionReview(f, {
        beforeBytes: () => {
          if (race === "revoked actor") f.revoke();
          else completeCollectedTerminal(f);
        },
      });
      await expect(
        bound.service.prepareExecutionReview(f.task, "review-attempt", bound.authority, f.context),
      ).rejects.toMatchObject({ code: "MANAGER_REVIEW_REQUIRED" });
      expect(bound.ports.readDeliverable).not.toHaveBeenCalled();
    },
  );
  it("keeps legacy native read options and original actor identity unchanged", async () => {
    const f = await fixture(0);
    const bound = identityBoundExecutionReview(f);
    const legacy = createManagerReviewService(bound.ports);
    dispose.push(() => legacy.close());
    const prepared = await legacy.prepareReview(f.task, "legacy-attempt", bound.authority);
    expect(prepared.request).toEqual(
      createManagerReviewRequest(f.task, "legacy-attempt", prepared.inspectionReceipt),
    );
    expect(bound.ports.readDeliverable).toHaveBeenCalled();
    expect(bound.read).not.toHaveBeenCalled();
  });
  it.each([
    ["prepare", "revoked actor"],
    ["prepare", "changed native terminal"],
    ["qualify", "revoked actor"],
    ["qualify", "changed native terminal"],
  ] as const)("denies cold %s after %s during its held native read", async (operation, race) => {
    const f = await fixture();
    const input = executionReviewInput(f);
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let first = true;
    const cold = coldExecutionReview(f, async () => {
      if (!first) return;
      first = false;
      entered.resolve();
      await release.promise;
    });
    const running =
      operation === "prepare"
        ? cold.service.prepareExecutionReview(f.task, "review-attempt", f.authority, f.context)
        : cold.service.qualifyExecutionReview(input);
    const denied = expect(running).rejects.toMatchObject({ code: "MANAGER_REVIEW_REQUIRED" });
    await entered.promise;
    expect(cold.observations).toEqual(["read"]);
    if (race === "revoked actor") f.revoke();
    else completeCollectedTerminal(f);
    release.resolve();
    await denied;
    expect(cold.readDeliverable).not.toHaveBeenCalled();
    expect(cold.readReviewEvidence).not.toHaveBeenCalled();
    if (race === "changed native terminal") expect(cold.fence).toHaveBeenCalled();
  });
  it("qualifies private execution review only through current native ports; clone reviewer, stale generation and source task alias deny", async () => {
    const f = await fixture();
    const nativeGuard = { assertCurrent: () => f.authority.assertCurrent() };
    const ports = {
      readCurrent: async () => structuredClone(f.packet),
      validateExecution: async () => {
        assertManagerAdaptation(f.task.proposal, f.plan!);
        return nativeGuard;
      },
      assertEvidenceCurrent: () => f.authority.assertCurrent(),
    };
    const verifier = createManagerPeerExecutionEvidenceVerifier(ports);
    expect(
      (await verifier.verifySourceReview(f.packet, f.task, f.authority)).producerNativeKeys,
    ).toHaveLength(2);
    const clone = structuredClone(f.packet);
    if (clone.kind === "execution-review")
      clone.reviewerWitness.conversation = { provider: "codex", nativeId: "native-collect" };
    await expect(verifier.verify(clone, f.authority)).rejects.toThrow();
    await expect(verifier.verifySourceReview(f.packet, f.coreTask, f.authority)).rejects.toThrow();
    const stale = structuredClone(f.packet);
    stale.execution.generation = 0;
    await expect(verifier.verify(stale, f.authority)).rejects.toThrow();
    await expect(
      createManagerPeerExecutionEvidenceVerifier({ ...ports, validateExecution: undefined }).verify(
        f.packet,
        f.authority,
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_UNAVAILABLE" });
  });
  it("rechecks source/native generation and final metadata after every actual evidence await", async () => {
    const f = await fixture();
    const final = vi.fn(() => f.authority.assertCurrent());
    const verifier = createManagerPeerExecutionEvidenceVerifier({
      validateExecution: async () => ({ assertCurrent: final }),
      readCurrent: async () => {
        await Promise.resolve();
        f.revoke();
        return f.packet;
      },
      assertEvidenceCurrent: final,
    });
    await expect(verifier.verify(f.packet, f.authority)).rejects.toMatchObject({
      code: "MANAGER_PEER_REVOKED",
    });
    expect(final).toHaveBeenCalled();
  });
});
