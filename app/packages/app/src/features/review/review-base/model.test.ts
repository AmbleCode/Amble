import { describe, expect, it } from "vitest";
import type { GitToolsRefDetails, GitToolsRefsDetails } from "@getpaseo/protocol/git-tools";
import { isReviewBaseRef, reviewBaseRows, reviewBaseScopeKey } from "./model";

const scope = { serverId: "host", repositoryRoot: "/repo", cwd: "/worktree", workspaceId: "work" };
const row = (ref: string, patch: Partial<GitToolsRefDetails> = {}) =>
  ({
    ref,
    kind: ref.startsWith("refs/heads/") ? "local" : "remote",
    commitOid: "a".repeat(40),
    symbolicTarget: null,
    ...patch,
  }) as GitToolsRefDetails;
const page = (rows: GitToolsRefDetails[], refsToken = "observation") =>
  ({
    workspaceId: "work",
    refsToken,
    rows,
  }) as GitToolsRefsDetails;

describe("comparison base identity and available refs", () => {
  it("isolates every host, repository and worktree, including an opaque workspace ID", () => {
    const original = reviewBaseScopeKey(scope);
    for (const patch of [
      { serverId: "other" },
      { repositoryRoot: "/other" },
      { cwd: "/other" },
      { workspaceId: "other" },
    ]) {
      expect(reviewBaseScopeKey({ ...scope, ...patch })).not.toBe(original);
    }
  });
  it("normalizes Windows drive separators without folding case or POSIX literal backslashes", () => {
    const windows = { ...scope, repositoryRoot: "C:/repo", cwd: "C:/repo/work/" };
    expect(reviewBaseScopeKey(windows)).toBe(
      reviewBaseScopeKey({ ...windows, cwd: "C:\\repo\\work" }),
    );
    expect(reviewBaseScopeKey(windows)).not.toBe(
      reviewBaseScopeKey({ ...windows, cwd: "c:/repo/work" }),
    );
    expect(reviewBaseScopeKey(scope)).not.toBe(
      reviewBaseScopeKey({ ...scope, cwd: "/work\\tree" }),
    );
  });
  it("retains observed order and exact local/remote identities, with no special fork prefix", () => {
    const refs = [
      "refs/remotes/upstream/main",
      "refs/heads/main",
      "refs/remotes/origin/main",
      "refs/heads/paseito/example",
    ];
    expect(reviewBaseRows([page(refs.map((ref) => row(ref)))]).map((item) => item.ref)).toEqual(
      refs,
    );
  });
  it("omits tags, noncommit and symbolic refs and deduplicates one observation", () => {
    const main = row("refs/heads/main");
    expect(
      reviewBaseRows([
        page([
          main,
          row("refs/tags/v1", { kind: "tag" }),
          row("refs/heads/blob", { commitOid: null }),
          row("refs/remotes/origin/HEAD", { symbolicTarget: "refs/remotes/origin/main" }),
        ]),
        page([main]),
      ]),
    ).toEqual([main]);
    expect(isReviewBaseRef("refs/heads/feature/café")).toBe(true);
    expect(isReviewBaseRef("refs/heads/feature\u00a0name\u00a0")).toBe(true);
    expect(isReviewBaseRef("refs/heads/a^{commit}")).toBe(false);
  });
  it("rejects pages from another workspace or reference observation", () => {
    expect(
      reviewBaseRows([page([row("refs/heads/main")]), page([row("refs/heads/next")], "new")]),
    ).toEqual([]);
    expect(reviewBaseRows([page([]), { ...page([]), workspaceId: "other" }])).toEqual([]);
  });
});
