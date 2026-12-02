import { expect, test } from "vitest";
import type {
  SidebarProjectEntry,
  SidebarWorkspacePlacement,
} from "@/hooks/use-sidebar-workspaces-list";
import {
  buildLibraryProjects,
  filterLibraryProjects,
  libraryProjectComputers,
  resolveLibraryProjectOpenTarget,
} from "./model";

test("counts stable computers once and keeps all placements and workspaces available", () => {
  const host = {
    serverId: "host-a",
    projectId: "project-a",
    iconWorkingDir: "/project",
    worktreeSupport: "supported" as const,
  };
  const workspaces: SidebarWorkspacePlacement[] = Array.from({ length: 4 }, (_, index) => ({
    workspaceKey: `host-a:workspace-${index}`,
    serverId: "host-a",
    workspaceId: `workspace-${index}`,
    projectViewKey: "project",
    projectName: "Field Notes",
    projectKind: "git",
    workspaceKind: "worktree",
    name: `Branch ${index}`,
  }));
  const source: SidebarProjectEntry = {
    viewKey: "project",
    projectName: "Field Notes",
    projectKind: "git",
    iconWorkingDir: "/project",
    hosts: [
      host,
      host,
      { ...host, projectId: "project-a-second-placement" },
      host,
      { ...host, serverId: "host-b", projectId: "project-b" },
    ],
    workspaces,
  };
  const [project] = buildLibraryProjects({
    projects: [source],
    entries: new Map(),
    onlineServerIds: new Set(["host-a"]),
  });
  expect(libraryProjectComputers(project!).map((computer) => computer.serverId)).toEqual([
    "host-a",
    "host-b",
  ]);
  expect(project!.onlineHostCount).toBe(1);
  expect(project!.hosts).toHaveLength(5);
  expect(project!.hosts[2]!.projectId).toBe("project-a-second-placement");
  expect(project!.workspaceCount).toBe(4);
  expect(project!.workspaces.map((workspace) => workspace.workspaceId)).toEqual(
    workspaces.map((workspace) => workspace.workspaceId),
  );
  expect(resolveLibraryProjectOpenTarget(project!)).toMatchObject({ serverId: "host-a" });
  expect(
    filterLibraryProjects({
      projects: [project!],
      query: "Laptop",
      filter: "all",
      now: Date.now(),
      hostNamesByServerId: new Map([["host-b", "Laptop"]]),
    }),
  ).toEqual([project]);
});
