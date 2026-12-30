import { lstat, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { createNativeMetadataGateway } from "./filesystem.js";

const exists = (candidate: string) =>
  stat(candidate).then(
    () => true,
    () => false,
  );

/** The app root and its parents, stopping before the home folder and the filesystem root. */
function projectAncestors(root: string): string[] {
  const home = path.resolve(homedir());
  const directories = [root];
  for (let current = path.dirname(root); current !== path.dirname(current); ) {
    if (path.relative(current, home) === "") break;
    directories.push(current);
    current = path.dirname(current);
  }
  return directories;
}

async function declaresWorkspaces(directory: string): Promise<boolean> {
  if (await exists(path.join(directory, "pnpm-workspace.yaml"))) return true;
  try {
    const manifest = path.join(directory, "package.json");
    if ((await stat(manifest)).size > 256 * 1024) return false;
    return Boolean(JSON.parse(await readFile(manifest, "utf8")).workspaces);
  } catch {
    return false;
  }
}

/**
 * The folders dependencies may be installed in: the app root up to its repository, or up to its
 * package workspace when there is no repository. A project with neither stays in its own root.
 */
async function dependencyDirectories(root: string): Promise<string[]> {
  const ancestors = projectAncestors(root);
  for (const [index, directory] of ancestors.entries()) {
    // A worktree and a submodule keep `.git` as a file.
    const repository = await lstat(path.join(directory, ".git")).then(
      () => true,
      () => false,
    );
    if (repository) return ancestors.slice(0, index + 1);
  }
  for (let index = ancestors.length - 1; index > 0; index--) {
    if (await declaresWorkspaces(ancestors[index]!)) return ancestors.slice(0, index + 1);
  }
  return [root];
}

/**
 * Finds the installed Expo CLI the way Node does, so hoisted monorepo installs count. The result
 * is a canonical path inside the project: a link that leaves the repository is never executed.
 */
export async function resolveExpoCli(input: {
  root: string;
  authorize(): boolean;
}): Promise<string | null> {
  const root = await createNativeMetadataGateway(input.root, input.authorize).realpath(input.root);
  if (!root) return null;
  const directories = await dependencyDirectories(root);
  const fs = createNativeMetadataGateway(directories.at(-1)!, input.authorize);
  for (const directory of directories) {
    const expo = path.join(directory, "node_modules", "expo");
    if (!(await exists(path.join(expo, "package.json")))) continue;
    // The nearest install is the one the app builds against, so never look past it.
    return fs.realpath(path.join(expo, "bin", "cli"));
  }
  return null;
}
