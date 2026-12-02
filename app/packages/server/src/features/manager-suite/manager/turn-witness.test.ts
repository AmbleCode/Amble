import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import {
  createManagerTurnWitness,
  createManagerFailedTurnReceipt,
  ManagerExecutionFailureReceiptSchema,
  ManagerExecutionWitnessSchema,
} from "./native-evidence/index.js";
import { queuedTaskPrompt } from "../../../server/agent/multitask-team/task-queue-service.js";
import type { QueuedTaskBatch } from "../../../server/agent/multitask-team/index.js";
import type { AgentTimelineRow } from "../../../server/agent/agent-timeline-store-types.js";

function fixture() {
  const task = {
    id: "manager:queue-task",
    agentId: "reviewer",
    objective: "Read the actual approved output excerpts and return JSON.",
    expectedOutputs: [],
    completionCriteria: ["Independent evidence"],
    dependsOn: [],
    onDependencyFailure: "block" as const,
    phase: "running" as const,
    attempts: 1,
    availableAt: 0,
    messageId: "message",
    notifyOnFinish: false,
  };
  const batch: QueuedTaskBatch = {
    version: 1,
    id: "batch",
    parentId: "parent",
    requestId: "request",
    authorityKey: "grant",
    digest: "graph",
    revision: 3,
    createdAt: 0,
    updatedAt: 0,
    tasks: [task],
  };
  const prompt = queuedTaskPrompt(batch, task);
  const rows: AgentTimelineRow[] = [
    {
      seq: 1,
      timestamp: new Date().toISOString(),
      turnId: "actual-turn",
      item: { type: "user_message", clientMessageId: "message", text: prompt },
    },
    {
      seq: 2,
      timestamp: new Date().toISOString(),
      turnId: "borrowed-turn",
      item: { type: "assistant_message", text: "passed" },
    },
    {
      seq: 3,
      timestamp: new Date().toISOString(),
      turnId: "actual-turn",
      item: { type: "assistant_message", text: '{"verdict":"needs_rework"}' },
    },
  ];
  return {
    batch,
    task,
    hostId: "host",
    messageId: "message",
    turnId: "actual-turn",
    terminalTurnId: "actual-turn",
    prompt,
    conversation: { provider: "claude", nativeId: "native-reviewer" },
    committed: { epoch: "epoch", rows },
  };
}
test("receipt binds exact committed dispatch, native turn and canonical assistant bytes", () => {
  const f = fixture();
  const witness = createManagerTurnWitness(f);
  expect(witness.user.itemId).toBe("epoch:1");
  expect(witness.assistant.itemId).toBe("epoch:3");
  expect(witness.assistant.text).toContain("needs_rework");
  expect(witness.user.textDigest).toBe(createHash("sha256").update(f.prompt).digest("hex"));
  expect(witness.objectiveDigest).toBe(createHash("sha256").update(f.task.objective).digest("hex"));
  expect(witness.promptDigest).toBe(witness.user.textDigest);
});
test.each(["terminal", "user-turn", "message", "text", "missing-assistant", "duplicate-user"])(
  "rejects %s borrowed or incomplete receipt",
  (denial) => {
    const f = fixture();
    if (denial === "terminal") f.terminalTurnId = "other";
    if (denial === "user-turn") f.committed.rows[0].turnId = "other";
    if (denial === "message") f.messageId = "other";
    if (denial === "text" && f.committed.rows[0].item.type === "user_message")
      f.committed.rows[0].item.text = "Unapproved objective";
    if (denial === "missing-assistant") f.committed.rows = f.committed.rows.slice(0, 2);
    if (denial === "duplicate-user") f.committed.rows.push({ ...f.committed.rows[0], seq: 4 });
    expect(() => createManagerTurnWitness(f)).toThrow("MANAGER_EXECUTION_UNCERTAIN");
  },
);

test("separate native failed receipt binds exact committed user without inventing assistant or disclosing provider error", () => {
  const f = fixture();
  f.committed.rows = f.committed.rows.slice(0, 1);
  const receipt = createManagerFailedTurnReceipt(f);
  expect(receipt.terminal).toEqual({
    turnId: "actual-turn",
    status: "failed",
    category: "native_turn_failed",
  });
  expect(receipt.user.itemId).toBe("epoch:1");
  expect(receipt.promptDigest).toBe(receipt.user.textDigest);
  expect(receipt.objectiveDigest).toBe(createHash("sha256").update(f.task.objective).digest("hex"));
  expect("assistant" in receipt).toBe(false);
  expect(ManagerExecutionWitnessSchema.safeParse(receipt).success).toBe(false);
  expect(
    ManagerExecutionFailureReceiptSchema.safeParse({ ...receipt, error: "Private provider text" })
      .success,
  ).toBe(false);
  expect(
    ManagerExecutionFailureReceiptSchema.safeParse({
      ...receipt,
      terminal: { ...receipt.terminal, status: "canceled" },
    }).success,
  ).toBe(false);
});

test.each([
  "missing-start",
  "terminal",
  "user-turn",
  "message",
  "text",
  "duplicate-user",
  "missing-native",
])("failed receipt rejects %s without a successful or fabricated terminal", (denial) => {
  const f = fixture();
  f.committed.rows = f.committed.rows.slice(0, 1);
  if (denial === "missing-start") f.turnId = "";
  if (denial === "terminal") f.terminalTurnId = "other";
  if (denial === "user-turn") f.committed.rows[0].turnId = "other";
  if (denial === "message") f.messageId = "other";
  if (denial === "text" && f.committed.rows[0].item.type === "user_message")
    f.committed.rows[0].item.text = "Other dispatch";
  if (denial === "duplicate-user") f.committed.rows.push({ ...f.committed.rows[0], seq: 4 });
  if (denial === "missing-native") f.conversation.nativeId = "";
  expect(() => createManagerFailedTurnReceipt(f)).toThrow();
});
