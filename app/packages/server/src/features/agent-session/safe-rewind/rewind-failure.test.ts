import { describe, expect, it } from "vitest";
import { RewindReviews, type RewindScope } from "./reviews.js";
import { isCleanRewindRefusal, reviewedRewindFailure } from "./write-authorization.js";

const zero = { written: 0, unknown: false };
const NOT_RESTORED = /Nothing was restored/;
const MAY_BE_RESTORED = /may already be restored|already restored|were already restored/;

describe("reviewed rewind failure wording distinguishes zero-write refusals from partial writes", () => {
  it("a tokenless request, produced by the real review owner, restores nothing and says so", async () => {
    const scope = {
      actor: {},
      agentId: "a",
      messageId: "m",
      mode: "files",
      cwd: "/p",
    } as unknown as RewindScope;
    let caught: unknown;
    try {
      await new RewindReviews().consume(undefined, scope, async () => true);
    } catch (error) {
      caught = error;
    }
    expect((caught as Error).message).toMatch(/^REWIND_REVIEW_REQUIRED/);
    const message = reviewedRewindFailure(caught, zero, { tokenSupplied: false });
    expect(message).toMatch(/^REWIND_REVIEW_REQUIRED: /);
    expect(message).toMatch(NOT_RESTORED);
    expect(message).not.toMatch(MAY_BE_RESTORED);
    expect(message).not.toMatch(/REWIND_APPLY_FAILED/);
  });

  it("an unknown or reused token is a stale review, not a client-update instruction", () => {
    const message = reviewedRewindFailure(new Error("REWIND_REVIEW_REQUIRED"), zero, {
      tokenSupplied: true,
    });
    expect(message).toMatch(/^REWIND_STALE_REVIEW: Nothing was restored/);
  });

  it.each([
    ["REWIND_ACCESS_DENIED", /^REWIND_ACCESS_DENIED: Nothing was restored/],
    ["REWIND_STALE_REVIEW", /^REWIND_STALE_REVIEW: Nothing was restored/],
    ["REWIND_DIVERGENT_EDITS", /^REWIND_STALE_REVIEW: Nothing was restored/],
    ["REWIND_SCOPE_DENIED", /^REWIND_STALE_REVIEW: Nothing was restored/],
    ["REWIND_WRITE_REFUSED", /^REWIND_WRITE_REFUSED: Nothing was restored/],
    ["SOMETHING_ELSE", /^REWIND_FAILED: Nothing was restored/],
  ])(
    "zero-write %s keeps its denial code and states that nothing was restored",
    (code, expected) => {
      const message = reviewedRewindFailure(
        new Error(`${code}: /private/path Bearer secret`),
        zero,
      );
      expect(message).toMatch(expected);
      expect(message).not.toMatch(/private|Bearer|secret/);
      expect(message).not.toMatch(MAY_BE_RESTORED);
    },
  );

  it.each([
    [
      "REWIND_ACCESS_DENIED",
      /^REWIND_ACCESS_DENIED: Access changed\. 2 reviewed files were already restored/,
    ],
    ["REWIND_STALE_REVIEW", /^REWIND_STALE_REVIEW: .*2 reviewed files were already restored/],
    ["REWIND_WRITE_REFUSED", /^REWIND_APPLY_FAILED: 2 reviewed files were already restored/],
    ["Provider exploded", /^REWIND_APPLY_FAILED: 2 reviewed files were already restored/],
  ])(
    "after two completed writes %s reports the restored files and never claims nothing changed",
    (code, expected) => {
      const message = reviewedRewindFailure(new Error(`${code}: /private/path`), {
        written: 2,
        unknown: false,
      });
      expect(message).toMatch(expected);
      expect(message).not.toMatch(NOT_RESTORED);
      expect(message).not.toMatch(/private/);
    },
  );

  it("uses the singular for one restored file", () => {
    expect(reviewedRewindFailure(new Error("x"), { written: 1, unknown: false })).toMatch(
      /1 reviewed file was already restored/,
    );
  });

  it("an unknown write outcome, or no progress information, keeps the original pessimistic wording", () => {
    for (const progress of [
      undefined,
      { written: 0, unknown: true },
      { written: 3, unknown: true },
    ]) {
      expect(reviewedRewindFailure(new Error("boom"), progress)).toBe(
        "REWIND_APPLY_FAILED: Some files may already be restored. Inspect Files and recovery checkpoints before retrying.",
      );
      expect(reviewedRewindFailure(new Error("REWIND_ACCESS_DENIED"), progress)).toBe(
        "REWIND_ACCESS_DENIED: Access changed. Keep your files and review current project permissions.",
      );
    }
  });

  it("only a conflict or a known pre-write gateway error proves a file was untouched", () => {
    expect(isCleanRewindRefusal({ status: "conflict" })).toBe(true);
    expect(isCleanRewindRefusal({ status: "error", error: "FILE_WRITE_DENIED" })).toBe(true);
    expect(isCleanRewindRefusal({ status: "error", error: "ENOSPC: no space left" })).toBe(false);
    expect(isCleanRewindRefusal({ status: "error" })).toBe(false);
    expect(isCleanRewindRefusal({ status: "written" })).toBe(false);
  });
});
