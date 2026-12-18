import { expect, it, vi } from "vitest";
import {
  repairDraft,
  selectReviewTestEvidence,
  withTerminalOutcome,
  type ReviewTestResult,
} from "./test-evidence";
import { verificationFixture } from "@/features/verification/verification-runs/testing";
// This checks draft metadata only. Real display/theme controls are exercised in
// sheet.browser.test.tsx; keep optional editor/theme dependencies out of this unit.
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("./styles", () => ({ styles: {} }));
it("puts only selected failures and honest stale metadata in the unsent repair text", () => {
  const evidence: ReviewTestResult = {
    freshness: "stale",
    checkedAt: null,
    result: {
      version: 1,
      runId: "a".repeat(32),
      reporter: "npm-exit",
      startedAt: "2026-10-08T08:00:00Z",
      finishedAt: "2026-10-08T08:01:00Z",
      status: "failed",
      exitCode: 7,
      counts: null,
      before: null,
      after: null,
      failures: [
        { id: "one", label: "Failed check 1", file: "src/a.test.ts" },
        { id: "two", label: "Failed check 2", file: "src/b.test.ts" },
      ],
    },
  };
  const draft = repairDraft(evidence, ["one"]);
  expect(draft).toContain("stale");
  expect(draft).toContain("exit status: 7");
  expect(draft).toContain("src/a.test.ts");
  expect(draft).not.toContain("src/b.test.ts");
  expect(draft).toContain("has not been sent");
  expect(() => repairDraft(evidence, [])).toThrow("REVIEW_FAILURE_SELECTION_EMPTY");
});
it("selects historical repair/export evidence with unknown freshness while leaving the latest run intact", () => {
  const historical = verificationFixture(1),
    current = verificationFixture(2);
  const latest: ReviewTestResult = {
    result: current.result!,
    freshness: "current",
    checkedAt: current.savedAt,
  };
  const selected = selectReviewTestEvidence(latest, historical, true)!;
  expect(selected).toMatchObject({
    result: { runId: historical.run.runId, status: "failed" },
    freshness: "unknown",
    checkedAt: null,
  });
  expect(repairDraft(selected, ["failure-1"])).toContain("Evidence: unknown");
  expect(latest.result.runId).toBe(current.run.runId);
  expect(latest.freshness).toBe("current");
  expect(selectReviewTestEvidence(latest, null, true)).toBeNull();
  expect(selectReviewTestEvidence(latest, historical, false)).toBe(latest);
});
it("keeps a recorded file's scope in historical evidence and the unsent repair draft", () => {
  const historical = verificationFixture(3);
  historical.result = {
    ...historical.result!,
    reporter: "playwright-json",
    selection: "tests/checkout.spec.ts",
  };
  const selected = selectReviewTestEvidence(null, historical, true)!;
  expect(selected.result.selection).toBe("tests/checkout.spec.ts");
  expect(selected.freshness).toBe("unknown");
  const draft = repairDraft(selected, ["failure-1"]);
  expect(draft).toContain("Recorded check: tests/checkout.spec.ts");
  expect(draft).toContain("Command: project-local Playwright (selected file)");
  expect(draft).not.toContain("Command: npm test");
});
it("reads the receipt again before calling a run with a closed terminal unknown", async () => {
  const passed = verificationFixture(2).result!;
  const running = { ...passed, status: "running" as const, finishedAt: null, exitCode: null };
  const closed = { listTerminals: vi.fn().mockResolvedValue({ terminals: [] }) };
  const settle = (latest: typeof passed | typeof running | null) =>
    withTerminalOutcome(closed, "/repo", "workspace", "terminal", running, async () => latest);
  // The run finished between the first read and the terminal list.
  expect(await settle(passed)).toBe(passed);
  // Still no final receipt once the terminal is gone: the outcome is unknown.
  expect(await settle(running)).toMatchObject({ status: "unknown", exitCode: null });
  // An unreadable receipt is retried rather than guessed.
  expect(await settle(null)).toBeNull();
});
