import { expect, it } from "vitest";
import {
  currentGitStashIdentity,
  emptyGitStashSelection,
  gitStashReadKey,
  selectGitStash,
} from "./stash-selection";

it("keeps the selected immutable stash after insertion changes its displayed index", () => {
  const oid = "a".repeat(40);
  const selection = selectGitStash(emptyGitStashSelection, oid);
  expect(
    currentGitStashIdentity(selection.oid, [
      { oid: "b".repeat(40), index: 0, subject: "New entry" },
      { oid, index: 1, subject: "Selected entry" },
    ]),
  ).toEqual({ oid, index: 1 });
  expect(
    currentGitStashIdentity(selection.oid, [
      { oid: "b".repeat(40), index: 0, subject: "Another entry" },
    ]),
  ).toBeNull();
  expect(selection.oid).toBe(oid);
});

it("refuses an ambiguous duplicate object rather than silently choosing a mutable index", () => {
  const oid = "a".repeat(40);
  expect(
    currentGitStashIdentity(oid, [
      { oid, index: 0, subject: "First reference" },
      { oid, index: 1, subject: "Second reference" },
    ]),
  ).toBeNull();
});

it("retains same-object review work but resets the file basis for another object", () => {
  const selection = {
    oid: "a".repeat(40),
    side: "working" as const,
    path: "selected.txt",
    reviewOpen: false,
  };
  expect(selectGitStash(selection, selection.oid)).toEqual({ ...selection, reviewOpen: true });
  expect(selectGitStash(selection, "b".repeat(40))).toEqual({
    oid: "b".repeat(40),
    side: "index",
    path: null,
    reviewOpen: true,
  });
  expect(gitStashReadKey("host/workspace", selection)).not.toBe(
    gitStashReadKey("other/workspace", selection),
  );
  expect(gitStashReadKey("host/workspace", selection)).not.toBe(
    gitStashReadKey("host/workspace", { ...selection, side: "index" }),
  );
});

it("fences stash reads by scope, immutable object, component and selected path", () => {
  const current = {
    oid: "a".repeat(40),
    side: "working" as const,
    path: "selected.txt",
    reviewOpen: true,
  };
  const key = gitStashReadKey("host/workspace", current);
  expect(key).not.toBe(gitStashReadKey("other/workspace", current));
  expect(key).not.toBe(gitStashReadKey("host/workspace", { ...current, oid: "b".repeat(40) }));
  expect(key).not.toBe(gitStashReadKey("host/workspace", { ...current, side: "untracked" }));
  expect(key).not.toBe(gitStashReadKey("host/workspace", { ...current, path: "another.txt" }));
  expect(key).toBe(gitStashReadKey("host/workspace", { ...current, reviewOpen: false }));
});
