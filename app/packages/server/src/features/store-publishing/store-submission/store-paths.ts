// Host-local credential folder. Amble writes `.amble/store/`; projects saved by earlier
// builds keep their files under `.amble/store/`, which stays readable and excluded from git.
export const STORE_LOCAL_DIRECTORY = ".amble";
// COMPAT(amble-project-folder): read `.amble/store/` and exclude `.amble` from git until the
// supported installs have re-saved their credentials; remove after 2027-06-30.
export const LEGACY_STORE_LOCAL_DIRECTORY = ".amble";

/** Pathspecs that keep both credential folders out of every stage, status and commit. */
export const STORE_GIT_EXCLUDES = [
  `:(exclude)${STORE_LOCAL_DIRECTORY}`,
  `:(exclude)${LEGACY_STORE_LOCAL_DIRECTORY}`,
] as const;

interface StorePathEnvironment {
  exists(path: string): boolean;
  join(...parts: string[]): string;
}

/** Existing credential file: the `.amble/store/` copy wins, then a pre-rename `.amble/store/` one. */
export function findStoreFile(
  env: StorePathEnvironment,
  cwd: string,
  fileName: string,
): string | null {
  for (const directory of [STORE_LOCAL_DIRECTORY, LEGACY_STORE_LOCAL_DIRECTORY]) {
    const candidate = env.join(cwd, directory, "store", fileName);
    if (env.exists(candidate)) return candidate;
  }
  return null;
}

/** Contents of a credential file, trying the `.amble/store/` copy before a pre-rename one. */
export function readStoreFile(
  env: { readTextFile(path: string): string | null; join(...parts: string[]): string },
  cwd: string,
  fileName: string,
): string | null {
  for (const directory of [STORE_LOCAL_DIRECTORY, LEGACY_STORE_LOCAL_DIRECTORY]) {
    const raw = env.readTextFile(env.join(cwd, directory, "store", fileName));
    if (raw) return raw;
  }
  return null;
}
