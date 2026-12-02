import { expect, it } from "vitest";
import { GitToolsOperationSchema, type GitToolsRefDetails } from "@getpaseo/protocol/git-tools";
import { legacyGitCommitRef, legacyGitCurrentRef, legacyGitNameAllowed } from "./refs-actions";
const row: GitToolsRefDetails = {
  ref: "refs/heads/café+one",
  oid: "a".repeat(40),
  commitOid: "a".repeat(40),
  kind: "local",
  objectType: "commit",
  symbolicTarget: null,
  upstream: null,
  comparison: null,
  occupancy: { current: false, elsewhere: false },
  protection: { status: "unknown", source: null, revision: null },
};
it("uses the admitted commit OID for Unicode/plus operands while refusing unsupported name actions", () => {
  const ref = legacyGitCommitRef(row);
  expect(ref).toBe(row.commitOid);
  expect(GitToolsOperationSchema.safeParse({ kind: "merge", ref }).success).toBe(true);
  expect(
    GitToolsOperationSchema.safeParse({ kind: "branchCreate", name: "new-topic", startPoint: ref })
      .success,
  ).toBe(true);
  expect(legacyGitNameAllowed("café+one")).toBe(false);
  expect(legacyGitCurrentRef("café+one", row.commitOid)).toBe(row.commitOid);
});
it("retains supported names and never substitutes a noncommit object for a commit", () => {
  expect(legacyGitCommitRef(Object.assign({}, row, { ref: "refs/heads/topic" }))).toBe(
    "refs/heads/topic",
  );
  expect(
    legacyGitCommitRef(Object.assign({}, row, { objectType: "blob" as const, commitOid: null })),
  ).toBeNull();
  const tag = Object.assign({}, row, {
    kind: "tag" as const,
    objectType: "tag" as const,
    ref: "refs/tags/café",
    oid: "b".repeat(40),
  });
  expect(legacyGitCommitRef(tag)).toBe(row.commitOid);
  expect(legacyGitCommitRef(tag)).not.toBe(tag.oid);
});
