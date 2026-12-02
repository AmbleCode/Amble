import { describe, expect, it } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import type { SidebarWorkspacePlacement } from "@/hooks/use-sidebar-workspaces-list";
import { filterPreparedWorkspacePlacements, selectLaunchService } from "./catalog";

function service(scriptName: string): WorkspaceScriptPayload {
  return { scriptName, type: "service" } as unknown as WorkspaceScriptPayload;
}

function hook(scriptName: string): WorkspaceScriptPayload {
  return { scriptName, type: "script" } as unknown as WorkspaceScriptPayload;
}

function app(
  name: string,
  key: string,
  workspaceKind = "local_checkout",
  projectViewKey = key,
): SidebarWorkspacePlacement {
  return {
    workspaceKey: key,
    projectViewKey,
    projectName: name,
    serverId: "srv-1",
    workspaceId: key,
    workspaceKind,
  } as unknown as SidebarWorkspacePlacement;
}

const byId =
  (scripts: Record<string, WorkspaceScriptPayload[]>) => (serverId: string, id: string) =>
    scripts[id] ? { scripts: scripts[id] } : null;

describe("selectLaunchService", () => {
  it("prefers a named preview service over a lone unnamed one", () => {
    const chosen = selectLaunchService([service("backend"), service("preview")]);
    expect(chosen?.scriptName).toBe("preview");
  });

  it("rejects an ambiguous pair that has no preview alias", () => {
    expect(selectLaunchService([service("backend"), service("worker")])).toBeUndefined();
  });
});

describe("filterPreparedWorkspacePlacements", () => {
  it("keeps a project whose saved preview service is a service script", () => {
    const placements = [app("ConciergePlanner", "p1"), app("AmbleCode", "p2")];
    const result = filterPreparedWorkspacePlacements(
      placements,
      byId({ p1: [service("preview")], p2: [service("backend"), service("preview")] }),
    );
    expect(result.map((p) => p.projectName)).toEqual(["ConciergePlanner", "AmbleCode"]);
  });

  it("keeps a workspace only after its scripts hydrate", () => {
    const placements = [app("ConciergePlanner", "p1")];
    expect(filterPreparedWorkspacePlacements(placements, byId({}))).toEqual([]);
    expect(
      filterPreparedWorkspacePlacements(placements, byId({ p1: [service("preview")] })),
    ).toHaveLength(1);
  });

  it("drops a workspace whose only saved script is not a service", () => {
    const placements = [app("Notes", "p1")];
    expect(filterPreparedWorkspacePlacements(placements, byId({ p1: [hook("build")] }))).toEqual(
      [],
    );
  });

  it("lists one tile per project, preferring the primary checkout", () => {
    const placements = [
      app("ConciergePlanner", "task", "task_worktree", "project:concierge"),
      app("ConciergePlanner", "primary", "local_checkout", "project:concierge"),
    ];
    const result = filterPreparedWorkspacePlacements(
      placements,
      byId({ task: [service("preview")], primary: [service("preview")] }),
    );
    expect(result).toHaveLength(1);
    expect(result[0].workspaceId).toBe("primary");
  });
});
