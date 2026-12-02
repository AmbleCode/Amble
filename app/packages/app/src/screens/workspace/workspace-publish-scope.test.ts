import { describe, expect, it } from "vitest";
import { retainPublishWorkspaceDirectory } from "./workspace-publish-scope";

describe("Publish workspace scope", () => {
  it("keeps a project directory through a transient descriptor gap", () => {
    const current = retainPublishWorkspaceDirectory(null, {
      serverId: "host-a",
      workspaceId: "w-a",
      cwd: "/repo/a",
    });
    expect(
      retainPublishWorkspaceDirectory(current, {
        serverId: "host-a",
        workspaceId: "w-a",
        cwd: null,
      }),
    ).toEqual(current);
  });

  it("never carries a directory into another workspace or host", () => {
    const current = retainPublishWorkspaceDirectory(null, {
      serverId: "host-a",
      workspaceId: "w-a",
      cwd: "/repo/a",
    });
    expect(
      retainPublishWorkspaceDirectory(current, {
        serverId: "host-a",
        workspaceId: "w-b",
        cwd: null,
      }).cwd,
    ).toBe("");
    expect(
      retainPublishWorkspaceDirectory(current, {
        serverId: "host-b",
        workspaceId: "w-a",
        cwd: null,
      }).cwd,
    ).toBe("");
  });
});
