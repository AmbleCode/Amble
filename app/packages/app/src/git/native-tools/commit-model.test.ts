import { describe, expect, it } from "vitest";
import {
  commitDraftError,
  commitScopeKey,
  emptyCommitDraft,
  manualCommitMessage,
} from "./commit-model";

const context = {
  head: "abc",
  stagedCount: 1,
  conflictCount: 0,
  operation: null,
  available: true,
  pending: false,
};
describe("manual index commit", () => {
  it("submits exact summary/body edits and rejects a subsequent invalid edit", () => {
    const draft = {
      ...emptyCommitDraft,
      summary: " Keep exact spaces ",
      body: "Details\n\nSecond paragraph ",
    };
    expect(commitDraftError(draft, context)).toBeNull();
    expect(manualCommitMessage(draft)).toBe(" Keep exact spaces \n\nDetails\n\nSecond paragraph ");
    expect(commitDraftError({ ...draft, summary: "\n" }, context)).not.toBeNull();
  });
  it("requires staged files without implicitly staging working changes", () => {
    const draft = { ...emptyCommitDraft, summary: "Change" };
    expect(commitDraftError(draft, { ...context, stagedCount: 0 })).toContain("Stage");
    expect(commitDraftError({ ...draft, amend: true }, { ...context, stagedCount: 0 })).toBeNull();
    expect(commitDraftError({ ...draft, amend: true }, { ...context, head: null })).toContain(
      "no commit",
    );
  });
  it("keeps unavailable, pending, conflicts and operation states actionable", () => {
    const draft = { ...emptyCommitDraft, summary: "Change" };
    for (const change of [
      { available: false },
      { pending: true },
      { conflictCount: 1 },
      { operation: "rebase" },
    ])
      expect(commitDraftError(draft, { ...context, ...change })).not.toBeNull();
    expect(commitDraftError({ ...draft, summary: "two\nlines" }, context)).toContain("one line");
    expect(commitDraftError({ ...draft, body: "null\u0000" }, context)).not.toBeNull();
  });
  it("does not collide host/workspace keys containing delimiters", () => {
    expect(commitScopeKey("a:b", "c")).not.toBe(commitScopeKey("a", "b:c"));
  });
});
