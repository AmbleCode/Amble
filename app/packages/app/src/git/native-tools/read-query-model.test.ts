import { expect, it } from "vitest";
import {
  defaultGitReadDraft,
  filterGitRepositoryCommits,
  repositoryCommit,
  validateGitReadDraft,
} from "./read-query-model";
it("converts epoch seconds once and leaves unknown classifications unknown", () => {
  const commit = repositoryCommit({
    oid: "a".repeat(40),
    parents: [],
    authorName: "Author",
    authoredAt: 1_700_000_000,
    subject: "Subject",
  });
  expect(commit.authorDate).toBe("2023-11-14T22:13:20.000Z");
  expect(commit.isOnBase).toBeUndefined();
  expect(commit.isOnRemote).toBeUndefined();
  expect(filterGitRepositoryCommits([commit], "", "ahead")).toEqual([]);
  expect(filterGitRepositoryCommits([commit], "Subject", "recent")).toEqual([commit]);
});
it("validates exact unpublished drafts without trimming invalid paths or partial ranges", () => {
  expect(
    validateGitReadDraft("history", { ...defaultGitReadDraft, ref: "main " }).query,
  ).toBeNull();
  expect(
    validateGitReadDraft("history", { ...defaultGitReadDraft, followRenames: true }).query,
  ).toBeNull();
  expect(
    validateGitReadDraft("blame", { ...defaultGitReadDraft, path: "src/file.ts", startLine: "1e2" })
      .query,
  ).toBeNull();
  expect(
    validateGitReadDraft("blame", { ...defaultGitReadDraft, path: "src/file.ts", count: "201" })
      .query,
  ).toBeNull();
  expect(
    validateGitReadDraft("compare", { ...defaultGitReadDraft, base: "main", head: "--bad" }).query,
  ).toBeNull();
});
it("submits typed single-path following and literal three-dot comparison refs", () => {
  expect(
    validateGitReadDraft("history", {
      ...defaultGitReadDraft,
      path: "src/file.ts",
      ref: "HEAD",
      followRenames: true,
    }).query,
  ).toEqual({ kind: "history", path: "src/file.ts", ref: "HEAD", followRenames: true, limit: 50 });
  expect(validateGitReadDraft("compare", { ...defaultGitReadDraft, base: "main" }).query).toEqual({
    kind: "compare",
    base: "main",
    head: "HEAD",
    limit: 50,
  });
});
