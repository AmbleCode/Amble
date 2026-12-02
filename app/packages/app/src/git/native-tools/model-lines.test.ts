import { expect, it, vi } from "vitest";
import type { GitToolsDiff, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { openGitToolsModel, type GitToolsPort } from "./model";
import { emptyCommitDraft } from "./commit-model";
const snapshot: GitToolsSnapshot = {
  workspaceId: "workspace",
  head: "a".repeat(40),
  stateToken: "b".repeat(40),
  branch: "main",
  stagedCount: 0,
  files: [],
  branches: [],
  stashes: [],
  tags: [],
  remotes: [],
  history: [],
  reflog: [],
  inProgress: null,
};
const initialDiff: GitToolsDiff = {
  workspaceId: "workspace",
  path: "file.ts",
  side: "working",
  diffToken: "c".repeat(40),
  text: "@@ -1 +1 @@\n-old\n+new",
  hunks: [
    {
      id: "d".repeat(40),
      header: "@@ -1 +1 @@",
      lines: [
        { id: "e".repeat(64), kind: "remove", text: "old", oldLine: 1 },
        { id: "f".repeat(64), kind: "add", text: "new", newLine: 1 },
      ],
    },
  ],
};
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
function setup() {
  let diff = initialDiff;
  const port: GitToolsPort = {
    snapshot: vi.fn().mockResolvedValue(snapshot),
    diff: vi.fn(async (path, side) => ({ ...diff, path, side })),
    execute: vi.fn().mockResolvedValue({ snapshot, outcome: "completed" }),
    changed: vi.fn(),
  };
  const model = openGitToolsModel(
    { ...emptyCommitDraft, summary: "Preserved authored draft" },
    undefined,
    undefined,
    undefined,
    '["host","workspace"]',
  );
  const config = {
    active: true,
    connected: true,
    supported: true,
    port,
    lineSelectionSupported: true,
    discardSupported: true,
    authorityKey: "owner",
  };
  model.configure(config);
  return {
    model,
    port,
    config,
    setDiff: (next: GitToolsDiff) => {
      diff = next;
    },
  };
}
it("retains a same-token selection, then retires it on token and side changes", async () => {
  const { model, setDiff } = setup();
  await flush();
  model.selectFile("file.ts", "working");
  await flush();
  expect(model.toggleLine("invented")).toBe(false);
  expect(model.toggleLine("f".repeat(64))).toBe(true);
  await model.refresh();
  await flush();
  expect(model.getState().selectedLineIds).toEqual(["f".repeat(64)]);
  setDiff({ ...initialDiff, diffToken: "9".repeat(40) });
  await model.refresh();
  await flush();
  expect(model.getState().selectedLineIds).toEqual([]);
  model.toggleLine("e".repeat(64));
  model.selectFile("file.ts", "staged");
  expect(model.getState().selectedLineIds).toEqual([]);
  model.close();
});
it("purges selected source on same-workspace authority retirement and retains the draft", async () => {
  const { model, config } = setup();
  await flush();
  model.selectFile("file.ts", "working");
  await flush();
  model.toggleLine("f".repeat(64));
  model.configure({ ...config, authorityKey: "developer-same-read-write" });
  expect(model.getState().selectedLineIds).toEqual([]);
  expect(model.getState().diff).toBeNull();
  expect(model.getState().draft.summary).toBe("Preserved authored draft");
  model.close();
});
it("uses independent gates and sends only host IDs plus mandatory current guards", async () => {
  const { model, port, config } = setup();
  model.configure({ ...config, lineSelectionSupported: false });
  await flush();
  model.selectFile("file.ts", "working");
  await flush();
  expect(model.toggleLine("f".repeat(64))).toBe(true);
  expect(
    await model.execute({
      kind: "stageLines",
      path: "file.ts",
      diffToken: initialDiff.diffToken,
      lineIds: ["f".repeat(64)],
    }),
  ).toBe(false);
  expect(port.execute).not.toHaveBeenCalled();
  const operation = {
    kind: "discardLines" as const,
    path: "file.ts",
    diffToken: initialDiff.diffToken,
    lineIds: ["f".repeat(64)],
    confirm: true as const,
  };
  expect(await model.execute(operation)).toBe(true);
  expect(port.execute).toHaveBeenCalledWith(operation, {
    expectedHead: snapshot.head,
    expectedState: snapshot.stateToken,
  });
  expect(model.getState().draft.summary).toBe("Preserved authored draft");
  model.close();
});
it("removes stale selections and keeps an unsupported diff read-only after host rejection", async () => {
  const { model, port } = setup();
  await flush();
  model.selectFile("file.ts", "working");
  await flush();
  model.toggleLine("f".repeat(64));
  vi.mocked(port.execute).mockRejectedValue(
    Object.assign(new Error("opaque RPC failure"), { code: "GIT_TOOLS_STALE_DIFF" }),
  );
  const operation = {
    kind: "stageLines" as const,
    path: "file.ts",
    diffToken: initialDiff.diffToken,
    lineIds: ["f".repeat(64)],
  };
  expect(await model.execute(operation)).toBe(false);
  await flush();
  expect(model.getState().selectedLineIds).toEqual([]);
  expect(model.getState().notice).toContain("diff changed");
  vi.mocked(port.execute).mockRejectedValue(
    Object.assign(new Error("opaque RPC failure"), { code: "GIT_TOOLS_LINE_UNSUPPORTED" }),
  );
  expect(await model.execute(operation)).toBe(false);
  await flush();
  expect(model.getState().lineSelectionUnavailable).toBe(true);
  expect(model.toggleLine("f".repeat(64))).toBe(false);
  model.close();
});
