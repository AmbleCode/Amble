import { createHash } from "node:crypto";
import type { ManagerProposalStep } from "@getpaseo/protocol/manager";
import { managerProducerQueueTaskId } from "../manager/native-evidence/index.js";
import { managerNativeConversationKey } from "../manager-review/index.js";
import { managerPeerDigest, ManagerPeerError } from "../manager-peer/index.js";
import { managerPeerExecutionRef, type ManagerPeerExecutionIdentity } from "./ref.js";
import { ManagerPeerTerminalSchema, type ManagerPeerTerminal } from "./schema.js";

export const managerPeerTextDigest = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");
export function managerPeerEffectiveSteps(
  identity: ManagerPeerExecutionIdentity,
): ManagerProposalStep[] {
  managerPeerExecutionRef(identity);
  const steps = identity.plan?.steps ?? identity.proposal.steps;
  const original = identity.proposal.steps.map((step) => step.id);
  if (
    steps.length !== original.length ||
    new Set(steps.map((step) => step.id)).size !== steps.length ||
    steps.some((step) => !original.includes(step.id))
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  return steps;
}

/** Validates a typed native receipt. Current owner/core/projection admission is a required separate port. */
export function assertManagerPeerTerminal(
  value: ManagerPeerTerminal,
  identity: ManagerPeerExecutionIdentity,
): void {
  const entry = ManagerPeerTerminalSchema.parse(value);
  const step = managerPeerEffectiveSteps(identity).find(
    (candidate) => candidate.id === entry.stepId,
  );
  const native =
    entry.terminal.kind === "completed" ? entry.terminal.witness : entry.terminal.receipt;
  if (
    !step ||
    managerPeerDigest(entry.execution) !== managerPeerDigest(managerPeerExecutionRef(identity)) ||
    entry.owner.executionGeneration !== identity.generation ||
    native.queueTaskId !==
      managerProducerQueueTaskId(
        entry.owner.coreTaskId,
        entry.owner.proposalRevision,
        step.id,
        identity.generation,
      ) ||
    native.objectiveDigest !== managerPeerTextDigest(step.objective)
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  assertNativePlacement(entry, step!);
  if (entry.terminal.kind === "completed") {
    const witness = entry.terminal.witness;
    if (
      witness.terminal.status !== "completed" ||
      witness.assistant.epoch !== witness.user.epoch ||
      witness.assistant.sequence <= witness.user.sequence ||
      witness.assistant.itemId !== `${witness.assistant.epoch}:${witness.assistant.sequence}` ||
      witness.assistant.textDigest !== managerPeerTextDigest(witness.assistant.text)
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  } else if (
    entry.terminal.receipt.terminal.status !== "failed" ||
    entry.terminal.receipt.terminal.category !== "native_turn_failed"
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
}

function assertNativePlacement(entry: ManagerPeerTerminal, step: ManagerProposalStep): void {
  const native =
    entry.terminal.kind === "completed" ? entry.terminal.witness : entry.terminal.receipt;
  const placement = entry.placement;
  if (
    placement.hostId !== step.hostId ||
    placement.projectId !== step.projectId ||
    placement.workspaceId !== step.workspaceId ||
    native.hostId !== placement.hostId ||
    native.agentId !== placement.agentId ||
    native.conversation.provider !== step.resource.provider ||
    native.parentId !== placement.parentAgentId ||
    native.user.textDigest !== native.promptDigest ||
    native.user.itemId !== `${native.user.epoch}:${native.user.sequence}` ||
    native.turnId !== native.terminal.turnId
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
}

export function managerPeerTerminalNativeKey(entry: ManagerPeerTerminal): string {
  const native =
    entry.terminal.kind === "completed" ? entry.terminal.witness : entry.terminal.receipt;
  const key = managerNativeConversationKey({
    placement: entry.placement,
    availability: "available",
    conversation: native.conversation,
  });
  if (!key) throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  return key;
}

export function assertManagerPeerTerminalSet(
  entries: ManagerPeerTerminal[],
  identity: ManagerPeerExecutionIdentity,
  expectedIds: string[],
): void {
  const ids = entries.map((entry) => entry.stepId);
  if (
    ids.length !== expectedIds.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !expectedIds.includes(id))
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  const dispatches = new Set<string>();
  for (const entry of entries) {
    assertManagerPeerTerminal(entry, identity);
    const native =
      entry.terminal.kind === "completed" ? entry.terminal.witness : entry.terminal.receipt;
    const key = managerPeerDigest([entry.placement.hostId, native.queueTaskId, native.messageId]);
    if (dispatches.has(key)) throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    dispatches.add(key);
  }
}
