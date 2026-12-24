import { expect, test } from "vitest";
import {
  clearedSuggestionLabels,
  HANDOFF_ACCEPT,
  HANDOFF_ASSIGNMENTS,
  HANDOFF_PENDING,
  HANDOFF_PLAN,
  HANDOFF_SUGGESTION,
  HANDOFF_SUGGESTION_DISMISSED,
  HANDOFF_SUGGESTION_ID,
  HANDOFF_SUMMARY,
  parseBoundaryKind,
  preservedHandoffLabels,
  readHandoffSuggestion,
  readHandoffView,
  readPreservedHandoff,
  suggestionLabels,
} from "./contracts.js";

const suggestion = { kind: "research-to-implementation" as const, id: "boundary-1" };

test("suggestion labels round-trip and acceptance starts empty", () => {
  const labels = suggestionLabels(suggestion);
  expect(labels).toEqual({
    [HANDOFF_SUGGESTION]: "research-to-implementation",
    [HANDOFF_SUGGESTION_ID]: "boundary-1",
    [HANDOFF_ACCEPT]: "",
  });
  expect(readHandoffSuggestion(labels)).toEqual({
    kind: "research-to-implementation",
    id: "boundary-1",
  });
});

test("clearing removes request state without erasing dismissal", () => {
  const labels = {
    ...suggestionLabels(suggestion),
    [HANDOFF_SUGGESTION_DISMISSED]: "previous-boundary",
  };
  expect(clearedSuggestionLabels()).toEqual({
    [HANDOFF_SUGGESTION]: "",
    [HANDOFF_SUGGESTION_ID]: "",
    [HANDOFF_ACCEPT]: "",
  });
  expect(labels[HANDOFF_SUGGESTION_DISMISSED]).toBe("previous-boundary");
});

test("unknown or incomplete suggestion state is ignored", () => {
  expect(parseBoundaryKind("compaction")).toBeUndefined();
  expect(readHandoffSuggestion({})).toBeUndefined();
  expect(readHandoffSuggestion({ [HANDOFF_SUGGESTION]: "milestone-review" })).toBeUndefined();
  expect(
    readHandoffSuggestion({ [HANDOFF_SUGGESTION]: "not-a-boundary", [HANDOFF_SUGGESTION_ID]: "x" }),
  ).toBeUndefined();
});

test("the integration view returns only present parts", () => {
  expect(readHandoffView({})).toEqual({});
  expect(
    readHandoffView({
      ...suggestionLabels(suggestion),
      ...preservedHandoffLabels({
        summary: "Objective: ship",
        plan: "next",
        assignments: "worker",
        pendingChecks: "browser",
      }),
    }),
  ).toEqual({
    suggestion: { kind: "research-to-implementation", id: "boundary-1" },
    preserved: {
      summary: "Objective: ship",
      plan: "next",
      assignments: "worker",
      pendingChecks: "browser",
    },
  });
});

test("preserved labels expose the documented keys", () => {
  expect(
    readPreservedHandoff(
      preservedHandoffLabels({ summary: "summary", plan: "plan", pendingChecks: "checks" }),
    ),
  ).toEqual({ summary: "summary", plan: "plan", pendingChecks: "checks" });
  expect(preservedHandoffLabels({ summary: "summary" })).toEqual({
    [HANDOFF_SUMMARY]: "summary",
  });
  expect(HANDOFF_PLAN).toBe("amble.context-handoff.plan");
  expect(HANDOFF_ASSIGNMENTS).toBe("amble.context-handoff.assignments");
  expect(HANDOFF_PENDING).toBe("amble.context-handoff.pending-checks");
});

test("the inspectable summary copy never holds a credential", () => {
  const labels = preservedHandoffLabels({ summary: "deploy with token=abcdef123456 now" });
  expect(labels[HANDOFF_SUMMARY]).not.toContain("abcdef123456");
});
