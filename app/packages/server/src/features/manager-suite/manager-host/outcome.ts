import { createHash } from "node:crypto";
import { z } from "zod";
import type { ManagerTask, ManagerReview, ManagerIdentity } from "@getpaseo/protocol/manager";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import {
  ManagerError,
  managerDigest,
  managerConversationBinding,
  type ManagerAuthority,
  type ManagerExecutionWitness,
} from "../manager/index.js";
import type { ManagerReviewInspectionReceipt } from "../manager-review/index.js";
import type { createManagerHostRuntime } from "./runtime.js";

const digest = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
interface ActiveOutcome {
  messageId: string;
  principalId: string | undefined;
  principalKey: string;
  conversation: ReturnType<typeof managerConversationBinding>;
  turnId?: string;
  assertCurrent(): void;
}

function matchesAcceptedOutcome(
  agent: NonNullable<ReturnType<AgentManager["getAgent"]>>,
  active: ActiveOutcome,
): boolean {
  return Boolean(
    agent.activeForegroundTurnId &&
    agent.restartRecovery?.turnId === agent.activeForegroundTurnId &&
    agent.restartRecovery.clientMessageId === active.messageId &&
    agent.restartRecovery.principalId === active.principalId &&
    (active.turnId === undefined || active.turnId === agent.activeForegroundTurnId) &&
    agent.config?.managerCoordinator === true &&
    agent.managerContext?.state === "ready" &&
    active.conversation &&
    managerDigest(managerConversationBinding(agent.persistence)) ===
      managerDigest(active.conversation),
  );
}
type TimelineSnapshot = Awaited<ReturnType<AgentManager["fetchTimeline"]>>;

/** The canonical history still holds the exact prompt and answer the witness named. */
function witnessRowsMatch(
  canonical: TimelineSnapshot | null,
  witness: ManagerExecutionWitness,
): boolean {
  if (!canonical || canonical.epoch !== witness.user.epoch) return false;
  const user = canonical.rows.find((row) => row.seqEnd === witness.user.sequence);
  const assistant = canonical.rows.find((row) => row.seqEnd === witness.assistant.sequence);
  return Boolean(
    assistant?.item.type === "assistant_message" &&
    user?.item.type === "user_message" &&
    user.item.clientMessageId === witness.messageId &&
    digest(user.item.text) === witness.user.textDigest &&
    digest(assistant.item.text) === witness.assistant.textDigest,
  );
}

/** The verdict is about this task, proposal, result, review and inspection, and passes. */
function verdictMatches(
  verdict: z.infer<typeof Verdict>,
  task: ManagerTask,
  review: ManagerReview,
  receipt: ManagerReviewInspectionReceipt,
): boolean {
  return (
    verdict.taskId === task.id &&
    verdict.proposalDigest === task.proposal.digest &&
    verdict.resultRevision === task.resultRevision &&
    verdict.reviewDigest === managerDigest(review) &&
    verdict.inspectionDigest === receipt.inspectionDigest &&
    verdict.meetsOutcome
  );
}

const Verdict = z
  .object({
    taskId: z.string(),
    proposalDigest: z.string(),
    resultRevision: z.number().int(),
    reviewDigest: z.string(),
    inspectionDigest: z.string(),
    meetsOutcome: z.boolean(),
    summary: z.string().max(2000),
  })
  .strict();

function outcomeWitness(input: {
  identity: ManagerIdentity;
  messageId: string;
  turnId: string;
  prompt: string;
  canonical: Awaited<ReturnType<AgentManager["readCommittedTimeline"]>>;
  conversation: ReturnType<typeof managerConversationBinding>;
}): ManagerExecutionWitness {
  const { identity, messageId, turnId, prompt, canonical, conversation } = input;
  const users = canonical.rows.filter(
    (row) =>
      row.turnId === turnId &&
      row.item.type === "user_message" &&
      row.item.clientMessageId === messageId,
  );
  const user = users[0];
  const assistant = canonical.rows.findLast(
    (row) => row.turnId === turnId && row.item.type === "assistant_message",
  );
  if (
    !conversation ||
    users.length !== 1 ||
    user?.item.type !== "user_message" ||
    user.item.text !== prompt ||
    assistant?.item.type !== "assistant_message" ||
    assistant.seq <= user.seq
  )
    throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  const stamp = (row: typeof user, text: string) => ({
    epoch: canonical.epoch,
    sequence: row.seq,
    itemId: `${canonical.epoch}:${row.seq}`,
    textDigest: digest(text),
  });
  // The outcome correlation is host-issued; these IDs are not a second queue graph.
  return {
    parentId: identity.agentId,
    requestId: messageId,
    queueTaskId: messageId,
    agentId: identity.agentId,
    hostId: identity.hostId,
    messageId,
    conversation,
    turnId,
    terminal: { turnId, status: "completed" },
    user: stamp(user, user.item.text),
    assistant: { ...stamp(assistant, assistant.item.text), text: assistant.item.text },
    objectiveDigest: digest(prompt),
    promptDigest: digest(prompt),
    completedAt: new Date().toISOString(),
  };
}

/** A real Manager turn checks the requested outcome after independent stored-content review. */
export function createManagerOutcomeCheck(ports: {
  runtime(): ReturnType<typeof createManagerHostRuntime>;
  agents: AgentManager;
  assertExecutionAllowed(authority: ManagerAuthority): void;
  assertInspectionCurrent(
    task: ManagerTask,
    receipt: ManagerReviewInspectionReceipt,
    authority: ManagerAuthority,
  ): void;
}) {
  const running = new Map<string, ActiveOutcome>();
  const clearRunning = (agentId: string, active: ActiveOutcome) => {
    if (running.get(agentId) === active) running.delete(agentId);
  };
  const assertWitness = async (
    task: ManagerTask,
    review: ManagerReview,
    receipt: ManagerReviewInspectionReceipt,
    witness: ManagerExecutionWitness,
    authority: ManagerAuthority,
  ): Promise<void> => {
    authority.assertCurrent();
    const { identity } = ports
      .runtime()
      .store.requireManager(task.managerId, authority.principalKey);
    const actual = ports.agents.getAgent(identity.agentId);
    const known = [actual?.persistence, ...(actual?.managerContext?.predecessors ?? [])].some(
      (handle) =>
        managerDigest(managerConversationBinding(handle)) === managerDigest(witness.conversation),
    );
    if (!known) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    // Fence: the head is read synchronously so nothing can commit between check and act.
    // Queued read: settle first, then read, so no publication can overtake an earlier write.
    await ports.agents.awaitTimelineSettled(identity.agentId);
    const canonical = await ports.agents
      .fetchTimeline(identity.agentId, { limit: 0 })
      .catch(() => null);
    if (!witnessRowsMatch(canonical, witness)) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const verdict = Verdict.parse(JSON.parse(witness.assistant.text));
    if (!verdictMatches(verdict, task, review, receipt))
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
  };
  const check = async (
    task: ManagerTask,
    review: ManagerReview,
    receipt: ManagerReviewInspectionReceipt,
    authority: ManagerAuthority,
  ) => {
    const runtime = ports.runtime();
    const { identity } = runtime.store.requireManager(task.managerId, authority.principalKey);
    const reviewDigest = managerDigest(review);
    const messageId = `manager:${managerDigest([task.id, task.proposal.digest, task.resultRevision, reviewDigest, receipt.inspectionDigest, "outcome"])}`;
    const reservation = {
      taskId: task.id,
      messageId,
      principalKey: authority.principalKey,
      authorityKey: authority.durablePrincipal!.authorityKey,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
      resultRevision: task.resultRevision,
      reviewDigest,
      inspectionDigest: receipt.inspectionDigest,
    };
    const assertCurrent = () => {
      authority.assertCurrent();
      authority.assertScope(identity.scope);
      ports.assertExecutionAllowed(authority);
      const stored = runtime.store.getTask(task.id, authority.principalKey);
      if (
        !stored ||
        ["complete", "cancelled", "failed", "uncertain"].includes(stored.task.state) ||
        stored.task.proposal.digest !== task.proposal.digest ||
        stored.task.resultRevision !== task.resultRevision ||
        managerDigest(stored.task.review) !== reviewDigest
      )
        throw new ManagerError("MANAGER_RESULT_STALE");
      for (const record of runtime.store.execution.list(task.id)) {
        if (record.runningDeadline !== undefined && Date.now() >= record.runningDeadline)
          throw new ManagerError("MANAGER_ACCESS_DENIED");
      }
    };
    assertCurrent();
    const attempt = runtime.store.execution.reserveOutcomeAttempt(reservation);
    if (attempt.state === "completed" && attempt.witness) {
      await ports.agents.readCommittedTimeline(identity.agentId);
      assertCurrent();
      await assertWitness(task, review, receipt, attempt.witness, authority);
      return;
    }
    if (attempt.state !== "reserved") throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    if (ports.agents.hasInFlightRun(identity.agentId))
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    await ports.agents.setManagerCoordinatorRole(
      identity.agentId,
      true,
      {
        assertCurrent,
        recheck: async () => {
          assertCurrent();
        },
      },
      managerDigest([
        authority.durablePrincipal?.authorityKey,
        task.id,
        task.proposal.digest,
        task.resultRevision,
        reviewDigest,
        receipt.inspectionDigest,
      ]),
    );
    assertCurrent();
    const prompt = [
      "Check whether this reviewed result satisfies the user's approved outcome. Use only the actual stored-content inspection below. Do not call tools or dispatch work.",
      "Respect its limitations: no recalculation, OCR, or layout checks are proved. Incomplete evidence cannot justify meetsOutcome=true.",
      "Reply with exactly one JSON object matching the provided identity fields, meetsOutcome:boolean and summary:string (at most 2000 characters).",
      JSON.stringify({
        taskId: task.id,
        proposalDigest: task.proposal.digest,
        resultRevision: task.resultRevision,
        reviewDigest,
        inspectionDigest: receipt.inspectionDigest,
        outcome: task.outcome,
        criteria: task.proposal.reviewer.criteria,
        review,
        inspection: receipt,
        sources: task.proposal.sourceEvidence,
        exampleResponse: {
          taskId: task.id,
          proposalDigest: task.proposal.digest,
          resultRevision: task.resultRevision,
          reviewDigest,
          inspectionDigest: receipt.inspectionDigest,
          meetsOutcome: false,
          summary: "",
        },
      }),
    ].join("\n\n");
    runtime.store.execution.beginOutcomeAttempt(messageId, authority.principalKey);
    const active = {
      messageId,
      principalId: authority.durablePrincipal?.principalId,
      principalKey: authority.principalKey,
      conversation: managerConversationBinding(
        ports.agents.getAgent(identity.agentId)?.persistence,
      ),
      turnId: undefined as string | undefined,
      assertCurrent: () => {
        assertCurrent();
        ports.assertInspectionCurrent(task, receipt, authority);
      },
    };
    running.set(identity.agentId, active);
    let turnId: string | undefined;
    let completed = false;
    try {
      for await (const event of ports.agents.streamAgent(identity.agentId, prompt, {
        clientMessageId: messageId,
        taskMode: "manager",
        restartPrincipalId: authority.durablePrincipal?.principalId,
        isRestartRecovery: true,
        assertCanRun: assertCurrent,
        assertAdmissionCurrent: async () => {
          await authority.recheck();
          assertCurrent();
        },
      })) {
        assertCurrent();
        if (event.type === "turn_started") {
          turnId = event.turnId;
          active.turnId = turnId;
        }
        if (event.type === "turn_completed" && event.turnId === turnId) {
          completed = true;
          clearRunning(identity.agentId, active);
        }
        if (event.type === "turn_failed" || event.type === "turn_canceled")
          throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      }
      if (!turnId || !completed) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      const canonical = await ports.agents.readCommittedTimeline(identity.agentId);
      assertCurrent();
      const witness = outcomeWitness({
        identity,
        messageId,
        turnId,
        prompt,
        canonical,
        conversation: managerConversationBinding(
          ports.agents.getAgent(identity.agentId)?.persistence,
        ),
      });
      runtime.store.execution.recordOutcomeWitness({ ...reservation, witness });
      await assertWitness(task, review, receipt, witness, authority);
    } catch (error) {
      runtime.store.execution.markOutcomeUncertain(messageId, authority.principalKey);
      throw error;
    } finally {
      clearRunning(identity.agentId, active);
    }
  };
  return {
    check,
    shouldPreserveRunOnCreatorRevocation(agentId: string, revokedPrincipalId: string): boolean {
      const active = running.get(agentId);
      const agent = ports.agents.getAgent(agentId);
      if (
        !active ||
        !agent ||
        active.principalId === revokedPrincipalId ||
        agent.owner?.kind !== "device" ||
        agent.owner.principalId !== revokedPrincipalId ||
        !matchesAcceptedOutcome(agent, active)
      )
        return false;
      try {
        const attempt = ports
          .runtime()
          .store.execution.getOutcomeWitness(active.messageId, active.principalKey);
        if (attempt?.state !== "dispatching") return false;
        active.assertCurrent();
        return true;
      } catch {
        return false;
      }
    },
    async assertCurrent(
      task: ManagerTask,
      review: ManagerReview,
      receipt: ManagerReviewInspectionReceipt,
      authority: ManagerAuthority,
    ): Promise<void> {
      const messageId = `manager:${managerDigest([task.id, task.proposal.digest, task.resultRevision, managerDigest(review), receipt.inspectionDigest, "outcome"])}`;
      const attempt = ports
        .runtime()
        .store.execution.getOutcomeWitness(messageId, authority.principalKey);
      if (attempt?.state !== "completed" || !attempt.witness)
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      await assertWitness(task, review, receipt, attempt.witness, authority);
    },
  };
}
