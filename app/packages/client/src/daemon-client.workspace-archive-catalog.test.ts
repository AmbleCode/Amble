import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";

const entry = {
  id: "archived",
  projectId: "p",
  name: "Saved work",
  workspaceKind: "worktree",
  branch: "topic",
  archivedAt: "2026-10-10T12:00:00.000Z",
};
const payload = {
  entries: [],
  emptyProjects: [],
  archivedEntries: [entry],
  pageInfo: { hasMore: false, nextCursor: null, prevCursor: null },
};
function fixture(features: object = {}, reply: unknown = payload) {
  const client: DaemonClient = Object.create(DaemonClient.prototype);
  const fetch = vi.fn(async () => reply);
  Object.assign(client, { lastServerInfoMessage: { features }, fetchWorkspaces: fetch });
  return { client, fetch };
}
test("old/missing/false archive capability never dispatches an archive request", async () => {
  for (const features of [
    {},
    { gitTools: true },
    { gitToolsWorktreeArchiveManagement: false },
    { gitToolsWorktreeArchiveManagement: true },
  ]) {
    const f = fixture(features);
    await expect(f.client.fetchArchivedWorkspaces({ workspaceId: "source" })).rejects.toThrow(
      "HOST_UPDATE_REQUIRED",
    );
    expect(f.fetch).not.toHaveBeenCalled();
  }
});
test("archive SDK uses the existing bounded directory request and retains a metadata-only result", async () => {
  const f = fixture({ gitTools: true, gitToolsWorktreeArchiveManagement: true });
  const result = await f.client.fetchArchivedWorkspaces({
    workspaceId: "source",
    page: { limit: 2, cursor: "cursor" },
  });
  expect(f.fetch).toHaveBeenCalledWith({
    filter: { archivedForWorkspaceId: "source" },
    page: { limit: 2, cursor: "cursor" },
    requestId: undefined,
  });
  expect(result).toEqual({ entries: [entry], pageInfo: payload.pageInfo });
});
test("archive SDK refuses absent, malformed, over-limit, foreign-shaped and active-directory replies", async () => {
  for (const reply of [
    { ...payload, archivedEntries: undefined },
    { ...payload, archivedEntries: [{ ...entry, archivedAt: null }] },
    { ...payload, archivedEntries: [{ ...entry, cwd: "/private/path" }] },
    { ...payload, archivedEntries: Array(201).fill(entry) },
    { ...payload, entries: [{}] },
    { ...payload, emptyProjects: [{}] },
  ]) {
    const f = fixture({ gitTools: true, gitToolsWorktreeArchiveManagement: true }, reply);
    await expect(f.client.fetchArchivedWorkspaces({ workspaceId: "source" })).rejects.toThrow(
      "INVALID_READ_RESULT",
    );
  }
});
