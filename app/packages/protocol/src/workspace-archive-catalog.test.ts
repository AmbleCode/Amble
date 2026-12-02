import { expect, test } from "vitest";
import {
  ArchivedWorkspaceEntrySchema,
  FetchWorkspacesRequestMessageSchema,
  FetchWorkspacesResponseMessageSchema,
} from "./messages.js";
test("archive wire addition keeps active-only and old response shapes compatible", () => {
  const old = FetchWorkspacesRequestMessageSchema.parse({
    type: "fetch_workspaces_request",
    requestId: "old",
    filter: { projectId: "p" },
  });
  expect(old.filter?.archivedForWorkspaceId).toBeUndefined();
  const response = FetchWorkspacesResponseMessageSchema.parse({
    type: "fetch_workspaces_response",
    payload: {
      requestId: "old",
      entries: [],
      pageInfo: { hasMore: false, nextCursor: null, prevCursor: null },
    },
  });
  expect(response.payload.archivedEntries).toBeUndefined();
  expect(
    FetchWorkspacesRequestMessageSchema.safeParse({
      ...old,
      filter: { archivedForWorkspaceId: "" },
    }).success,
  ).toBe(false);
  expect(
    FetchWorkspacesRequestMessageSchema.safeParse({ ...old, page: { limit: 201 } }).success,
  ).toBe(false);
});
test("archive metadata refuses path-bearing extras and non-archive shapes", () => {
  const entry = {
    id: "a",
    projectId: "p",
    name: "Saved work",
    workspaceKind: "worktree",
    branch: null,
    archivedAt: "2026-10-10T12:00:00.000Z",
  };
  expect(ArchivedWorkspaceEntrySchema.parse(entry)).toEqual(entry);
  expect(ArchivedWorkspaceEntrySchema.safeParse({ ...entry, cwd: "/private/a" }).success).toBe(
    false,
  );
  expect(ArchivedWorkspaceEntrySchema.safeParse({ ...entry, archivedAt: null }).success).toBe(
    false,
  );
});
