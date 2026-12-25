/**
 * Host-owned project data folder. Files live under `.amble/`. Folders from earlier names are not
 * read (0.2.9 rename, no compatibility). See ADR 0117.
 */
export const PROJECT_DATA_DIRECTORY = ".amble";
export const PROJECT_DATA_DIRECTORIES = [PROJECT_DATA_DIRECTORY] as const;

export function projectDataPath(directory: string, relativePath: string): string {
  return `${directory}/${relativePath}`;
}

/** Candidate project-relative paths for `relativePath`, in lookup order. */
export function projectDataPaths(relativePath: string): string[] {
  return PROJECT_DATA_DIRECTORIES.map((directory) => projectDataPath(directory, relativePath));
}

/** The folder that holds a data file: always the current one. */
export function chooseProjectDataDirectory(_existing: readonly string[]): string {
  return PROJECT_DATA_DIRECTORY;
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

/** Folder for a project's regenerable Node toolchain, npm home and setup log. */
export function chooseToolDirectory(_exists: (relativePath: string) => boolean): string {
  return PROJECT_DATA_DIRECTORY;
}
