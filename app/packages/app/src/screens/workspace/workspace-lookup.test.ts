import { describe, expect, it, vi } from "vitest";
import { lookupWorkspaceById } from "./workspace-lookup";

function payloadEntry(id: string) {
  return {
    id,
    projectId: "project-1",
    projectDisplayName: "Project",
    projectRootPath: "/repo/project",
    workspaceDirectory: "/repo/project",
    projectKind: "git",
    workspaceKind: "local_checkout",
    name: id,
    status: "done",
    activityAt: null,
    diffStat: null,
    scripts: [],
  };
}

function clientReturning(entries: ReturnType<typeof payloadEntry>[]) {
  return { fetchWorkspaces: vi.fn(async () => ({ entries })) } as never;
}

describe("lookupWorkspaceById", () => {
  it("finds the exact workspace through the existing directory query filter", async () => {
    const client = clientReturning([payloadEntry("ws-1x"), payloadEntry("ws-1")]);
    const result = await lookupWorkspaceById(client, "ws-1");
    expect(result.kind).toBe("found");
    if (result.kind === "found") expect(result.workspace.id).toBe("ws-1");
    expect(
      (client as { fetchWorkspaces: ReturnType<typeof vi.fn> }).fetchWorkspaces,
    ).toHaveBeenCalledWith({
      filter: { query: "ws-1" },
    });
  });

  it("reports notFound when the host has no workspace with that id (substring matches do not count)", async () => {
    expect((await lookupWorkspaceById(clientReturning([payloadEntry("ws-10")]), "ws-1")).kind).toBe(
      "notFound",
    );
    expect((await lookupWorkspaceById(clientReturning([]), "ws-1")).kind).toBe("notFound");
  });

  it("reports unavailable when the host cannot answer so the caller refreshes the directory", async () => {
    const client = {
      fetchWorkspaces: vi.fn(async () => {
        throw new Error("rpc_error: unsupported");
      }),
    } as never;
    expect((await lookupWorkspaceById(client, "ws-1")).kind).toBe("unavailable");
  });

  it("works against an older host that ignores the filter and returns its whole directory", async () => {
    const client = clientReturning([payloadEntry("a"), payloadEntry("ws-1"), payloadEntry("b")]);
    const result = await lookupWorkspaceById(client, "ws-1");
    expect(result.kind).toBe("found");
  });
});
