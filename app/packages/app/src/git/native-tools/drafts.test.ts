import { expect, test, vi } from "vitest";
import { createGitCommitDrafts } from "./drafts";
import { commitScopeKey, emptyCommitDraft } from "./commit-model";
import { openGitToolsModel, type GitToolsPort } from "./model";
import type { GitToolsSnapshot } from "@getpaseo/protocol/git-tools";

const snapshot: GitToolsSnapshot = {
  workspaceId: "w",
  head: "a".repeat(40),
  stateToken: "b".repeat(40),
  branch: "main",
  stagedCount: 0,
  files: [],
  branches: [],
  tags: [],
  stashes: [],
  remotes: [],
  history: [],
  reflog: [],
  inProgress: null,
};
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
test("session drafts survive remounts and stay separate by host and workspace", () => {
  const drafts = createGitCommitDrafts();
  const key = commitScopeKey("host", "w");
  const draft = { summary: "Keep", body: "Exact\nbody", amend: true };
  drafts.save(key, draft);
  expect(drafts.read(key)).toEqual(draft);
  expect(drafts.read(commitScopeKey("other", "w"))).toEqual(emptyCommitDraft);
  expect(drafts.read(commitScopeKey("host", "other"))).toEqual(emptyCommitDraft);
  drafts.save(key, emptyCommitDraft);
  expect(drafts.read(key)).toEqual(emptyCommitDraft);
});
test("late commit completion cannot erase a draft edited through the compact adapter", async () => {
  const drafts = createGitCommitDrafts();
  const key = "host/w";
  drafts.save(key, { ...emptyCommitDraft, summary: "Submitted" });
  let complete!: (value: { snapshot: GitToolsSnapshot; outcome: "completed" }) => void;
  const result = new Promise<{ snapshot: GitToolsSnapshot; outcome: "completed" }>((resolve) => {
    complete = resolve;
  });
  const port: GitToolsPort = {
    snapshot: vi.fn().mockResolvedValue(snapshot),
    diff: vi.fn(),
    execute: vi.fn().mockReturnValue(result),
    changed() {},
  };
  const read = () => drafts.read(key);
  const save = (draft: typeof emptyCommitDraft) => drafts.save(key, draft);
  const desktop = openGitToolsModel(read(), save, undefined, read);
  desktop.configure({ active: true, connected: true, supported: true, port });
  await flush();
  const commit = desktop.execute({ kind: "commit", summary: "Submitted" });
  const compact = openGitToolsModel(read(), save, undefined, read);
  compact.editDraft({ ...emptyCommitDraft, summary: "Next draft" });
  complete({ snapshot, outcome: "completed" });
  await commit;
  expect(read().summary).toBe("Next draft");
  desktop.configure({ active: false, connected: true, supported: true, port });
  desktop.configure({ active: true, connected: true, supported: true, port });
  expect(desktop.getState().draft.summary).toBe("Next draft");
  expect(desktop.getState().draftReset).toBeGreaterThan(0);
  desktop.close();
  compact.close();
});
