import { expect, test } from "vitest";
import { NativeReviewFindings } from "./findings.js";

const source = {
  revision: "a".repeat(64),
  branch: "feature",
  files: [{ path: "src/check.ts", revision: "b".repeat(64) }],
};
test("Codex native text findings retain exact snapshot, severity and lines without remapping", () => {
  const review = new NativeReviewFindings("/project");
  review.begin("codex", "session", { type: "uncommittedChanges" }, source);
  expect(
    review.observeCodex(
      "- [P1] Check revocation before sending — /project/src/check.ts:12-14\n  A late response leaks private data.\n",
      "foreign",
    ),
  ).toBe(false);
  expect(
    review.observeCodex(
      "- [P1] Check revocation before sending — /project/src/check.ts:12-14\n  A late response leaks private data.\n",
      "session",
    ),
  ).toBe(true);
  expect(review.snapshot("session")).toMatchObject({
    state: "reported",
    source,
    findings: [
      {
        path: "src/check.ts",
        line: 12,
        endLine: 14,
        severity: "high",
        summary: "Check revocation before sending",
      },
    ],
  });
  expect(review.snapshot("replacement")).toBeUndefined();
});
test("out-of-snapshot/escaped findings and unstructured text never claim a clean review", () => {
  for (const location of ["/other/secret.ts", "src/unknown.ts", "../../private.ts"]) {
    const review = new NativeReviewFindings("/project");
    review.begin("codex", "session", { type: "uncommittedChanges" }, source);
    review.observeCodex(`- [P2] Wrong scope — ${location}:2\nReport details.`, "session");
    expect(review.snapshot("session")).toMatchObject({ state: "unstructured", findings: [] });
  }
  const review = new NativeReviewFindings("/project");
  review.begin("codex", "session", { type: "uncommittedChanges" });
  review.observeCodex("Looks good!", "session");
  expect(review.snapshot("session")?.state).toBe("unstructured");
});
test("Claude ReportFindings uses native root report, bounded scope and native outcomes", () => {
  const review = new NativeReviewFindings("C:\\project");
  review.begin("claude", "root", { type: "baseBranch", branch: "main" }, source);
  const message = {
    type: "assistant",
    session_id: "root",
    message: {
      content: [
        {
          type: "tool_use",
          name: "ReportFindings",
          id: "tool",
          input: {
            findings: [
              {
                file: "src/check.ts",
                line: 20,
                summary: "Keep the authorization check",
                failure_scenario: "A revoked client receives data",
                category: "correctness",
                outcome: "fixed",
              },
            ],
          },
        },
      ],
    },
  };
  expect(review.observeClaude({ ...message, parent_tool_use_id: "child" }, "root")).toBe(false);
  expect(review.observeClaude({ ...message, session_id: "foreign" }, "root")).toBe(false);
  expect(review.observeClaude(message, "root")).toBe(true);
  expect(review.snapshot("root")).toMatchObject({
    source,
    state: "reported",
    findings: [{ path: "src/check.ts", severity: "unknown", outcome: "fixed", line: 20 }],
  });
});
test("partial native reports stay unavailable as structured evidence and empty exact reports are explicit", () => {
  const review = new NativeReviewFindings("/project");
  review.begin("claude", "root", { type: "baseBranch", branch: "main" }, source);
  const report = (findings: unknown[]) => ({
    type: "assistant",
    session_id: "root",
    message: { content: [{ type: "tool_use", name: "ReportFindings", input: { findings } }] },
  });
  expect(
    review.observeClaude(
      report([{ file: "/private/password", summary: "secret", failure_scenario: "x" }]),
      "root",
    ),
  ).toBe(false);
  expect(review.finish("root")).toBe(true);
  expect(review.snapshot("root")).toMatchObject({ state: "unstructured", findings: [] });
  expect(review.observeClaude(report([]), "root")).toBe(true);
  expect(review.snapshot("root")).toMatchObject({ state: "reported", findings: [] });
});
