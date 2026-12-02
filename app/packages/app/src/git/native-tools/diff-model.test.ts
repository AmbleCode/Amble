import { describe, expect, it } from "vitest";
import type { GitToolsDiff, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { filesOnSide, reviewHunks, reviewDiffFile } from "./diff-model";

describe("index and working review", () => {
  const documentDiff: GitToolsDiff = {
    workspaceId: "work",
    path: "folder/a.txt",
    side: "working",
    diffToken: "host-token",
    text: "diff --git a/folder/a.txt b/folder/a.txt\n@@ -12,2 +12,3 @@ context\n same\n-old\n+new\n+extra\n\\ No newline at end of file\n",
    hunks: [{ id: "host-hunk", header: "@@ -12,2 +12,3 @@ context" }],
  };
  it("adapts host-addressed hunks to the Changes document without changing coordinates or content", () => {
    expect(reviewDiffFile(documentDiff, "old/a.txt")).toEqual({
      path: "folder/a.txt",
      oldPath: "old/a.txt",
      isNew: false,
      isDeleted: false,
      additions: 2,
      deletions: 1,
      status: "ok",
      hunks: [
        {
          oldStart: 12,
          oldCount: 2,
          newStart: 12,
          newCount: 3,
          lines: [
            { type: "header", content: "@@ -12,2 +12,3 @@ context" },
            { type: "context", content: "same" },
            { type: "remove", content: "old" },
            { type: "add", content: "new" },
            { type: "add", content: "extra" },
            { type: "header", content: "\\ No newline at end of file" },
          ],
        },
      ],
    });
    expect(documentDiff.hunks[0].id).toBe("host-hunk");
  });
  it("handles zero/implicit hunk counts, added and deleted files, binary and metadata-only changes", () => {
    expect(
      reviewDiffFile({
        ...documentDiff,
        text: "new file mode 100644\n@@ -0,0 +1 @@\n+added\n",
        hunks: [{ id: "new", header: "@@ -0,0 +1 @@" }],
      }),
    ).toMatchObject({
      isNew: true,
      additions: 1,
      hunks: [{ oldStart: 0, oldCount: 0, newStart: 1, newCount: 1 }],
    });
    expect(
      reviewDiffFile({
        ...documentDiff,
        text: "deleted file mode 100644\n@@ -1 +0,0 @@\n-deleted\n",
        hunks: [{ id: "deleted", header: "@@ -1 +0,0 @@" }],
      }),
    ).toMatchObject({
      isDeleted: true,
      deletions: 1,
      hunks: [{ oldCount: 1, newCount: 0 }],
    });
    expect(
      reviewDiffFile({ ...documentDiff, text: "Binary files a/a and b/a differ\n", hunks: [] }),
    ).toMatchObject({ status: "binary", hunks: [] });
    expect(
      reviewDiffFile({ ...documentDiff, text: "old mode 100644\nnew mode 100755\n", hunks: [] }),
    ).toMatchObject({ additions: 0, deletions: 0, hunks: [] });
    expect(reviewDiffFile({ ...documentDiff, hunks: [] }).hunks).toEqual([]);
  });
  it("shows both sides of partly staged files without treating untracked as staged", () => {
    const files = [
      { path: "partial", indexStatus: "M", workingStatus: "M", conflict: false },
      { path: "new", indexStatus: "?", workingStatus: "?", conflict: false },
      { path: "staged", indexStatus: "A", workingStatus: " ", conflict: false },
      { path: "conflict", indexStatus: "U", workingStatus: "U", conflict: true },
    ];
    const snapshot = { files } as GitToolsSnapshot;
    expect(filesOnSide(snapshot, "staged").map((file) => file.path)).toEqual(["partial", "staged"]);
    expect(filesOnSide(snapshot, "working").map((file) => file.path)).toEqual([
      "partial",
      "new",
      "conflict",
    ]);
  });
  it("only attaches operation IDs from the exact host hunk headers", () => {
    const diff: GitToolsDiff = {
      workspaceId: "work",
      path: "a",
      side: "working",
      diffToken: "token",
      text: "diff --git a/a b/a\n@@ -1 +1 @@\n-old\n+new\n@@ -8 +8 @@\n-second\n+changed\n",
      hunks: [
        { id: "first", header: "@@ -1 +1 @@" },
        { id: "second", header: "@@ -8 +8 @@" },
      ],
    };
    expect(reviewHunks(diff)).toEqual([
      { id: "first", header: "@@ -1 +1 @@", text: "@@ -1 +1 @@\n-old\n+new" },
      { id: "second", header: "@@ -8 +8 @@", text: "@@ -8 +8 @@\n-second\n+changed\n" },
    ]);
    expect(reviewHunks({ ...diff, hunks: [{ id: "invented", header: "wrong" }] })).toEqual([]);
    expect(reviewHunks({ ...diff, text: "Binary files differ" })).toEqual([]);
  });
});
