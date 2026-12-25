import { describe, expect, test } from "vitest";
import {
  HANDOFF_SUMMARY,
  HANDOFF_PLAN,
  HANDOFF_ASSIGNMENTS,
  HANDOFF_PENDING,
  preservedHandoffLabels,
  readPreservedHandoff,
  PRESERVED_SECTION_LIMIT,
  PRESERVED_SUMMARY_LIMIT,
} from "./contracts.js";
import { continuationPrompt, handoffDue, parseHandoff } from "./summary.js";

describe("reported context capacity", () => {
  test.each([
    undefined,
    {},
    { inputTokens: 99_999 },
    { contextWindowUsedTokens: 90 },
    { contextWindowMaxTokens: 100 },
    { contextWindowUsedTokens: -1, contextWindowMaxTokens: 100 },
    { contextWindowUsedTokens: 10, contextWindowMaxTokens: 0 },
    { contextWindowUsedTokens: NaN, contextWindowMaxTokens: 100 },
    { contextWindowUsedTokens: 10, contextWindowMaxTokens: Infinity },
  ])("ignores unknown/invalid usage %j", (usage) => {
    expect(handoffDue(usage)).toBe(false);
  });
  test("reserves room for the summary at 90 percent", () => {
    expect(handoffDue({ contextWindowUsedTokens: 89, contextWindowMaxTokens: 100 })).toBe(false);
    expect(handoffDue({ contextWindowUsedTokens: 90, contextWindowMaxTokens: 100 })).toBe(true);
    expect(handoffDue({ contextWindowUsedTokens: 120, contextWindowMaxTokens: 100 })).toBe(true);
  });
});

test("transfers only the bounded handoff, excluding surrounding provider prose", () => {
  const parsed = parseHandoff(
    "TRANSCRIPT must not transfer\n<amble_handoff> remaining work </amble_handoff>\nother transcript",
  );
  expect(parsed).toEqual({ kind: "handoff", summary: "remaining work" });
  if (parsed.kind !== "handoff") throw new Error("unexpected completion");
  const prompt = continuationPrompt(parsed.summary);
  expect(prompt).toContain("remaining work");
  expect(prompt).not.toContain("TRANSCRIPT");
  expect(prompt).not.toContain("other transcript");
});
test.each([
  "",
  "no marker",
  "<amble_handoff> </amble_handoff>",
  "<amble_handoff>one</amble_handoff><amble_handoff>two</amble_handoff>",
  `<amble_handoff>${"x".repeat(12_001)}</amble_handoff>`,
])("rejects incomplete/ambiguous/oversized summaries", (text) => {
  expect(() => parseHandoff(text)).toThrow("CONTEXT_HANDOFF_SUMMARY_INVALID");
});
test("requires explicit completion, rather than a marker quoted inside the summary", () => {
  expect(parseHandoff("\n<amble_task_complete/> Finished.")).toEqual({ kind: "complete" });
  expect(
    parseHandoff(
      "<amble_handoff>Never answer <amble_task_complete/> before testing.</amble_handoff>",
    ).kind,
  ).toBe("handoff");
  expect(() => parseHandoff("Quoted marker: <amble_task_complete/>")).toThrow();
});

test("extracts only the labeled handoff sections and keeps the full summary", () => {
  const parsed = parseHandoff(
    `<amble_handoff>Objective: ship the feature.
Plan:
- add boundary evidence
- run focused checks
Assignments:
- worker: settings notice
Pending checks:
- compact browser flow
Notes: keep the transcript in this chat.</amble_handoff>`,
  );
  expect(parsed).toEqual({
    kind: "handoff",
    summary: `Objective: ship the feature.
Plan:
- add boundary evidence
- run focused checks
Assignments:
- worker: settings notice
Pending checks:
- compact browser flow
Notes: keep the transcript in this chat.`,
    plan: "- add boundary evidence\n- run focused checks",
    assignments: "- worker: settings notice",
    pendingChecks: "- compact browser flow\nNotes: keep the transcript in this chat.",
  });
});

test("absent labels stay absent and long preserved sections remain bounded", () => {
  const parsed = parseHandoff("<amble_handoff>Only the summary.</amble_handoff>");
  expect(parsed).toEqual({ kind: "handoff", summary: "Only the summary." });
  if (parsed.kind !== "handoff") throw new Error("unexpected completion");
  const preserved = preservedHandoffLabels({
    summary: "s".repeat(PRESERVED_SUMMARY_LIMIT + 50),
    plan: "p".repeat(PRESERVED_SECTION_LIMIT + 50),
    assignments: "a".repeat(PRESERVED_SECTION_LIMIT + 50),
    pendingChecks: "c".repeat(PRESERVED_SECTION_LIMIT + 50),
  });
  expect(Array.from(preserved[HANDOFF_SUMMARY]!).length).toBeLessThanOrEqual(
    PRESERVED_SUMMARY_LIMIT,
  );
  for (const key of [HANDOFF_PLAN, HANDOFF_ASSIGNMENTS, HANDOFF_PENDING]) {
    expect(Array.from(preserved[key]!).length).toBeLessThanOrEqual(PRESERVED_SECTION_LIMIT);
  }
  expect(readPreservedHandoff(preserved)).toMatchObject({
    summary: expect.stringMatching(/\.\.\.$/),
    plan: expect.stringMatching(/\.\.\.$/),
    assignments: expect.stringMatching(/\.\.\.$/),
    pendingChecks: expect.stringMatching(/\.\.\.$/),
  });
});

test("malformed section labels do not create a preserved record", () => {
  expect(readPreservedHandoff({ [HANDOFF_PLAN]: "plan only" })).toBeUndefined();
  expect(
    parseHandoff("<amble_handoff>Plan: only a plan, with no objective</amble_handoff>"),
  ).toMatchObject({ kind: "handoff", plan: "only a plan, with no objective" });
});
