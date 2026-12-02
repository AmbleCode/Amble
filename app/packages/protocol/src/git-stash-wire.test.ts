import { expect, test } from "vitest";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";
const oid = "a".repeat(40),
  indexOid = "b".repeat(40),
  baseOid = "c".repeat(40);
const snapshot = {
  workspaceId: "w",
  head: oid,
  branch: "main",
  stateToken: "d".repeat(64),
  stagedCount: 0,
  files: [],
  branches: [],
  stashes: [],
  tags: [],
  remotes: [],
  inProgress: null,
  history: [],
  reflog: [],
};
const details = {
  workspaceId: "w",
  oid,
  membership: { kind: "absent" },
  subject: null,
  createdAt: null,
  classification: "stash-shaped-candidate",
  parents: { baseOid, indexOid, workingOid: oid, untrackedOid: null },
  components: [
    {
      side: "index",
      presence: "present",
      basis: { fromOid: baseOid, toOid: indexOid, comparison: "parent" },
      files: [],
    },
    {
      side: "working",
      presence: "present",
      basis: { fromOid: indexOid, toOid: oid, comparison: "parent" },
      files: [],
    },
    {
      side: "untracked",
      presence: "absent",
      basis: { fromOid: null, toOid: null, comparison: "root" },
      files: [],
    },
  ],
};
const wire = (result: unknown) => ({
  type: "session",
  message: {
    type: "git.tools.read.response",
    payload: { requestId: "r", workspaceId: "w", result },
  },
});
test("real outbound boundary accepts immutable details and legacy snapshots without wrong-branch refinement", () => {
  expect(validateWSOutboundMessage(wire(details)).success).toBe(true);
  expect(validateWSOutboundMessage(wire(snapshot)).success).toBe(true);
});
test("canonical Git wire boundary refuses inconsistent identity and extra result keys without throwing", () => {
  for (const result of [
    { ...details, parents: { ...details.parents, workingOid: baseOid } },
    { ...details, components: details.components.slice(0, 2) },
    { ...details, unexpectedSource: "synthetic" },
    { ...details, subject: "https://example.invalid/repo?token=synthetic" },
  ]) {
    expect(validateWSOutboundMessage(wire(result)).success).toBe(false);
  }
});
test("Git response validation retains the outer envelope and old execution projection", () => {
  expect(validateWSOutboundMessage({ ...wire(details), type: "wrong-envelope" }).success).toBe(
    false,
  );
  expect(
    validateWSOutboundMessage({
      type: "session",
      message: {
        type: "git.tools.execute.response",
        payload: { requestId: "r", workspaceId: "w", snapshot, outcome: "completed" },
      },
    }).success,
  ).toBe(true);
});
