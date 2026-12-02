// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { i18n } from "@/i18n/i18next";
import { describe, expect, it } from "vitest";
import type {
  SidebarProjectEntry,
  SidebarWorkspaceEntry,
  SidebarWorkspacePlacement,
} from "@/hooks/use-sidebar-workspaces-list";
import { buildSidebarProjection } from "./sidebar-projection";

function makeWorkspace(
  id: string,
  statusBucket: SidebarWorkspaceEntry["statusBucket"] = "done",
  labels: string[] = [],
  projectViewKey = "project",
) {
  const placement: SidebarWorkspacePlacement = {
    workspaceKey: `srv:${id}`,
    serverId: "srv",
    workspaceId: id,
    projectViewKey,
    projectName: "Project",
    projectKind: "git",
    workspaceKind: "worktree",
    name: id,
  };
  const entry: SidebarWorkspaceEntry = {
    ...placement,
    workspaceDirectory: "",
    workspaceDirectoryLabel: "",
    title: null,
    currentBranch: null,
    statusBucket,
    statusEnteredAt: null,
    archivingAt: null,
    diffStat: null,
    prHint: null,
    archiveHasUncommittedChanges: null,
    archiveUnpushedCommitCount: null,
    scripts: [],
    hasRunningScripts: false,
    labels,
  };
  return { placement, entry };
}

function makeProject(
  workspaces: SidebarWorkspacePlacement[],
  viewKey = "project",
): SidebarProjectEntry {
  return {
    viewKey,
    projectName: "Project",
    projectKind: "git",
    iconWorkingDir: `/repo/${viewKey}`,
    hosts: [
      {
        serverId: "srv",
        projectId: viewKey,
        iconWorkingDir: `/repo/${viewKey}`,
        worktreeSupport: "supported" as const,
      },
    ],
    workspaces,
  };
}

function projectionInput(options?: {
  groupMode?: "project" | "status" | "label" | "none";
  pinnedCollapsed?: boolean;
}) {
  const pinned = makeWorkspace("pinned", "running");
  const unpinned = makeWorkspace("unpinned", "needs_input");
  return {
    projects: [makeProject([pinned.placement, unpinned.placement])],
    pinnedKeys: {
      pinnedWorkspaceKeys: [pinned.placement.workspaceKey],
      pinnedAtByKey: { [pinned.placement.workspaceKey]: "2026-07-12T12:00:00.000Z" },
    },
    pinnedWorkspaceOrder: [],
    workspaceEntriesByKey: new Map([
      [pinned.entry.workspaceKey, pinned.entry],
      [unpinned.entry.workspaceKey, unpinned.entry],
    ]),
    projectNamesByViewKey: new Map([["project", "Project"]]),
    groupMode: options?.groupMode ?? ("project" as const),
    pinnedCollapsed: options?.pinnedCollapsed ?? false,
    collapsedProjectKeys: new Set<string>(),
    collapsedWorkspaceGroupKeys: new Set<string>(),
    t: i18n.t,
  };
}

/**
 * Two projects, one workspace each, both labelled — so every grouping mode puts rows from more
 * than one project on screen, and a mode that asked for fewer icons than it renders would show it.
 */
function twoProjectInput(groupMode: "project" | "status") {
  const first = makeWorkspace("first", "running", ["Urgent"], "project");
  const second = makeWorkspace("second", "needs_input", ["Backend"], "other-project");
  return {
    ...projectionInput({ groupMode }),
    projects: [makeProject([first.placement]), makeProject([second.placement], "other-project")],
    pinnedKeys: { pinnedWorkspaceKeys: [], pinnedAtByKey: {} },
    workspaceEntriesByKey: new Map([
      [first.entry.workspaceKey, first.entry],
      [second.entry.workspaceKey, second.entry],
    ]),
    projectNamesByViewKey: new Map([
      ["project", "Project"],
      ["other-project", "Other project"],
    ]),
  };
}

describe("buildSidebarProjection", () => {
  // The rule that outlived the bug it was written for: a project icon is fetched per project, so
  // whatever a mode groups by, the rows it produces can only reference projects already covered.
  for (const groupMode of ["project", "status"] as const) {
    it(`covers every row ${groupMode} grouping renders with a project icon target`, () => {
      const projection = buildSidebarProjection(twoProjectInput(groupMode));
      const covered = new Set(projection.projectIconTargets.map((target) => target.projectViewKey));

      // Every leading visual the sidebar can paint from this projection: pinned rows, grouped
      // rows, project headers and the rows under them.
      const renderedProjectViewKeys = new Set<string>();
      for (const entry of projection.pinnedGroups.pinnedChats) {
        renderedProjectViewKeys.add(entry.projectViewKey);
      }
      for (const group of projection.workspaceGroups) {
        for (const entry of group.rows) renderedProjectViewKeys.add(entry.projectViewKey);
      }
      for (const project of projection.pinnedGroups.unpinnedProjects) {
        renderedProjectViewKeys.add(project.viewKey);
        for (const entry of project.workspaces) renderedProjectViewKeys.add(entry.projectViewKey);
      }

      expect([...renderedProjectViewKeys].sort()).toEqual(["other-project", "project"]);
      expect([...renderedProjectViewKeys].filter((viewKey) => !covered.has(viewKey))).toEqual([]);
    });
  }

  it("uses one pin-aware projection for project rows and shortcut order", () => {
    const projection = buildSidebarProjection(projectionInput());

    expect(projection.pinnedGroups.pinnedChats.map((entry) => entry.workspaceId)).toEqual([
      "pinned",
    ]);
    const remainingProject = projection.pinnedGroups.unpinnedProjects[0];
    expect(remainingProject?.workspaces.map((entry) => entry.workspaceId)).toEqual(["unpinned"]);
    expect(projection.shortcutModel.shortcutTargets).toEqual([
      { serverId: "srv", workspaceId: "pinned" },
      { serverId: "srv", workspaceId: "unpinned" },
    ]);
  });

  it("keeps pinned chats above status groups and removes them from those groups", () => {
    const projection = buildSidebarProjection(projectionInput({ groupMode: "status" }));

    expect(projection.workspaceGroups.map((group) => group.key)).toEqual(["needs_input"]);
    expect(projection.workspaceGroups[0]?.rows.map((entry) => entry.workspaceId)).toEqual([
      "unpinned",
    ]);
    expect(projection.shortcutModel.shortcutTargets).toEqual([
      { serverId: "srv", workspaceId: "pinned" },
      { serverId: "srv", workspaceId: "unpinned" },
    ]);
  });

  it("does not number pinned chats while the pinned section is collapsed", () => {
    const projection = buildSidebarProjection(
      projectionInput({ groupMode: "status", pinnedCollapsed: true }),
    );

    expect(projection.shortcutModel.shortcutTargets).toEqual([
      { serverId: "srv", workspaceId: "unpinned" },
    ]);
  });
});

const workspaceId = (workspace: { workspaceId: string }) => workspace.workspaceId;

describe("label arrangements", () => {
  const a = makeWorkspace("a", "done", [" Zebra "]);
  const b = makeWorkspace("b", "done", ["Beta", "Alpha"]);
  const c = makeWorkspace("c", "done", ["alpha"]);
  const d = makeWorkspace("d");
  function input() {
    return {
      ...projectionInput(),
      projects: [makeProject([d.placement, a.placement, b.placement, c.placement])],
      pinnedKeys: { pinnedWorkspaceKeys: [], pinnedAtByKey: {} },
      workspaceEntriesByKey: new Map([a, b, c, d].map(({ entry }) => [entry.workspaceKey, entry])),
    };
  }
  it("sorts inside projects without mutating manual order and matches shortcuts", () => {
    const original = input();
    const result = buildSidebarProjection({ ...original, workspaceSort: "label" });
    expect(result.pinnedGroups.unpinnedProjects[0].workspaces.map(workspaceId)).toEqual([
      "b",
      "c",
      "a",
      "d",
    ]);
    expect(result.shortcutModel.shortcutTargets.map(workspaceId)).toEqual(["b", "c", "a", "d"]);
    expect(original.projects[0].workspaces.map(workspaceId)).toEqual(["d", "a", "b", "c"]);
    expect(buildSidebarProjection(original).pinnedGroups.unpinnedProjects[0].workspaces).toEqual(
      original.projects[0].workspaces,
    );
  });
  it("allows projects to independently enable or disable labels without changing manual orders", () => {
    const original = input();
    const other = makeProject([...original.projects[0].workspaces], "other");
    const result = buildSidebarProjection({
      ...original,
      projects: [...original.projects, other],
      workspaceSort: "label",
      projectLabelGrouping: { project: true, other: false },
    });
    expect(
      result.pinnedGroups.unpinnedProjects.map((project) => project.workspaces.map(workspaceId)),
    ).toEqual([
      ["b", "c", "a", "d"],
      ["d", "a", "b", "c"],
    ]);
  });
  it("groups case-insensitive labels once using the alphabetical first label, with unlabelled last", () => {
    const result = buildSidebarProjection({ ...input(), groupMode: "label" });
    expect(result.workspaceGroups.map((g) => g.key)).toEqual([
      "label:alpha",
      "label:zebra",
      "label:",
    ]);
    expect(result.workspaceGroups.map((group) => group.rows.map(workspaceId))).toEqual([
      ["b", "c"],
      ["a"],
      ["d"],
    ]);
    expect(result.shortcutModel.shortcutTargets.map(workspaceId)).toEqual(["b", "c", "a", "d"]);
  });
  it("keeps a collapsed label group out of the shortcut walk", () => {
    const result = buildSidebarProjection({
      ...input(),
      groupMode: "label",
      collapsedWorkspaceGroupKeys: new Set(["label:zebra"]),
    });
    expect(result.shortcutModel.shortcutTargets.map(workspaceId)).toEqual(["b", "c", "d"]);
  });
  it("flat mode ignores stale collapse state and preserves pins", () => {
    const result = buildSidebarProjection({
      ...input(),
      groupMode: "none",
      collapsedWorkspaceGroupKeys: new Set(["ungrouped"]),
      pinnedKeys: { pinnedWorkspaceKeys: ["srv:a"], pinnedAtByKey: { "srv:a": "2026-10-03" } },
    });
    expect(result.workspaceGroups[0].leading.kind).toBe("none");
    expect(result.workspaceGroups[0].rows.map(workspaceId)).toEqual(["b", "c", "d"]);
    expect(result.shortcutModel.shortcutTargets.map(workspaceId)).toEqual(["a", "b", "c", "d"]);
  });
});
