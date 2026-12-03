import type { ProjectRegistry } from "../workspace-registry.js";
import type { SkillCatalogProject } from "./internal/catalog.js";

function catalogProject(
  project: Awaited<ReturnType<ProjectRegistry["get"]>>,
): SkillCatalogProject | null {
  if (!project || project.archivedAt) return null;
  return {
    projectId: project.projectId,
    projectName: (project.customName ?? project.displayName).slice(0, 240),
    rootPath: project.rootPath,
  };
}

export async function listCatalogProjects(
  registry: Pick<ProjectRegistry, "list">,
): Promise<SkillCatalogProject[]> {
  return (await registry.list())
    .map(catalogProject)
    .filter((project): project is SkillCatalogProject => project !== null);
}

export async function resolveCatalogProject(
  registry: Pick<ProjectRegistry, "get">,
  projectId: string | undefined,
): Promise<SkillCatalogProject | undefined> {
  if (!projectId) return undefined;
  const project = catalogProject(await registry.get(projectId));
  if (!project || project.projectId !== projectId)
    throw new Error("SKILL_CATALOG_PROJECT_NOT_FOUND");
  return project;
}
