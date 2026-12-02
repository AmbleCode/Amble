import { describe, expect, it, vi } from "vitest";
import { qualifyReviewSnapshot, readReviewComparisonIdentity, readReviewHead } from "./index.js";

const identity = { branch: "feature", head: "1".repeat(40), base: "2".repeat(40), target: null };
const file = {
  path: "a.ts",
  isNew: false,
  isDeleted: false,
  additions: 1,
  deletions: 1,
  hunks: [
    {
      oldStart: 1,
      oldCount: 1,
      newStart: 1,
      newCount: 1,
      lines: [
        { type: "remove" as const, content: "before" },
        { type: "add" as const, content: "after" },
      ],
    },
  ],
};
const input = {
  before: identity,
  after: identity,
  mode: "base" as const,
  rawDiff: "raw diff\n",
  verifiedRawDiff: "raw diff\n",
  files: [file],
  complete: true,
};

describe("authoritative review snapshot qualification", () => {
  it("binds semantic file text and complete raw comparison to branch, HEAD and base", () => {
    const result = qualifyReviewSnapshot(input)!;
    expect(result.reviewContext).toMatchObject({
      branch: "feature",
      revision: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(result.files[0]!.contentRevision).toMatch(/^[a-f0-9]{64}$/);
    expect(file).not.toHaveProperty("contentRevision");
    const rehighlighted = structuredClone(file);
    Object.assign(rehighlighted.hunks[0]!.lines[0]!, {
      tokens: [{ text: "before", style: "new-color" }],
    });
    expect(
      qualifyReviewSnapshot({ ...input, files: [rehighlighted] })!.files[0]!.contentRevision,
    ).toBe(result.files[0]!.contentRevision);
    const changed = structuredClone(file);
    changed.hunks[0]!.lines[1]!.content = "changed";
    expect(
      qualifyReviewSnapshot({ ...input, files: [changed] })!.files[0]!.contentRevision,
    ).not.toBe(result.files[0]!.contentRevision);
    const otherBranch = { ...identity, branch: "other" };
    expect(
      qualifyReviewSnapshot({ ...input, before: otherBranch, after: otherBranch })!.reviewContext
        .revision,
    ).not.toBe(result.reviewContext.revision);
  });
  it("omits authority for raw/text races, branch/HEAD/base races, truncation, placeholders and missing reads", () => {
    for (const after of [
      { ...identity, branch: "other" },
      { ...identity, head: "3".repeat(40) },
      { ...identity, base: "4".repeat(40) },
    ]) {
      expect(qualifyReviewSnapshot({ ...input, after })).toBeNull();
    }
    expect(qualifyReviewSnapshot({ ...input, before: null })).toBeNull();
    expect(qualifyReviewSnapshot({ ...input, after: null })).toBeNull();
    expect(qualifyReviewSnapshot({ ...input, complete: false })).toBeNull();
    expect(qualifyReviewSnapshot({ ...input, verifiedRawDiff: "different" })).toBeNull();
    expect(qualifyReviewSnapshot({ ...input, files: [{ ...file, status: "binary" }] })).toBeNull();
    expect(
      qualifyReviewSnapshot({ ...input, files: [{ ...file, status: "too_large" }] }),
    ).toBeNull();
  });
  it("uses bounded injected read-only identity commands and accepts detached HEAD", async () => {
    const read = vi.fn(async (args: string[]) => ({
      stdout: args[0] === "symbolic-ref" ? "feature\n" : "1".repeat(40) + "\n",
      exitCode: 0,
      truncated: false,
    }));
    const head = await readReviewHead(read);
    expect(head).toEqual({ branch: "feature", head: "1".repeat(40) });
    expect(
      await readReviewComparisonIdentity(read, head, { baseRef: "main", targetRef: "HEAD" }),
    ).toEqual({ ...head, base: "1".repeat(40), target: "1".repeat(40) });
    expect(
      read.mock.calls.every(([args]) => ["symbolic-ref", "rev-parse"].includes(args[0]!)),
    ).toBe(true);
    const detached = async (args: string[]) =>
      args[0] === "symbolic-ref"
        ? { stdout: "", exitCode: 1, truncated: false }
        : { stdout: "1".repeat(40), exitCode: 0, truncated: false };
    expect(await readReviewHead(detached)).toEqual({ branch: null, head: "1".repeat(40) });
  });
  it("returns unavailable rather than upgrading unknown, failed or truncated identity reads", async () => {
    expect(
      await readReviewHead(async () => {
        throw new Error("denied");
      }),
    ).toBeNull();
    expect(
      await readReviewHead(async () => ({ stdout: "bad", exitCode: 0, truncated: true })),
    ).toBeNull();
    expect(
      await readReviewComparisonIdentity(
        async () => ({ stdout: "bad", exitCode: 0, truncated: false }),
        identity,
        { baseRef: "main" },
      ),
    ).toBeNull();
  });
});
