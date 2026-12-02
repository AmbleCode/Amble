import { expect, test } from "vitest";
import { WorkspaceCreateRequestSchema } from "./messages.js";
const request = (source: unknown) => ({
  type: "workspace.create.request",
  requestId: "chat",
  source,
});
test("chat allocation accepts no client-selected filesystem authority", () => {
  expect(WorkspaceCreateRequestSchema.safeParse(request({ kind: "chat" })).success).toBe(true);
  for (const fields of [{ path: "/outside" }, { projectId: "other" }, { cwd: "/outside" }]) {
    expect(
      WorkspaceCreateRequestSchema.safeParse(request({ kind: "chat", ...fields })).success,
    ).toBe(false);
  }
});
test("existing directory and worktree clients remain supported; unknown sources fail closed", () => {
  expect(
    WorkspaceCreateRequestSchema.safeParse(request({ kind: "directory", path: "/project" }))
      .success,
  ).toBe(true);
  expect(
    WorkspaceCreateRequestSchema.safeParse(request({ kind: "worktree", projectId: "project" }))
      .success,
  ).toBe(true);
  expect(WorkspaceCreateRequestSchema.safeParse(request({ kind: "unknown" })).success).toBe(false);
});
