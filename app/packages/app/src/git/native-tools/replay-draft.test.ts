import { expect, it } from "vitest";
import { GitReplayPreviewSchema } from "@getpaseo/protocol/git-tools";
import { openGitReplayDraft, replayDraftError } from "./replay-draft";
import { createGitReplayDrafts, replayDraftKey } from "./replay-drafts";
const preview = () =>
  GitReplayPreviewSchema.parse({
    workspaceId: "workspace",
    previewId: "preview",
    previewToken: "f".repeat(64),
    branch: "feature",
    head: "a".repeat(40),
    upstreamOid: "b".repeat(40),
    ontoOid: "c".repeat(40),
    mergeBaseOid: "b".repeat(40),
    expiresAt: Date.now() + 300000,
    commits: [1, 2, 3].map((index) => ({
      commitId: String(index).repeat(64),
      oid: String(index).repeat(40),
      parents: ["b".repeat(40)],
      summary: `Commit ${index}`,
      originallyEmpty: false,
    })),
    startBlockedBy: [],
    runtime: { available: false, kind: "unavailable", reasonCode: "RUNTIME_UNQUALIFIED" },
    limits: { maxSteps: 200, maxEditorBytes: 65536 },
  });
it("preserves authored messages across reorder drop and hidden message actions", () => {
  const draft = openGitReplayDraft(preview());
  const id = "2".repeat(64);
  draft.edit(id, { kind: "reword", summary: "Exact summary", body: "Exact\nbody" });
  draft.move(id, -1);
  draft.edit(id, { kind: "drop" });
  expect(draft.getState()).toMatchObject({ dropped: 1, rewritten: 2 });
  draft.edit(id, { kind: "reword" });
  expect(draft.operation()).toMatchObject({
    kind: "replayPlanSave",
    steps: [
      { kind: "reword", commitId: id, summary: "Exact summary", body: "Exact\nbody" },
      { kind: "pick" },
      { kind: "pick" },
    ],
  });
  draft.close();
});
it("rejects missing duplicate or foreign host IDs and does not silently drop rows", () => {
  const source = preview();
  const draft = openGitReplayDraft(source);
  const rows = draft.getState().rows;
  expect(replayDraftError(source, rows.slice(1))).toContain("exactly once");
  expect(replayDraftError(source, [rows[0], rows[0], rows[2]])).toContain("exactly once");
  expect(
    replayDraftError(source, [{ ...rows[0], commitId: "9".repeat(64) }, rows[1], rows[2]]),
  ).toContain("exactly once");
});
it("rejects leading folds and folds across Edit until a kept target is established", () => {
  const draft = openGitReplayDraft(preview());
  draft.edit("1".repeat(64), { kind: "squash" });
  expect(draft.operation()).toBeNull();
  draft.edit("1".repeat(64), { kind: "edit" });
  draft.edit("2".repeat(64), { kind: "fixup" });
  expect(draft.operation()).toBeNull();
  draft.edit("2".repeat(64), { kind: "pick" });
  draft.edit("3".repeat(64), { kind: "fixup" });
  expect(draft.operation()).not.toBeNull();
});
it("validates the exact live message draft and the encoded aggregate before save", () => {
  const draft = openGitReplayDraft(preview());
  const rows = draft.getState().rows.map((row, index) => ({
    commitId: row.commitId,
    body: row.body,
    kind: "reword" as const,
    summary: index ? "Valid" : "   ",
  }));
  expect(draft.operation(rows)).toBeNull();
  expect(draft.getState().rows[0].summary).toBe("   ");
  const oversized = rows.map((row) => ({
    commitId: row.commitId,
    kind: row.kind,
    summary: "Valid",
    body: "\u00e9".repeat(20000),
  }));
  expect(draft.operation(oversized)).toBeNull();
  expect(draft.getState().error).toContain("complete plan");
});
it("restores authored ordering and messages with fresh host IDs only in the same pinned scope", () => {
  const source = preview();
  const store = createGitReplayDrafts();
  const key = replayDraftKey("host", "workspace", source);
  const draft = openGitReplayDraft(source, undefined, (rows) => store.save(key, rows));
  draft.edit("2".repeat(64), {
    kind: "reword",
    summary: "Keep my words",
    body: "Keep my description",
  });
  draft.move("2".repeat(64), -1);
  draft.close();
  const fresh = {
    ...source,
    previewId: "fresh",
    commits: source.commits.map((commit, index) =>
      Object.assign({}, commit, { commitId: String(index + 4).repeat(64) }),
    ),
  };
  const restored = openGitReplayDraft(fresh, store.read(key));
  expect(restored.getState().rows[0]).toMatchObject({
    commitId: "5".repeat(64),
    summary: "Keep my words",
    body: "Keep my description",
  });
  expect(store.read(replayDraftKey("peer", "workspace", fresh))).toBeUndefined();
  expect(store.read(replayDraftKey("host", "other", fresh))).toBeUndefined();
});
