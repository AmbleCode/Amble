import path from "node:path";
import { lstat, opendir, stat } from "node:fs/promises";
import {
  resolveExplorerFilePath,
  readBoundedExplorerFile,
} from "../../../server/file-explorer/service.js";
import { isPathInsideRoot } from "../../../utils/path.js";

/**
 * Safety bounds for the metadata walk. Loose and packed objects are immutable and are
 * walked from directory entries alone, so they have their own, much larger, budget than
 * mutable metadata (refs, logs, worktrees, config), which still needs a per-entry check.
 * Exceeding any bound fails closed; a bound is never skipped.
 */
export interface GitMetadataLimits {
  /** Mutable metadata entries: refs, logs, worktrees, config, hooks. */
  maxEntries: number;
  /** Entries under the top-level objects directory. */
  maxObjectEntries: number;
  /** Wall-clock budget for the whole walk. */
  maxMilliseconds: number;
}

export const DEFAULT_GIT_METADATA_LIMITS: GitMetadataLimits = {
  maxEntries: 100_000,
  maxObjectEntries: 2_000_000,
  maxMilliseconds: 30_000,
};

function envLimit(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** Advanced override for unusually large repositories; invalid values are ignored. */
export function resolveGitMetadataLimits(): GitMetadataLimits {
  return {
    maxEntries: envLimit("AMBLE_GIT_METADATA_MAX_ENTRIES", DEFAULT_GIT_METADATA_LIMITS.maxEntries),
    maxObjectEntries: envLimit(
      "AMBLE_GIT_METADATA_MAX_OBJECT_ENTRIES",
      DEFAULT_GIT_METADATA_LIMITS.maxObjectEntries,
    ),
    maxMilliseconds: envLimit(
      "AMBLE_GIT_METADATA_MAX_MILLISECONDS",
      DEFAULT_GIT_METADATA_LIMITS.maxMilliseconds,
    ),
  };
}

export class GitMetadataAuthorityError extends Error {
  readonly code: "GIT_TOOLS_METADATA_DENIED" | "GIT_TOOLS_METADATA_LIMIT";
  constructor(code: "GIT_TOOLS_METADATA_DENIED" | "GIT_TOOLS_METADATA_LIMIT") {
    super(code);
    this.code = code;
  }
}

function immutableObjectPath(relative: string): boolean {
  if (relative.startsWith("objects/")) return true;
  // A local submodule clone can hardlink immutable objects into its absorbed
  // store. This is not an exemption for arbitrary files in a nested metadata tree.
  return /^modules\/(?:[^/]+\/)+objects\/(?:[a-f0-9]{2}\/(?:[a-f0-9]{38}|[a-f0-9]{62})|pack\/pack-(?:[a-f0-9]{40}|[a-f0-9]{64})\.(?:pack|idx|rev))$/.test(
    relative,
  );
}

/** Metadata authority is supplied by registration, not discovered from Git redirects. */
export async function assertGitMetadataChildren(
  root: string,
  signal?: AbortSignal,
  limits: GitMetadataLimits = resolveGitMetadataLimits(),
): Promise<void> {
  const pending = [{ relative: ".", depth: 0 }],
    visited = new Set<string>();
  let nodes = 0,
    objectNodes = 0;
  const deadline = Date.now() + limits.maxMilliseconds;
  const overLimit = (): never => {
    throw new GitMetadataAuthorityError("GIT_TOOLS_METADATA_LIMIT");
  };
  const fail = (): never => {
    throw new GitMetadataAuthorityError("GIT_TOOLS_METADATA_DENIED");
  };
  const enqueueDirectory = async (
    canonical: string,
    entry: { relative: string; depth: number },
  ): Promise<void> => {
    let directory;
    try {
      directory = await opendir(canonical!);
    } catch {
      fail();
    }
    for await (const child of directory!) {
      if (pending.length + nodes >= limits.maxEntries) overLimit();
      pending.push({ relative: path.join(entry.relative, child.name), depth: entry.depth + 1 });
    }
  };
  // Immutable objects: a regular file or directory entry needs no link-count or gateway
  // check (object paths are exempt and the parent is already canonical). Anything else,
  // and the alternates files, take the full per-entry check below.
  const scanObjects = async (canonicalObjects: string, entry: { depth: number }) => {
    const stack = [{ dir: canonicalObjects, relative: "objects", depth: entry.depth }];
    while (stack.length) {
      if (signal?.aborted) fail();
      if (Date.now() > deadline) overLimit();
      const current = stack.pop()!;
      if (current.depth > 64) overLimit();
      let directory;
      try {
        directory = await opendir(current.dir);
      } catch {
        fail();
      }
      for await (const child of directory!) {
        if (++objectNodes > limits.maxObjectEntries) overLimit();
        const relative = `${current.relative}/${child.name}`;
        if (relative === "objects/info/alternates" || relative === "objects/info/http-alternates") {
          pending.push({ relative: path.join(...relative.split("/")), depth: current.depth + 1 });
        } else if (child.isDirectory()) {
          stack.push({
            dir: path.join(current.dir, child.name),
            relative,
            depth: current.depth + 1,
          });
        } else if (!child.isFile()) {
          pending.push({ relative: path.join(...relative.split("/")), depth: current.depth + 1 });
        }
      }
    }
  };
  const inspect = async (entry: { relative: string; depth: number }) => {
    if (signal?.aborted) fail();
    if (entry.depth > 64) throw new GitMetadataAuthorityError("GIT_TOOLS_METADATA_LIMIT");
    const requested = path.join(root, entry.relative);
    let before;
    try {
      before = await lstat(requested);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      fail();
    }
    // The existing gateway resolves ancestors and rejects escapes before content IO.
    let canonical: string;
    try {
      canonical = await resolveExplorerFilePath({ root, relativePath: entry.relative });
    } catch {
      fail();
    }
    if (!isPathInsideRoot(root, canonical!)) fail();
    let target;
    try {
      target = before!.isSymbolicLink() ? await stat(canonical!) : before!;
    } catch {
      fail();
    }
    const normalized = entry.relative.split(path.sep).join("/");
    if (target!.isFile() && target!.nlink > 1 && !immutableObjectPath(normalized)) fail();
    if (target!.isDirectory()) {
      if (visited.has(canonical!)) return;
      visited.add(canonical!);
      if (normalized === "objects") await scanObjects(canonical!, entry);
      else await enqueueDirectory(canonical!, entry);
    } else if (
      normalized === "objects/info/alternates" ||
      normalized === "objects/info/http-alternates"
    ) {
      await assertAlternates(root, normalized, fail);
    }
  };
  while (pending.length) {
    if (signal?.aborted) fail();
    if (Date.now() > deadline) overLimit();
    // Bound filesystem pressure while retaining every per-entry gateway check.
    // Count the whole batch before awaits so concurrent directory enumeration
    // cannot over-admit entries against the existing 20,000-node ceiling.
    const batch = pending.splice(-8);
    nodes += batch.length;
    if (nodes > limits.maxEntries) overLimit();
    const results = await Promise.allSettled(batch.map(inspect));
    if (signal?.aborted) fail();
    const failure = results.find((result) => result.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
  }
}

async function assertAlternates(
  root: string,
  normalized: string,
  fail: () => never,
): Promise<void> {
  let bytes: Uint8Array;
  try {
    bytes = await readBoundedExplorerFile({ root, relativePath: normalized }, 8192);
  } catch {
    fail();
  }
  const lines = Buffer.from(bytes!).toString("utf8").split(/\r?\n/).filter(Boolean);
  if (normalized.endsWith("/http-alternates") && lines.length) fail();
  for (const line of lines) {
    // Quoted Git escape syntax is deliberately unsupported by this new surface.
    if (line.includes('"') || line.includes("\0")) fail();
    const alternate = path.resolve(root, "objects", line);
    if (!isPathInsideRoot(root, alternate)) fail();
    try {
      await resolveExplorerFilePath({ root, relativePath: path.relative(root, alternate) });
    } catch {
      fail();
    }
  }
}
