import type { VerificationRun, VerificationScope } from "./model";

export const verificationScope: VerificationScope = {
  serverId: "test-host",
  projectId: "test-project",
  workspaceId: "test-workspace",
  cwd: "/approved",
};
export function verificationFixture(index = 1): VerificationRun {
  const runId = index.toString(16).padStart(32, "0");
  return {
    scope: verificationScope,
    run: { runId, terminalId: `tests-${index}`, path: `.amble/review-evidence/${runId}.json` },
    result: {
      version: 1,
      runId,
      reporter: "vitest-json",
      status: "failed",
      exitCode: 1,
      startedAt: "2026-10-16T12:00:00.000Z",
      finishedAt: "2026-10-16T12:01:00.000Z",
      counts: { passed: 2, failed: 1, skipped: 0, total: 3 },
      before: { revision: "a".repeat(40), content: "b".repeat(64) },
      after: { revision: "a".repeat(40), content: "b".repeat(64) },
      failures: [{ id: "failure-1", label: "Failed check 1", file: "src/check.test.ts" }],
    },
    savedAt: new Date(Date.UTC(2026, 9, 16, 13, 0, index)).toISOString(),
    conversationId: null,
    artifacts: [],
  };
}
