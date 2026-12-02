import { describe, expect, it, vi } from "vitest";
import {
  resolveReviewComparisonBase,
  ReviewComparisonBaseError,
  type ReviewBaseGitRunner,
} from "./index.js";

const result = (stdout: string, exitCode = 0, truncated = false) => ({
  stdout,
  exitCode,
  truncated,
});

describe("read-only review comparison resolution", () => {
  it.each([40, 64])(
    "resolves an exact available ref to its %i-character commit identity",
    async (length) => {
      const run = vi.fn<ReviewBaseGitRunner>().mockResolvedValue(result(`${"A".repeat(length)}\n`));
      expect(
        await resolveReviewComparisonBase(
          "C:/approved/worktree",
          "refs/remotes/upstream/main",
          run,
        ),
      ).toEqual({ ref: "refs/remotes/upstream/main", oid: "a".repeat(length) });
      expect(run).toHaveBeenCalledExactlyOnceWith(
        ["rev-parse", "--verify", "--end-of-options", "refs/remotes/upstream/main^{commit}"],
        {
          cwd: "C:/approved/worktree",
          envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
          timeout: 5_000,
          maxOutputBytes: 1024,
          acceptExitCodes: [0, 1, 128],
        },
      );
    },
  );
  it.each([
    "--help",
    "main",
    "HEAD",
    "refs/tags/v1",
    "refs/heads/a..b",
    "refs/heads/a^{tree}",
    "refs/heads/a:path",
    "refs/heads/a\nother",
    "refs/heads/a\\b",
    "refs/heads/.hidden",
    "refs/heads/a/",
  ])("rejects %s before invoking Git", async (ref) => {
    const run = vi.fn<ReviewBaseGitRunner>();
    await expect(resolveReviewComparisonBase("/approved", ref, run)).rejects.toBeInstanceOf(
      ReviewComparisonBaseError,
    );
    expect(run).not.toHaveBeenCalled();
  });
  it.each([
    result("", 128),
    result("tree object", 0),
    result("a".repeat(40), 0, true),
    result(`${"a".repeat(40)}\n${"b".repeat(40)}`),
    result("a".repeat(40), 1),
  ])("fails closed for missing, noncommit or incomplete output", async (response) => {
    const run = vi.fn<ReviewBaseGitRunner>().mockResolvedValue(response);
    await expect(
      resolveReviewComparisonBase("/approved", "refs/heads/main", run),
    ).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  });
  it("keeps local and remote same-name identity distinct without prefix heuristics", async () => {
    const run = vi
      .fn<ReviewBaseGitRunner>()
      .mockResolvedValueOnce(result("a".repeat(40)))
      .mockResolvedValueOnce(result("b".repeat(40)));
    const local = await resolveReviewComparisonBase("/approved", "refs/heads/main", run);
    const remote = await resolveReviewComparisonBase("/approved", "refs/remotes/origin/main", run);
    expect(local.oid).not.toBe(remote.oid);
    expect(run.mock.calls.map(([args]) => args.at(-1))).toEqual([
      "refs/heads/main^{commit}",
      "refs/remotes/origin/main^{commit}",
    ]);
  });
  it("preserves valid non-ASCII whitespace in an exact canonical ref", async () => {
    const ref = "refs/heads/feature\u00a0name\u00a0";
    const run = vi.fn<ReviewBaseGitRunner>().mockResolvedValue(result("a".repeat(40)));
    expect((await resolveReviewComparisonBase("/approved", ref, run)).ref).toBe(ref);
    expect(run.mock.calls[0]![0].at(-1)).toBe(`${ref}^{commit}`);
  });
  it("does not forward private Git diagnostics", async () => {
    const run = vi
      .fn<ReviewBaseGitRunner>()
      .mockRejectedValue(new Error("C:/private/credential-file"));
    await expect(
      resolveReviewComparisonBase("/approved", "refs/heads/main", run),
    ).rejects.toMatchObject({
      code: "NOT_ALLOWED",
      message: expect.not.stringContaining("private"),
    });
  });
});
