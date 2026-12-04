import { promises as fs } from "fs";
import path from "path";

/**
 * Host-owned workspace metadata (`<workspace>/.amble/`, or `.lyre/` from earlier builds): project Memory (`project-brief.json`) and its
 * proposal queue (`project-lessons.json`). The host's own code reaches these through the project
 * filesystem gateway on behalf of the daemon. A Chords bot may only PROPOSE Memory, so a bot-driven
 * Amble file tool must never write, create, overwrite, rename or delete anything under this directory.
 *
 * This is a path check, not a caller check: callers decide WHO is guarded (a Chords bot or a
 * descendant of one) and pass a guard built from `createHostMetadataWriteGuard`. Ordinary agents are
 * never given a guard, so user projects that legitimately use `.lyre/` are unchanged.
 *
 * Scope (honest): this covers Amble-owned file tools. A provider's own file tools and shell commands
 * run outside this check. The check runs before the write, so a link swapped between check and write
 * by a concurrent process is not covered either (ADR-0005: disclose, do not overclaim).
 */
export const HOST_METADATA_DIRECTORY = ".amble";
// COMPAT(amble-project-folder): projects saved by earlier builds keep host metadata under `.lyre`;
// both folders stay protected until the fallback is removed after 2027-06-30.
const HOST_METADATA_DIRECTORIES = [HOST_METADATA_DIRECTORY, ".lyre"] as const;
export const HOST_METADATA_WRITE_DENIED = "HOST_METADATA_WRITE_DENIED";

export class HostMetadataWriteDeniedError extends Error {
  readonly code = HOST_METADATA_WRITE_DENIED;
  constructor() {
    super(
      `${HOST_METADATA_WRITE_DENIED}: this workspace's ${HOST_METADATA_DIRECTORY}/ folder is managed by Amble. Propose Memory with add_memory, patch_memory or remove_memory instead.`,
    );
    this.name = "HostMetadataWriteDeniedError";
  }
}

export type HostMetadataWriteGuard = (targetPath: string) => Promise<void>;

/** One path segment as the filesystem will treat it, for comparison only. */
function comparable(segment: string, windows: boolean): string {
  let value = segment.toLowerCase();
  if (windows) {
    // NTFS drops trailing dots and spaces and treats `name:stream` / `name::$INDEX_ALLOCATION` as `name`.
    const colon = value.indexOf(":");
    if (colon >= 0) value = value.slice(0, colon);
    value = value.replace(/[. ]+$/, "");
  }
  return value;
}

function segmentsOf(absolute: string, windows: boolean): string[] {
  return absolute
    .split(/[\\/]+/)
    .filter((part) => part.length > 0)
    .map((part) => comparable(part, windows));
}

function isSameOrInside(protectedSegments: string[], candidate: string[]): boolean {
  if (candidate.length < protectedSegments.length) return false;
  return protectedSegments.every((segment, index) => candidate[index] === segment);
}

/**
 * Real path of `absolute` even when the leaf (or several parents) do not exist yet: the deepest
 * existing ancestor is resolved through symlinks, junctions and 8.3 short names, then the
 * not-yet-existing tail is appended.
 */
async function resolveReal(absolute: string): Promise<string> {
  const tail: string[] = [];
  let current = absolute;
  for (;;) {
    try {
      const real = await fs.realpath(current);
      return tail.length > 0 ? path.join(real, ...tail.toReversed()) : real;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

/**
 * Throws `HostMetadataWriteDeniedError` when `targetPath` (relative to `root`, or absolute) resolves
 * to the workspace's `.amble` or `.lyre` directory or anything inside it. Fails closed: any error while resolving
 * either side is a denial.
 */
export async function assertNotHostMetadataPath(input: {
  root: string;
  targetPath: string;
  platform?: NodeJS.Platform;
}): Promise<void> {
  const windows = (input.platform ?? process.platform) === "win32";
  try {
    const realRoot = await fs.realpath(path.resolve(input.root));
    const protectedDirectories: string[][] = [];
    for (const name of HOST_METADATA_DIRECTORIES) {
      const metadata = path.join(realRoot, name);
      protectedDirectories.push(segmentsOf(metadata, windows));
      // The folder may itself be a link: the daemon's files live at the link's target.
      const metadataReal = await fs.realpath(metadata).catch(() => null);
      if (metadataReal) protectedDirectories.push(segmentsOf(metadataReal, windows));
    }

    // The tools differ in how they treat padding and separators, so test every reading.
    const raw = input.targetPath;
    const candidates = new Set([
      raw,
      raw.trim(),
      raw.replace(/\\/g, "/"),
      raw.trim().replace(/\\/g, "/"),
    ]);
    for (const candidate of candidates) {
      if (candidate.length === 0) continue;
      const absolute = path.resolve(input.root, candidate);
      const real = await resolveReal(absolute);
      const lexical = segmentsOf(absolute, windows);
      const resolved = segmentsOf(real, windows);
      const lexicalRoot = segmentsOf(path.resolve(input.root), windows);
      const lexicalMetadata = HOST_METADATA_DIRECTORIES.map((name) => [
        ...lexicalRoot,
        comparable(name, windows),
      ]);
      if (
        protectedDirectories.some((directory) => isSameOrInside(directory, resolved)) ||
        lexicalMetadata.some((directory) => isSameOrInside(directory, lexical))
      )
        throw new HostMetadataWriteDeniedError();
      // A second name for the same bytes cannot be told apart from the path alone.
      const stats = await fs.lstat(real).catch(() => null);
      if (stats?.isFile() && stats.nlink > 1) throw new HostMetadataWriteDeniedError();
    }
  } catch (error) {
    if (error instanceof HostMetadataWriteDeniedError) throw error;
    throw new HostMetadataWriteDeniedError();
  }
}

/** Bind the check to one workspace root. */
export function createHostMetadataWriteGuard(root: string): HostMetadataWriteGuard {
  return (targetPath) => assertNotHostMetadataPath({ root, targetPath });
}
