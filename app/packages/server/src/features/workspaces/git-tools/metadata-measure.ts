import { lstat, opendir } from "node:fs/promises";
import path from "node:path";

export interface GitMetadataMeasure {
  mutableEntries: number;
  objectEntries: number;
  /** True when counting stopped at the budget; the counts are then lower bounds. */
  truncated: boolean;
}

/**
 * Counts entries beneath a Git metadata directory with the same split as
 * `assertGitMetadataChildren`: the top-level `objects` directory is counted apart from
 * mutable metadata. It performs no authorization, follows no links, and is bounded.
 */
export async function measureGitMetadata(
  root: string,
  signal?: AbortSignal,
  budget = { maxEntries: 5_000_000, maxMilliseconds: 60_000 },
): Promise<GitMetadataMeasure> {
  const measure: GitMetadataMeasure = { mutableEntries: 0, objectEntries: 0, truncated: false };
  const deadline = Date.now() + budget.maxMilliseconds;
  const stack: { dir: string; objects: boolean }[] = [{ dir: root, objects: false }];
  let total = 0;
  while (stack.length) {
    if (signal?.aborted || total > budget.maxEntries || Date.now() > deadline) {
      if (!signal?.aborted) measure.truncated = true;
      break;
    }
    const { dir, objects } = stack.pop()!;
    let directory;
    try {
      directory = await opendir(dir);
    } catch {
      continue;
    }
    for await (const child of directory) {
      total++;
      const isObjects = objects || (dir === root && child.name === "objects");
      if (isObjects) measure.objectEntries++;
      else measure.mutableEntries++;
      let isDirectory = child.isDirectory();
      if (!isDirectory && !child.isFile() && !child.isSymbolicLink()) {
        const stat = await lstat(path.join(dir, child.name)).catch(() => null);
        isDirectory = stat?.isDirectory() === true;
      }
      if (isDirectory) stack.push({ dir: path.join(dir, child.name), objects: isObjects });
    }
  }
  return measure;
}
