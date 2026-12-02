import type { FileGitStatusEntry, FileGitStatusSnapshot } from "@getpaseo/protocol/file-git-status";

export type FileGitStatusKind =
  | "modified"
  | "added"
  | "deleted"
  | "untracked"
  | "conflicted"
  | "renamed";
export interface FileGitDecoration {
  kind: FileGitStatusKind;
  count: number;
  directory: boolean;
}
export interface FileGitStatusProjection {
  files: ReadonlyMap<string, FileGitDecoration>;
  directories: ReadonlyMap<string, FileGitDecoration>;
}

const priority: Record<FileGitStatusKind, number> = {
  conflicted: 6,
  deleted: 5,
  renamed: 4,
  modified: 3,
  added: 2,
  untracked: 1,
};

export function normalizeFileGitPath(path: string, pathStyle: FileGitStatusSnapshot["pathStyle"]) {
  const normalized = pathStyle === "windows" ? path.replaceAll("\\", "/") : path;
  if (
    !normalized ||
    normalized.startsWith("/") ||
    /^[a-z]:/iu.test(normalized) ||
    normalized.includes("\0") ||
    normalized.split("/").some((part) => !part || part === "." || part === "..")
  )
    return null;
  return normalized;
}

export function fileGitStatusKind(entry: FileGitStatusEntry): FileGitStatusKind {
  const xy = entry.indexStatus + entry.workingStatus;
  if (entry.conflicted || ["DD", "AU", "UD", "UA", "DU", "AA", "UU"].includes(xy))
    return "conflicted";
  if (xy === "??") return "untracked";
  // A staged addition that was subsequently removed is a working deletion.
  if (xy.includes("D")) return "deleted";
  if (xy.includes("R")) return "renamed";
  if (xy.includes("A") || xy.includes("C")) return "added";
  return "modified";
}

/** One pass per snapshot; rows use exact O(1) lookups, never prefix scans. */
export function projectFileGitStatus(
  snapshot: FileGitStatusSnapshot | null,
): FileGitStatusProjection {
  const files = new Map<string, FileGitDecoration>();
  const directories = new Map<string, FileGitDecoration>();
  if (!snapshot || (snapshot.state !== "ready" && snapshot.state !== "limited"))
    return { files, directories };
  for (const entry of snapshot.files) {
    if (entry.indexStatus === "!" && entry.workingStatus === "!") continue;
    const path = normalizeFileGitPath(entry.path, snapshot.pathStyle);
    if (!path || files.has(path)) continue;
    const kind = fileGitStatusKind(entry);
    files.set(path, { kind, count: 1, directory: false });
    const parentPaths = ["."];
    const segments = path.split("/");
    for (let depth = 1; depth < segments.length; depth += 1)
      parentPaths.push(segments.slice(0, depth).join("/"));
    for (const parent of parentPaths) {
      const previous = directories.get(parent);
      directories.set(parent, {
        kind: previous && priority[previous.kind] > priority[kind] ? previous.kind : kind,
        count: (previous?.count ?? 0) + 1,
        directory: true,
      });
    }
  }
  return { files, directories };
}
