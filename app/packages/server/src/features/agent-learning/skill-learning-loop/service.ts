import {
  EMPTY_POLICY,
  PolicySchema,
  ReviewSchema,
  fail,
  type AgentLearningTask,
  type CanonicalSnapshot,
  type DisclosureAdmission,
  type EvidenceRef,
  type EvidenceSnapshot,
  type LearningAccess,
  type LearningLoopPorts,
  type LearningModel,
  type LearningPolicy,
  type ProposalReceipt,
} from "./contracts.js";
import {
  admitDistillation,
  LEARNING_INSTRUCTIONS,
  assertPlainOutput,
  evidenceDigest,
  redactSource,
} from "./safety.js";

export async function assertAccess(access: LearningAccess, write = false): Promise<void> {
  if (access.signal?.aborted) fail("CANCELLED");
  if (!access.current() || !(await access.authorize(write)) || !access.current()) fail("DENIED");
  if (access.signal?.aborted) fail("CANCELLED");
}
export async function assertSnapshot<T>(
  access: LearningAccess,
  snapshot: CanonicalSnapshot<T> | EvidenceSnapshot,
): Promise<void> {
  await assertAccess(access);
  if (!(await snapshot.current())) fail("STALE");
  await assertAccess(access);
}
export function assertOwner(access: LearningAccess): void {
  if (access.actor !== "owner") fail("DENIED");
}
export async function readPolicy(
  ports: LearningLoopPorts,
  access: LearningAccess,
): Promise<LearningPolicy> {
  await assertAccess(access);
  const raw = await ports.readPolicy(access);
  await assertAccess(access);
  const parsed = PolicySchema.safeParse(raw ?? EMPTY_POLICY);
  if (!parsed.success) fail("UNAVAILABLE");
  return parsed.data;
}
export function sourceEvidence(snapshot: EvidenceSnapshot): EvidenceRef[] {
  return snapshot.documents.map((document) => ({
    kind: "source-revision",
    ref: JSON.stringify([document.ref, document.revision]),
  }));
}
export async function runLearner(options: {
  ports: LearningLoopPorts;
  access: LearningAccess;
  purpose: AgentLearningTask["purpose"];
  learner: LearningModel;
  consentId: string;
  snapshot: EvidenceSnapshot;
  focus: string;
  disclosure: DisclosureAdmission["disclosure"];
  instructions: string;
}): Promise<{ output: unknown; assertConsent(): Promise<void> }> {
  const { ports, access, purpose, learner, snapshot } = options;
  await assertSnapshot(access, snapshot);
  if (!(await ports.validateLearner(access, learner, purpose))) fail("DENIED");
  await assertSnapshot(access, snapshot);
  if (learner.agentId === access.agentId) fail("DENIED");
  if (!snapshot.documents.length || snapshot.documents.length > 32) fail("LIMIT");
  const documents = snapshot.documents.map((document) => {
    const { ref, revision, text } = document;
    if (!ref || !revision || ref.length > 2000 || revision.length > 200 || text.length > 96000)
      fail("LIMIT");
    assertPlainOutput(ref, ports.scanContent(ref));
    assertPlainOutput(revision, ports.scanContent(revision));
    return {
      ref,
      revision,
      text: redactSource(text, ports.scanContent(text, { source: purpose })),
    };
  });
  const focus = redactSource(options.focus, ports.scanContent(options.focus));
  const data = { untrusted: true as const, focus, documents };
  // Conservative byte bound reserves output/headroom. The canonical delegate must
  // additionally enforce the exact provider token budget before and during execution.
  const inputBytes =
    Buffer.byteLength(JSON.stringify(data)) + Buffer.byteLength(options.instructions);
  if (inputBytes > 96000 || inputBytes + 512 > learner.tokenBudget) fail("LIMIT");
  const admission: DisclosureAdmission = {
    consentId: options.consentId,
    purpose,
    learner,
    disclosure: options.disclosure,
    evidence: sourceEvidence(snapshot),
    digest: evidenceDigest(documents, focus),
  };
  const assertConsent = async () => {
    await assertSnapshot(access, snapshot);
    if (!(await ports.validateLearner(access, learner, purpose))) fail("DENIED");
    await ports.assertDisclosureConsent(access, admission);
    await assertSnapshot(access, snapshot);
  };
  await assertConsent();
  const result = await ports.delegate(access, {
    purpose,
    learner,
    instructions: options.instructions,
    data,
    signal: access.signal,
  });
  await assertConsent();
  return { output: result, assertConsent };
}

/** Proposal producer only. Existing source, inference, approval, Memory and schedule owners are injected. */
export class SkillLearningLoopService {
  constructor(private readonly ports: LearningLoopPorts) {}

  async configure(access: LearningAccess, input: unknown): Promise<LearningPolicy> {
    await assertAccess(access, true);
    assertOwner(access);
    const parsed = PolicySchema.safeParse(input);
    if (!parsed.success) fail("INVALID");
    const previous = await readPolicy(this.ports, access);
    if (previous.revision !== parsed.data.revision) fail("STALE");
    if (parsed.data.curator) {
      const schedule = await this.ports.readSchedule(access, parsed.data.curator.scheduleId);
      await assertAccess(access, true);
      if (
        !schedule ||
        schedule.id !== parsed.data.curator.scheduleId ||
        schedule.projectId !== access.projectId ||
        schedule.purpose !== "skill-curator" ||
        !schedule.enabled
      )
        fail("DENIED");
    }
    const next = { ...parsed.data, revision: previous.revision + 1 };
    await assertAccess(access, true);
    await this.ports.savePolicy(access, next, previous.revision);
    await assertAccess(access);
    return next;
  }

  async learn(access: LearningAccess, input: unknown): Promise<ProposalReceipt[]> {
    return this.review(access, input, "learn", false);
  }
  async refine(access: LearningAccess, input: unknown): Promise<ProposalReceipt[]> {
    return this.review(access, input, "refine", false);
  }
  /** Called by an admitted canonical turn-completion owner. No observer, timer or provider is started here. */
  async autoRefine(access: LearningAccess, input: unknown): Promise<ProposalReceipt[]> {
    return this.review(access, input, "refine", true);
  }

  private async review(
    access: LearningAccess,
    input: unknown,
    purpose: "learn" | "refine",
    automatic: boolean,
  ): Promise<ProposalReceipt[]> {
    await assertAccess(access);
    const parsed = ReviewSchema.safeParse(input);
    if (!parsed.success) fail("INVALID");
    const request = parsed.data;
    if (purpose === "refine" && request.source.kind !== "conversation") fail("INVALID");
    const policy = await readPolicy(this.ports, access);
    if (automatic && !policy.autoRefine) fail("DENIED");
    const snapshot = await this.ports.readEvidence(access, request.source);
    const ensureCurrent = async () => {
      await assertSnapshot(access, snapshot);
      if (automatic) {
        const current = await readPolicy(this.ports, access);
        if (!current.autoRefine || current.revision !== policy.revision) fail("DENIED");
      }
    };
    await ensureCurrent();
    const review = await runLearner({
      ports: this.ports,
      access,
      purpose,
      learner: request.learner,
      consentId: request.consentId,
      snapshot,
      focus: request.focus,
      disclosure: request.source.kind === "conversation" ? "transcript" : "selected-source",
      instructions: LEARNING_INSTRUCTIONS,
    });
    await ensureCurrent();
    // Validate the whole result before the first queue write. No source/model can ask for user scope.
    const evidence = sourceEvidence(snapshot);
    const largeSource =
      snapshot.documents.reduce((sum, row) => sum + Buffer.byteLength(row.text), 0) > 24000;
    const distilled = admitDistillation(review.output, {
      largeSource,
      purpose,
      scanContent: this.ports.scanContent,
    });
    const receipts: ProposalReceipt[] = [];
    for (const skill of distilled.skills) {
      await review.assertConsent();
      await ensureCurrent();
      await assertAccess(access, true);
      const receipt = await this.ports.submitSkillProposal({
        action: "create",
        ...skill,
        scope: "project",
        origin: purpose,
        evidence,
        proposedBy: { agentId: request.learner.agentId, projectId: access.projectId },
      });
      receipts.push(receipt);
      await ensureCurrent();
    }
    for (const memory of distilled.memories) {
      await review.assertConsent();
      await ensureCurrent();
      await assertAccess(access, true);
      receipts.push(
        await this.ports.submitMemoryProposal({ op: "add", ...memory, scope: "project", evidence }),
      );
      await ensureCurrent();
    }
    return receipts;
  }
}
