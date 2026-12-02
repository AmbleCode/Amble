import { describe, expect, test } from "vitest";
import type { HostProjectListItem } from "@/projects/host-project-model";
import { filterVisibleProjects, resolveVisibleProjectFilters } from "./visible-projects";

function project(viewKey: string): HostProjectListItem {
  return {
    viewKey,
    projectKey: null,
    projectName: viewKey,
    projectKind: "git",
    iconWorkingDir: `/repo/${viewKey}`,
    hosts: [
      {
        serverId: "host",
        projectId: viewKey,
        iconWorkingDir: `/repo/${viewKey}`,
        worktreeSupport: "supported",
      },
    ],
    workspaceKeys: [],
  };
}

const alpha = project("alpha");
const beta = project("beta");

describe("resolveVisibleProjectFilters", () => {
  test("reads an empty stored preference as every project", () => {
    expect(resolveVisibleProjectFilters([], new Set(["alpha", "beta"]))).toEqual([]);
  });

  test("keeps only the keys that still name a project in view", () => {
    expect(resolveVisibleProjectFilters(["alpha", "gone"], new Set(["alpha", "beta"]))).toEqual([
      "alpha",
    ]);
    expect(resolveVisibleProjectFilters(["alpha", "beta"], new Set(["alpha", "beta"]))).toEqual([
      "alpha",
      "beta",
    ]);
  });

  // Nothing deletes the stored keys, so a preference naming only projects on a computer
  // that has not connected yet must go inert rather than blank every project surface.
  test("goes inert instead of matching nothing", () => {
    expect(resolveVisibleProjectFilters(["alpha"], new Set(["beta"]))).toEqual([]);
    expect(resolveVisibleProjectFilters(["alpha"], new Set())).toEqual([]);
  });
});

describe("filterVisibleProjects", () => {
  test("keeps every project when nothing is pinned", () => {
    const scope = filterVisibleProjects({ projects: [alpha, beta], projectFilters: [] });
    expect(scope.projects).toEqual([alpha, beta]);
    expect(scope.projectFilters).toEqual([]);
  });

  test("keeps only the pinned projects", () => {
    const scope = filterVisibleProjects({ projects: [alpha, beta], projectFilters: ["beta"] });
    expect(scope.projects).toEqual([beta]);
    expect(scope.projectFilters).toEqual(["beta"]);
  });

  test("keeps everything when the pinned project is not in view", () => {
    const scope = filterVisibleProjects({ projects: [alpha, beta], projectFilters: ["elsewhere"] });
    expect(scope.projects).toEqual([alpha, beta]);
    expect(scope.projectFilters).toEqual([]);
  });

  test("keeps everything while no project has loaded yet", () => {
    expect(filterVisibleProjects({ projects: [], projectFilters: ["alpha"] }).projects).toEqual([]);
  });
});
