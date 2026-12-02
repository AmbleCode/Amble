// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { isAbsolutePath, normalizeHostFileLinkPath } from "@/utils/path";

export interface FilePreviewReadTarget {
  cwd: string;
  path: string;
}

function trimTrailingSeparators(value: string): string {
  if (value === "/" || /^[A-Za-z]:[\\/]?$/.test(value)) {
    return value.replace(/\\/g, "/");
  }
  return value.replace(/[\\/]+$/, "");
}

function normalizeForPathComparison(value: string): string {
  const normalized = trimTrailingSeparators(value.replace(/\\/g, "/"));
  if (/^[A-Za-z]:\//.test(normalized)) {
    return `${normalized.slice(0, 1).toUpperCase()}${normalized.slice(1)}`;
  }
  return normalized;
}

function isPathWithinRoot(candidatePath: string, rootPath: string): boolean {
  const candidate = normalizeForPathComparison(candidatePath);
  const root = normalizeForPathComparison(rootPath);
  if (!candidate || !root) {
    return false;
  }
  if (root === "/") {
    return candidate.startsWith("/");
  }
  if (candidate === root) {
    return true;
  }
  return candidate.startsWith(`${root}/`);
}

/**
 * The host accepts a relative path scoped to a workspace root, so an absolute path
 * inside that root is sent as the relative form. Returns null when the candidate is
 * the root itself or outside it, leaving the caller to pick the filesystem root.
 */
function relativePathWithinRoot(candidatePath: string, rootPath: string): string | null {
  const root = trimTrailingSeparators(rootPath.replace(/\\/g, "/"));
  const candidate = candidatePath.replace(/\\/g, "/");
  if (!isPathWithinRoot(candidate, root)) {
    return null;
  }
  if (normalizeForPathComparison(candidate) === normalizeForPathComparison(root)) {
    return null;
  }
  const prefix = root.endsWith("/") ? root : `${root}/`;
  const relative = candidate.slice(prefix.length);
  return relative || null;
}

function deriveFilesystemRootFromAbsolutePath(value: string): string | null {
  if (value.startsWith("/")) {
    return "/";
  }

  const driveMatch = /^([A-Za-z]:)[\\/]/.exec(value);
  if (driveMatch?.[1]) {
    return `${driveMatch[1]}/`;
  }

  const uncMatch = /^(\\\\[^\\]+\\[^\\]+)/.exec(value);
  if (uncMatch?.[1]) {
    return uncMatch[1];
  }

  return null;
}

function isHomeRelativePath(value: string): boolean {
  return value === "~" || value.startsWith("~/") || value.startsWith("~\\");
}

export function resolveFilePreviewReadTarget(input: {
  path: string;
  workspaceRoot?: string;
}): FilePreviewReadTarget | null {
  const workspaceRoot = input.workspaceRoot?.trim();
  const previewPath = normalizeHostFileLinkPath(input.path, workspaceRoot);
  if (!previewPath) {
    return null;
  }

  if (isHomeRelativePath(previewPath)) {
    return {
      cwd: "~",
      path: previewPath,
    };
  }

  if (!isAbsolutePath(previewPath)) {
    if (!workspaceRoot || !isAbsolutePath(workspaceRoot)) {
      return null;
    }
    return {
      cwd: workspaceRoot,
      path: previewPath,
    };
  }

  if (workspaceRoot && isAbsolutePath(workspaceRoot)) {
    const relativePath = relativePathWithinRoot(previewPath, workspaceRoot);
    if (relativePath) {
      return {
        cwd: workspaceRoot,
        path: relativePath,
      };
    }
  }

  const filesystemRoot = deriveFilesystemRootFromAbsolutePath(previewPath);
  if (!filesystemRoot) {
    return null;
  }

  return {
    cwd: filesystemRoot,
    path: previewPath,
  };
}
