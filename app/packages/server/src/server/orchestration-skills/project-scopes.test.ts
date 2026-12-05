import { describe, expect, it } from "vitest";
import type { PersistedProjectRecord, ProjectRegistry } from "../workspace-registry.js";
import { listCatalogProjects, resolveCatalogProject } from "./project-scopes.js";

function project(projectId: string, archivedAt: string | null = null): PersistedProjectRecord {
  return {
    projectId,
    rootPath: `/registered/${projectId}`,
    kind: "non_git",
    displayName: projectId,
    projectKey: null,
    customName: null,
    customIconRevision: null,
    createdAt: "2026-09-23T00:00:00.000Z",
    updatedAt: "2026-09-23T00:00:00.000Z",
    archivedAt,
  };
}

describe("registered project skill scopes", () => {
  const active = project("active");
  const archived = project("archived", "2026-09-23T00:00:00.000Z");
  const registry: Pick<ProjectRegistry, "get" | "list"> = {
    list: async () => [active, archived],
    get: async (id) => [active, archived].find((value) => value.projectId === id) ?? null,
  };

  it("only lists active registered roots and never accepts a client root path", async () => {
    expect(await listCatalogProjects(registry)).toEqual([
      { projectId: "active", projectName: "active", rootPath: "/registered/active" },
    ]);
    expect(await resolveCatalogProject(registry, "active")).toEqual({
      projectId: "active",
      projectName: "active",
      rootPath: "/registered/active",
    });
    await expect(resolveCatalogProject(registry, "archived")).rejects.toThrow(
      "SKILL_CATALOG_PROJECT_NOT_FOUND",
    );
    await expect(resolveCatalogProject(registry, "/arbitrary/path")).rejects.toThrow(
      "SKILL_CATALOG_PROJECT_NOT_FOUND",
    );
    expect(await resolveCatalogProject(registry, undefined)).toBeUndefined();
  });
});
