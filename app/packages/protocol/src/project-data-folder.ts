/**
 * Host-owned project data folder. New files live under `.amble/`; projects saved by earlier builds
 * keep theirs under `.amble/`. A file stays where it already lives, so a repository that commits it
 * sees no move, and an older peer keeps finding it. See ADR 0117.
 */
export const PROJECT_DATA_DIRECTORY = ".amble";
// COMPAT(amble-project-folder): read and keep writing existing `.amble/` files; remove after 2027-06-30.
export const LEGACY_PROJECT_DATA_DIRECTORY = ".amble";
/** Lookup order: the current folder wins when both hold the file. */
export const PROJECT_DATA_DIRECTORIES = [
  PROJECT_DATA_DIRECTORY,
  LEGACY_PROJECT_DATA_DIRECTORY,
] as const;

export function projectDataPath(directory: string, relativePath: string): string {
  return `${directory}/${relativePath}`;
}

/** Candidate project-relative paths for `relativePath`, in lookup order. */
export function projectDataPaths(relativePath: string): string[] {
  return PROJECT_DATA_DIRECTORIES.map((directory) => projectDataPath(directory, relativePath));
}

/** Directory that currently holds a data file, or the current folder when the file is new. */
export function chooseProjectDataDirectory(existing: readonly string[]): string {
  return (
    PROJECT_DATA_DIRECTORIES.find((directory) => existing.includes(directory)) ??
    PROJECT_DATA_DIRECTORY
  );
}

/**
 * Run `read` against `relativePath` under each data folder in lookup order. Only a missing file
 * (`ENOENT`) moves on to the next folder; any other failure surfaces unchanged.
 */
export async function readProjectData<T>(
  relativePath: string,
  read: (path: string) => Promise<T>,
): Promise<T> {
  let missing: unknown;
  for (const path of projectDataPaths(relativePath)) {
    try {
      return await read(path);
    } catch (error) {
      if ((error as { code?: string } | null)?.code !== "ENOENT") throw error;
      missing = error;
    }
  }
  throw missing;
}

/**
 * Folder for a project's regenerable Node toolchain, npm home and setup log. A project that already
 * holds one under `.amble/` keeps using it; every other project gets `.amble/`.
 */
export function chooseToolDirectory(exists: (relativePath: string) => boolean): string {
  return exists(`${LEGACY_PROJECT_DATA_DIRECTORY}/tools`) ||
    exists(`${LEGACY_PROJECT_DATA_DIRECTORY}/runtime`)
    ? LEGACY_PROJECT_DATA_DIRECTORY
    : PROJECT_DATA_DIRECTORY;
}
