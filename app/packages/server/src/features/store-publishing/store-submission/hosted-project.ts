import { LEGACY_STORE_LOCAL_DIRECTORY, STORE_LOCAL_DIRECTORY } from "./store-paths.js";

interface HostedProjectEnvironment {
  readTextFile(path: string): string | null;
  exists(path: string): boolean;
  join(...parts: string[]): string;
  realPath?(path: string): string | null;
}

/** Amble's per-project folders, including the one from earlier builds. */
const KEY_FOLDERS = [STORE_LOCAL_DIRECTORY, LEGACY_STORE_LOCAL_DIRECTORY];

/**
 * A project-relative folder a hosting CLI may upload: inside the project, not the project
 * itself, and not a dot folder. Uploading the project folder would publish saved keys.
 */
function folderSegments(path: string): string[] | null {
  if (/^([A-Za-z]:|[\\/])/.test(path)) return null;
  const segments = path.split(/[\\/]+/).filter((part) => part !== "" && part !== ".");
  if (segments.length === 0 || segments.some((part) => part === ".." || /^[.-]/.test(part)))
    return null;
  return segments;
}

/** What hosting integrations may read from a project to name their destination. */
export function hostedProject(env: HostedProjectEnvironment, cwd: string) {
  return {
    read: (path: string) => env.readTextFile(env.join(cwd, path)),
    exists: (path: string) => env.exists(env.join(cwd, path)),
    holdsSavedKeys: () => KEY_FOLDERS.some((folder) => env.exists(env.join(cwd, folder, "store"))),
    isPublishableFolder(path: string): boolean {
      const segments = folderSegments(path);
      if (!segments) return false;
      // A link inside the project may point anywhere, so compare resolved paths.
      const root = env.realPath?.(cwd);
      const target = env.realPath?.(env.join(cwd, ...segments));
      if (!root || !target) return false;
      const normalize = (value: string) => value.replace(/\\/g, "/").replace(/\/+$/, "");
      const base = `${normalize(root)}/`;
      const resolved = normalize(target);
      if (!resolved.startsWith(base)) return false;
      return !resolved.slice(base.length).split("/")[0]!.startsWith(".");
    },
  };
}
