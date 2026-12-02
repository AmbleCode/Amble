import type { ManagerIdentity, ManagerProposal, ManagerTask } from "@getpaseo/protocol/manager";
import type { ManagerPeerExecutionRef } from "@getpaseo/protocol/manager-peer-execution-ref";
import {
  ManagerOutcomeAttemptSchema,
  type ManagerOutcomeAttempt,
} from "../execution-outcome/index.js";
import type { ManagerDurablePrincipal } from "../execution-types.js";
import { managerDigest } from "../digest.js";
import { ManagerError } from "../errors.js";
import { ManagerSourceTerminalSchema, type ManagerSourceTerminal } from "./schema.js";

export interface ManagerSourceTerminalValidation {
  manager: ManagerIdentity;
  task: ManagerTask;
  principal: ManagerDurablePrincipal;
  approvedEnvelope: ManagerProposal;
  execution: ManagerPeerExecutionRef;
  outcome: ManagerOutcomeAttempt | null;
}

function assertIdentity(
  receipt: ManagerSourceTerminal,
  input: ManagerSourceTerminalValidation,
): void {
  const { task, manager, approvedEnvelope, principal } = input;
  const { digest, ...approvedBody } = approvedEnvelope;
  if (
    managerDigest([
      receipt.taskId,
      receipt.managerId,
      receipt.managerId,
      receipt.hostId,
      receipt.taskRevisionAfter,
      receipt.principal,
      receipt.execution,
      receipt.proposalRevision,
      receipt.proposalDigest,
      receipt.proposalRevision,
      receipt.proposalDigest,
      receipt.terminal.resultRevision,
    ]) !==
      managerDigest([
        task.id,
        task.managerId,
        manager.id,
        manager.hostId,
        task.revision,
        principal,
        input.execution,
        task.approved?.proposalRevision,
        task.approved?.proposalDigest,
        approvedEnvelope.revision,
        approvedEnvelope.digest,
        task.resultRevision,
      ]) ||
    task.delegated ||
    managerDigest(task.proposal) !== managerDigest(approvedEnvelope) ||
    managerDigest(approvedBody) !== digest
  )
    throw new ManagerError("MANAGER_RESULT_STALE");
}

function assertCompleted(
  receipt: ManagerSourceTerminal,
  input: ManagerSourceTerminalValidation,
): void {
  const terminal = receipt.terminal;
  if (terminal.kind !== "completed") throw new ManagerError("MANAGER_REVIEW_REQUIRED");
  const outcome = input.outcome ? ManagerOutcomeAttemptSchema.parse(input.outcome) : null;
  const actual = outcome
    ? (({ version: _version, state: _state, ...body }) => body)(outcome)
    : null;
  if (
    input.task.state !== "complete" ||
    input.task.review?.status !== "passed" ||
    managerDigest(input.task.review) !== terminal.reviewDigest ||
    outcome?.state !== "completed" ||
    managerDigest(actual) !==
      managerDigest({
        taskId: receipt.taskId,
        principalKey: receipt.principal.principalKey,
        authorityKey: receipt.principal.authorityKey,
        messageId: terminal.outcomeMessageId,
        proposalRevision: receipt.proposalRevision,
        proposalDigest: receipt.proposalDigest,
        resultRevision: terminal.resultRevision,
        reviewDigest: terminal.reviewDigest,
        inspectionDigest: terminal.inspectionDigest,
        witness: terminal.outcomeWitness,
      }) ||
    terminal.outcomeWitness.agentId !== input.manager.agentId ||
    terminal.outcomeWitness.parentId !== input.manager.agentId
  )
    throw new ManagerError("MANAGER_REVIEW_REQUIRED");
}

/** Binds a parsed receipt to actual owner-read metadata. Current grants/native fences remain the caller's responsibility. */
export function assertManagerSourceTerminal(
  value: ManagerSourceTerminal,
  input: ManagerSourceTerminalValidation,
): void {
  const receipt = ManagerSourceTerminalSchema.parse(value);
  assertIdentity(receipt, input);
  const { task } = input;
  if (receipt.terminal.kind === "cancelled") {
    if (
      task.state !== "cancelled" ||
      receipt.terminal.lastReviewDigest !== (task.review ? managerDigest(task.review) : undefined)
    )
      throw new ManagerError("MANAGER_RESULT_STALE");
    return;
  }
  assertCompleted(receipt, input);
}
