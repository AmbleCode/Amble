/** Pure workspace-folder selection. No VS Code imports, so it is unit-testable. */
export interface FolderCandidate {
  name: string;
  scheme: string;
  fsPath: string;
}

export type FolderChoice =
  | { kind: "none" }
  | { kind: "single"; folder: FolderCandidate }
  | { kind: "many"; folders: FolderCandidate[] };

/** Only `file:` folders qualify: the host needs a real path next to the extension host. */
export function eligibleFolders(
  folders: readonly FolderCandidate[] | undefined,
): FolderCandidate[] {
  return (folders ?? []).filter(
    (folder) =>
      folder.scheme === "file" &&
      typeof folder.fsPath === "string" &&
      folder.fsPath.length > 0 &&
      folder.fsPath.length <= 4096 &&
      !Array.from(folder.fsPath).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127),
  );
}

export function chooseFolder(folders: readonly FolderCandidate[] | undefined): FolderChoice {
  const eligible = eligibleFolders(folders);
  if (eligible.length === 0) return { kind: "none" };
  if (eligible.length === 1) return { kind: "single", folder: eligible[0]! };
  return { kind: "many", folders: eligible };
}
