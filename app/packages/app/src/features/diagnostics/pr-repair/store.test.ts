import { beforeEach, expect, it } from "vitest";
import { EMPTY_REPAIR_DRAFT, reserveFeedback, settleFeedback, useRepairStore } from "./store";
import { assignedItem, repairContext } from "./fixtures";
import { repairScopeKey } from "./model";

beforeEach(() => useRepairStore.setState({ scopes: {} }));

it("keeps optional work off by default and preserves selection/provider target across destinations", () => {
  expect(EMPTY_REPAIR_DRAFT.toolsEnabled).toBe(false);
  const key = repairScopeKey(repairContext().scope);
  useRepairStore
    .getState()
    .edit(key, (draft) => ({ ...draft, agentId: "agent", selected: ["one"] }));
  expect(useRepairStore.getState().scopes[key]).toMatchObject({
    agentId: "agent",
    selected: ["one"],
    toolsEnabled: false,
  });
  expect(
    useRepairStore.getState().scopes[
      repairScopeKey({ ...repairContext().scope, workspaceId: "other" })
    ],
  ).toBeUndefined();
});
it("retains acknowledged receipts in their original scope and does not change a newer attempt", () => {
  const item = assignedItem(),
    original = item.attempts[0]!,
    key = repairScopeKey(repairContext().scope);
  reserveFeedback(key, [item.feedback], { ...original, delivery: "pending" });
  reserveFeedback(key, [item.feedback], {
    ...original,
    messageId: "new-message",
    delivery: "pending",
  });
  settleFeedback(key, original.messageId, "confirmed");
  expect(
    useRepairStore
      .getState()
      .scopes[key]?.records[item.feedback.id]?.attempts.map((attempt) => attempt.delivery),
  ).toEqual(["confirmed", "pending"]);
  expect(useRepairStore.getState().scopes["another-scope"]).toBeUndefined();
});

it("reopens only the proven rejected current reservation and preserves its selection/history", () => {
  const item = assignedItem(),
    key = repairScopeKey(repairContext().scope);
  reserveFeedback(key, [item.feedback], { ...item.attempts[0]!, delivery: "pending" });
  settleFeedback(key, "message-1", "rejected");
  const draft = useRepairStore.getState().scopes[key]!;
  expect(draft.selected).toContain(item.feedback.id);
  expect(draft.records[item.feedback.id]).toMatchObject({
    status: "open",
    attempts: [{ messageId: "message-1", delivery: "rejected" }],
  });
  expect(draft.agentId).toBeNull();
});

it("a rejection for an older attempt cannot reopen a newer pending assignment", () => {
  const item = assignedItem(),
    key = repairScopeKey(repairContext().scope);
  reserveFeedback(key, [item.feedback], { ...item.attempts[0]!, delivery: "pending" });
  reserveFeedback(key, [item.feedback], {
    ...item.attempts[0]!,
    messageId: "new-message",
    delivery: "pending",
  });
  settleFeedback(key, "message-1", "rejected");
  const draft = useRepairStore.getState().scopes[key]!;
  expect(draft.records[item.feedback.id]).toMatchObject({
    status: "assigned",
    attempts: [{ delivery: "rejected" }, { delivery: "pending" }],
  });
  expect(draft.selected).not.toContain(item.feedback.id);
});

it("never rewrites confirmed delivery or releases an unknown reservation without proof", () => {
  const item = assignedItem(),
    key = repairScopeKey(repairContext().scope);
  reserveFeedback(key, [item.feedback], { ...item.attempts[0]!, delivery: "pending" });
  settleFeedback(key, "message-1", "unknown");
  expect(useRepairStore.getState().scopes[key]?.records[item.feedback.id]?.status).toBe("assigned");
  settleFeedback(key, "message-1", "confirmed");
  settleFeedback(key, "message-1", "rejected");
  expect(useRepairStore.getState().scopes[key]?.records[item.feedback.id]).toMatchObject({
    status: "assigned",
    attempts: [{ delivery: "confirmed" }],
  });
});
