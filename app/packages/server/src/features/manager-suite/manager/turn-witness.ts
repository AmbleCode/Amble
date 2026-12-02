import { createHash } from "node:crypto";
import type { AgentTimelineRow } from "../../../server/agent/agent-timeline-store-types.js";
import type { QueuedTask, QueuedTaskBatch } from "../../../server/agent/multitask-team/index.js";
import type { ConversationBinding } from "./store.js";
import {
  ManagerExecutionWitnessSchema,
  type ManagerExecutionWitness,
  ManagerExecutionFailureReceiptSchema,
  type ManagerExecutionFailureReceipt,
} from "./native-evidence/index.js";
import { ManagerError } from "./errors.js";

function digest(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Only a real started turn's matching failed terminal and exact committed user dispatch qualify. */
export function createManagerFailedTurnReceipt(
  input: Parameters<typeof createManagerTurnWitness>[0],
): ManagerExecutionFailureReceipt {
  if (input.turnId !== input.terminalTurnId || input.task.messageId !== input.messageId)
    throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  const users = input.committed.rows.filter(
    (row) => row.item.type === "user_message" && row.item.clientMessageId === input.messageId,
  );
  const user = users[0];
  if (
    users.length !== 1 ||
    user.turnId !== input.turnId ||
    user.item.type !== "user_message" ||
    user.item.text !== input.prompt
  )
    throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  return ManagerExecutionFailureReceiptSchema.parse({
    parentId: input.batch.parentId,
    requestId: input.batch.requestId,
    queueTaskId: input.task.id,
    agentId: input.task.agentId,
    hostId: input.hostId,
    messageId: input.messageId,
    conversation: input.conversation,
    turnId: input.turnId,
    terminal: { turnId: input.terminalTurnId, status: "failed", category: "native_turn_failed" },
    user: {
      epoch: input.committed.epoch,
      sequence: user.seq,
      itemId: `${input.committed.epoch}:${user.seq}`,
      textDigest: digest(user.item.text),
    },
    objectiveDigest: digest(input.task.objective),
    promptDigest: digest(input.prompt),
    failedAt: new Date().toISOString(),
  });
}

/** A real correlated terminal and exact committed user/assistant rows are mandatory. */
export function createManagerTurnWitness(input: {
  batch: QueuedTaskBatch;
  task: QueuedTask;
  hostId: string;
  messageId: string;
  turnId: string;
  terminalTurnId: string;
  prompt: string;
  conversation: ConversationBinding;
  committed: { epoch: string; rows: AgentTimelineRow[] };
}): ManagerExecutionWitness {
  if (input.turnId !== input.terminalTurnId || input.task.messageId !== input.messageId)
    throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  const users = input.committed.rows.filter(
    (row) => row.item.type === "user_message" && row.item.clientMessageId === input.messageId,
  );
  const user = users[0];
  const assistant = input.committed.rows.findLast(
    (row) =>
      row.item.type === "assistant_message" &&
      row.turnId === input.turnId &&
      row.seq > (user?.seq ?? Infinity),
  );
  if (
    users.length !== 1 ||
    user.turnId !== input.turnId ||
    user.item.type !== "user_message" ||
    user.item.text !== input.prompt ||
    !assistant ||
    assistant.item.type !== "assistant_message"
  )
    throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
  const stamp = (row: AgentTimelineRow, text: string) => ({
    epoch: input.committed.epoch,
    sequence: row.seq,
    itemId: `${input.committed.epoch}:${row.seq}`,
    textDigest: digest(text),
  });
  return ManagerExecutionWitnessSchema.parse({
    parentId: input.batch.parentId,
    requestId: input.batch.requestId,
    queueTaskId: input.task.id,
    agentId: input.task.agentId,
    hostId: input.hostId,
    messageId: input.messageId,
    conversation: input.conversation,
    turnId: input.turnId,
    terminal: { turnId: input.terminalTurnId, status: "completed" },
    user: stamp(user, user.item.text),
    assistant: { ...stamp(assistant, assistant.item.text), text: assistant.item.text },
    objectiveDigest: digest(input.task.objective),
    promptDigest: digest(input.prompt),
    completedAt: new Date().toISOString(),
  });
}
