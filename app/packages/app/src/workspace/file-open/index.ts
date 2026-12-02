// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isAbsolutePath } from "@/utils/path";

export type OpenFileDisposition = "main" | "preferred" | "side";

/** Persisted file reference only; the host still authorizes each artifact read. */
export type WorkspaceFileArtifactSource =
  | { authority: "workspace"; workspaceRoot: string; fileName: string; mimeType: string }
  | { authority: "upload"; fileName: string; mimeType: string }
  | {
      authority: "screenshot";
      agentId: string;
      artifactId: string;
      fileName: string;
      mimeType: string;
    };

export interface WorkspaceFileLocation {
  path: string;
  lineStart?: number;
  lineEnd?: number;
  columnStart?: number;
  artifact?: WorkspaceFileArtifactSource;
}

export type WorkspaceFileTabTarget = { kind: "file" } & WorkspaceFileLocation;

export interface WorkspaceFileOpenRequest {
  location: WorkspaceFileLocation;
  disposition: OpenFileDisposition;
}

export function normalizeWorkspaceFileLocation(
  location: WorkspaceFileLocation | null | undefined,
): WorkspaceFileLocation | null {
  if (!location) {
    return null;
  }

  const path = location.path.trim().replace(/\\/g, "/");
  if (!path) {
    return null;
  }

  const lineStart = normalizeLineNumber(location.lineStart);
  const lineEnd = normalizeLineNumber(location.lineEnd);
  const columnStart = normalizeLineNumber(location.columnStart);
  const artifact = normalizeArtifactSource(location.artifact);
  // Never downgrade a malformed upload reference into a workspace filesystem read.
  if (location.artifact !== undefined && !artifact) return null;
  return {
    path,
    ...(artifact ? { artifact } : {}),
    ...(lineStart ? { lineStart } : {}),
    ...(lineStart && columnStart ? { columnStart } : {}),
    ...(lineStart && lineEnd && lineEnd >= lineStart ? { lineEnd } : {}),
  };
}

export function workspaceFileLocationsEqual(
  left: WorkspaceFileLocation,
  right: WorkspaceFileLocation,
): boolean {
  return (
    left.path === right.path &&
    left.lineStart === right.lineStart &&
    left.lineEnd === right.lineEnd &&
    left.columnStart === right.columnStart &&
    left.artifact?.authority === right.artifact?.authority &&
    left.artifact?.fileName === right.artifact?.fileName &&
    left.artifact?.mimeType === right.artifact?.mimeType &&
    artifactScope(left.artifact) === artifactScope(right.artifact)
  );
}

export function workspaceFileResourceKey(location: WorkspaceFileLocation): string {
  return location.artifact
    ? `artifact:${JSON.stringify([location.artifact.authority, artifactScope(location.artifact), location.path])}`
    : location.path;
}

function artifactScope(source: WorkspaceFileArtifactSource | undefined): string | undefined {
  if (source?.authority === "screenshot")
    return JSON.stringify([source.agentId, source.artifactId]);
  return source?.authority === "workspace" ? source.workspaceRoot : undefined;
}

function normalizeArtifactSource(
  value: WorkspaceFileArtifactSource | undefined,
): WorkspaceFileArtifactSource | null {
  if (!value || typeof value !== "object") return null;
  const fileName = typeof value.fileName === "string" ? value.fileName.trim() : "";
  const mimeType = typeof value.mimeType === "string" ? value.mimeType.trim() : "";
  if (!fileName || !mimeType) return null;
  if (value.authority === "upload") return { authority: "upload", fileName, mimeType };
  if (value.authority === "screenshot") {
    const agentId = typeof value.agentId === "string" ? value.agentId.trim() : "";
    const artifactId = typeof value.artifactId === "string" ? value.artifactId.trim() : "";
    return agentId && artifactId
      ? { authority: "screenshot", agentId, artifactId, fileName, mimeType }
      : null;
  }
  if (value.authority !== "workspace" || typeof value.workspaceRoot !== "string") return null;
  const workspaceRoot = value.workspaceRoot.trim().replace(/\\/g, "/");
  return workspaceRoot ? { authority: "workspace", workspaceRoot, fileName, mimeType } : null;
}

export function createWorkspaceFileTabTarget(
  location: WorkspaceFileLocation,
): WorkspaceFileTabTarget {
  return {
    kind: "file",
    ...location,
  };
}

function normalizeLineNumber(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : undefined;
}

/** Clamp a one-based source location without changing the document or its draft. */
export function workspaceFileCursorOffset(
  content: string,
  location: Pick<WorkspaceFileLocation, "lineStart" | "columnStart"> & { path?: string },
): number {
  const lines = content.split("\n");
  const line = Math.min(Math.max(1, location.lineStart ?? 1), lines.length) - 1;
  let offset = 0;
  for (let index = 0; index < line; index += 1) offset += lines[index].length + 1;
  return offset + Math.min(Math.max(1, location.columnStart ?? 1) - 1, lines[line].length);
}

function trimTrailingSlashes(value: string): string {
  if (value === "/" || /^\/+$/.test(value)) {
    return "/";
  }
  if (/^[A-Za-z]:\/+$/.test(value)) {
    return `${value.slice(0, 2)}/`;
  }
  return value.replace(/\/+$/, "");
}

function normalizePathSegments(value: string, rejectEscape: boolean): string | null {
  const segments: string[] = [];
  for (const segment of value.split("/")) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (segments.length === 0) {
        if (rejectEscape) {
          return null;
        }
        continue;
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return segments.join("/");
}

function normalizeAbsolutePath(value: string): string | null {
  const normalizedInput = trimTrailingSlashes(value);
  if (!isAbsolutePath(normalizedInput)) {
    return null;
  }

  const drivePath = /^([A-Za-z]:)\/(.*)$/.exec(normalizedInput);
  if (drivePath) {
    const normalizedBody = normalizePathSegments(drivePath[2], false);
    return trimTrailingSlashes(`${drivePath[1]}/${normalizedBody}`);
  }

  const prefix = normalizedInput.startsWith("//") ? "//" : "/";
  const normalizedBody = normalizePathSegments(normalizedInput.replace(/^\/+/, ""), false);
  return trimTrailingSlashes(`${prefix}${normalizedBody}`);
}

function normalizeRelativePath(value: string): string | null {
  const normalized = normalizePathSegments(value.replace(/^\/+/, ""), true);
  return normalized || null;
}

function isWindowsPath(value: string): boolean {
  return /^[A-Za-z]:\//.test(value);
}

function pathsEqual(left: string, right: string): boolean {
  return isWindowsPath(left) || isWindowsPath(right)
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

function startsWithPath(value: string, prefix: string): boolean {
  return isWindowsPath(value) || isWindowsPath(prefix)
    ? value.toLowerCase().startsWith(prefix.toLowerCase())
    : value.startsWith(prefix);
}

function pathWithinRoot(root: string, relativePath: string): string {
  return root.endsWith("/") ? `${root}${relativePath}` : `${root}/${relativePath}`;
}

/** Whether an absolute path names the workspace directory itself. */
export function isWorkspaceRootPath(input: { path: string; workspaceRoot: string }): boolean {
  const path = normalizeAbsolutePath(input.path.trim().replace(/\\/g, "/"));
  const root = normalizeAbsolutePath(input.workspaceRoot.trim().replace(/\\/g, "/"));
  return path !== null && root !== null && pathsEqual(path, root);
}

export interface ResolvedWorkspaceFilePaths {
  /** Absolute path on the host, suitable for opening in an editor / file manager. */
  absolutePath: string;
  /** Path relative to the workspace root, or null when the file lives outside it. */
  relativePath: string | null;
}

/**
 * Resolves a file tab's path (which may be workspace-relative) against the workspace
 * root. Returns null when an absolute host path cannot be derived — e.g. a `~`-relative
 * path or a relative path with no workspace root to anchor it.
 */
export function resolveWorkspaceFilePaths(input: {
  path: string;
  workspaceRoot: string;
}): ResolvedWorkspaceFilePaths | null {
  const filePath = input.path.trim().replace(/\\/g, "/");
  const workspaceRoot = normalizeAbsolutePath(input.workspaceRoot.trim().replace(/\\/g, "/"));
  if (!filePath || !workspaceRoot) {
    return null;
  }

  if (isAbsolutePath(filePath)) {
    const normalizedFile = normalizeAbsolutePath(filePath);
    if (!normalizedFile) {
      return null;
    }
    if (pathsEqual(normalizedFile, workspaceRoot)) {
      return null;
    }
    const prefix = pathWithinRoot(workspaceRoot, "");
    const relativePath = startsWithPath(normalizedFile, prefix)
      ? normalizedFile.slice(prefix.length)
      : null;
    return { absolutePath: normalizedFile, relativePath };
  }

  if (filePath === "~" || filePath.startsWith("~/")) {
    return null;
  }

  const relativePath = normalizeRelativePath(filePath);
  if (!relativePath) {
    return null;
  }
  return { absolutePath: pathWithinRoot(workspaceRoot, relativePath), relativePath };
}
