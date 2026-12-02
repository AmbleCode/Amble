import { expect, test } from "vitest";
import { historicalVerificationChecklist } from "./checklist";
import type { ReviewCheckReceipt } from "@getpaseo/protocol/project-review";
test("persisted or exported check receipts cannot retain current-source authority", () => {
  const receipt: ReviewCheckReceipt = {
    runId: "11111111-1111-4111-8111-111111111111",
    presetId: "review",
    presetVersion: 1,
    policy: {
      kind: "base",
      revision: "policy",
      commit: "a".repeat(40),
      ref: "refs/remotes/origin/main",
    },
    kind: "lint",
    scriptName: "lint",
    executionId: "22222222-2222-4222-8222-222222222222",
    terminalId: null,
    status: "passed",
    startedAt: 1,
    finishedAt: 2,
    exitCode: 0,
    before: null,
    after: null,
    freshness: "current",
    checkedAt: "2026-10-24T12:00:00Z",
  };
  expect(historicalVerificationChecklist([receipt])).toEqual([
    { ...receipt, freshness: "unknown" },
  ]);
  expect(receipt.freshness).toBe("current");
  expect(historicalVerificationChecklist([{ ...receipt, runId: "invalid" }])).toEqual([]);
});
