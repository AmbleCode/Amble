// Amble-only: the host project that holds Bots' own working folders. It is host storage that a
// workspace record has to point at, never one of the person's projects.
import { BOTS_PROJECT_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import {
  botStorageFolders,
  isBotProjectRoot,
  primeBotsFolderMarkers,
} from "../../../server/session/workspace-provisioning/song-bot-directory.js";
import type {
  PersistedProjectRecord,
  ProjectRegistry,
} from "../../../server/workspace-registry.js";
import { areEquivalentPaths } from "../../../utils/path.js";

/** The name people see wherever a Bot's own work names its project. */
export const BOTS_HOME_PROJECT_NAME = "Bots";

export function isBotsHomeProject(
  paseoHome: string,
  project: Pick<PersistedProjectRecord, "rootPath">,
): boolean {
  return isBotProjectRoot(paseoHome, project.rootPath);
}

/**
 * The saved project that holds Bots' folders, old and new. A computer that already has one keeps
 * using it for new Bots too, so the person never ends up with two.
 */
export async function botsHomeProject(
  paseoHome: string,
  projects: Pick<ProjectRegistry, "list">,
): Promise<PersistedProjectRecord | null> {
  await primeBotsFolderMarkers(paseoHome);
  const saved = (await projects.list()).filter(
    (project) => !project.archivedAt && isBotsHomeProject(paseoHome, project),
  );
  for (const folder of botStorageFolders(paseoHome)) {
    const found = saved.find((project) => areEquivalentPaths(project.rootPath, folder));
    if (found) return found;
  }
  return null;
}

/** `<home>/Bots` holds something Amble did not make, so a new Bot's folder went elsewhere. */
export function reportBotsFolderInUse(folder: string): void {
  console.warn(
    `${BOTS_PROJECT_DIAGNOSTIC_CODES.FOLDER_IN_USE}: ${folder} is not an Amble folder and was left alone; new Bot folders go in the earlier Bot folder`,
  );
}

/** A person cannot rename, re-icon or remove Bots storage as if it were their project. */
export async function assertNotBotsHomeProject(
  paseoHome: string,
  projects: Pick<ProjectRegistry, "get">,
  projectId: string,
): Promise<void> {
  const project = await projects.get(projectId);
  if (project && isBotsHomeProject(paseoHome, project)) throw new Error("Project not found");
}

/**
 * Names that project "Bots" on a computer that saved it under its folder's name. Only the shown
 * name changes: no folder, path or id moves, and a name the person chose is kept. It uses the
 * custom name so that refreshing a project from its folder does not bring the folder name back.
 */
export async function nameBotsHomeProjects(
  paseoHome: string,
  projects: Pick<ProjectRegistry, "list" | "update">,
): Promise<void> {
  for (const project of await projects.list()) {
    if (project.customName || !isBotsHomeProject(paseoHome, project)) continue;
    await projects.update(project.projectId, (current) =>
      current.customName
        ? current
        : { ...current, customName: BOTS_HOME_PROJECT_NAME, updatedAt: new Date().toISOString() },
    );
  }
}

/** A computer that cannot save the name still starts; the project keeps its folder name. */
export async function nameBotsHomeProjectsAtStartup(
  paseoHome: string,
  projects: Pick<ProjectRegistry, "list" | "update">,
  logger: { warn(details: object, message: string): void },
): Promise<void> {
  await primeBotsFolderMarkers(paseoHome);
  await nameBotsHomeProjects(paseoHome, projects).catch((error: unknown) => {
    logger.warn(
      { err: error, code: BOTS_PROJECT_DIAGNOSTIC_CODES.NAME_FAILED },
      "Could not name the Bots project",
    );
  });
}
