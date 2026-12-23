/**
 * A computer keeps Bots' own working folders under one host storage project. It is not one of the
 * person's projects, so project pickers and project lists leave it out. The sidebar is not
 * filtered here: its workspaces are background ones and "Show background" still reveals them.
 *
 * Matched by folder, as the managed Chats project is: the app builds a project from its background
 * workspaces even when the computer leaves it out of the project list.
 */
const EARLIER_HOME = /\/bot\/Chords(\/bot-[0-9a-f]{40})?$/;
const BOT_FOLDER = /\/(Bots|bot\/Chords)\/bot-[0-9a-f]{40}$/;

const normalize = (path: string) => path.replaceAll("\\", "/").replace(/\/+$/, "");

/**
 * `Bots` is an ordinary word, so a project with that folder name counts only when every one of its
 * workspaces is a Bot folder. A person's own project called Bots stays listed.
 */
export function isBotsHomeProject(
  rootPath: string,
  workspaceDirectories: readonly string[],
): boolean {
  const root = normalize(rootPath);
  if (EARLIER_HOME.test(root) || BOT_FOLDER.test(root)) return true;
  if (!root.endsWith("/Bots") || workspaceDirectories.length === 0) return false;
  return workspaceDirectories.every((directory) => BOT_FOLDER.test(normalize(directory)));
}

/** The same question for one computer's copy of a project, as the computer's project list has it. */
export function isBotsHomeHost(host: {
  repoRoot: string;
  workspaces: ReadonlyArray<{ workspaceDirectory?: string | null }>;
}): boolean {
  const directories = host.workspaces.map((workspace) => workspace.workspaceDirectory ?? "");
  return isBotsHomeProject(host.repoRoot, directories);
}

export interface ListedProject {
  viewKey: string;
  iconWorkingDir: string;
  hosts: readonly { serverId: string; projectId: string }[];
}

export interface PlacedWorkspace {
  projectId: string | null;
  workspaceDirectory: string;
}

/** The view keys of the listed projects that are Bot storage. */
export function botsHomeViewKeys(
  projects: readonly ListedProject[],
  workspacesOf: (serverId: string) => Iterable<PlacedWorkspace>,
): string[] {
  return projects
    .filter((project) => {
      // Only a folder that could be Bot storage is worth reading workspaces for.
      const root = normalize(project.iconWorkingDir);
      if (!EARLIER_HOME.test(root) && !BOT_FOLDER.test(root) && !root.endsWith("/Bots"))
        return false;
      const directories = project.hosts.flatMap((host) =>
        [...workspacesOf(host.serverId)]
          .filter((workspace) => workspace.projectId === host.projectId)
          .map((workspace) => workspace.workspaceDirectory),
      );
      return isBotsHomeProject(project.iconWorkingDir, directories);
    })
    .map((project) => project.viewKey);
}
