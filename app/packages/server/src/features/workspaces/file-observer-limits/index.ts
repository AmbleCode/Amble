/**
 * Amble's bounds on recursive file observation, composed over the observer in
 * `server/file-observer/`. Those files call into this module and keep their own logic.
 *
 * - A per-scan directory limit that fails with a named diagnostic.
 * - A cap on the paths held for one event batch.
 * - Two schedules for full safety audits: routine activity, and a watcher overflow.
 * - Applying an ignore-set change without walking the whole tree again.
 * - Keeping unchanged directory entries across full audits.
 */

// MAX_TRACKED_ENTRIES bounds what the backend keeps, so it is reached late in a walk over
// a directory-heavy tree, after thousands of readdir round trips on the daemon's event loop. The
// same walk, counted in directories, is bounded here so such a root fails sooner and legibly.
// Scans prune ignored roots first, so an ordinary checkout stays far under it.
export const MAX_SCAN_DIRECTORIES = 200_000;
// Raised inside the observer, which has no logger: the code reaches the daemon log through the
// owner's warning on the error callback.
export const SCAN_DIRECTORY_LIMIT_CODE = "FILE_OBSERVER_SCAN_DIRECTORY_LIMIT_EXCEEDED";

export function assertWithinScanDirectoryLimit(input: {
  directoryCount: number;
  limit: number;
  root: string;
  metrics: { directoryLimitFailureCount: number };
}): void {
  const { directoryCount, limit, root, metrics } = input;
  if (directoryCount <= limit) return;
  metrics.directoryLimitFailureCount += 1;
  throw new Error(
    `${SCAN_DIRECTORY_LIMIT_CODE}: Recursive file observation scanned ${directoryCount} directories under ${root}, past the ${limit} per-scan limit`,
  );
}

// Coalescing by path still lets a tree-wide write queue one entry per path. A batch this large is
// accepted as one refresh that re-reads the tree from Git, so dropping further paths loses nothing.
export const MAX_PENDING_EVENTS = 5_000;

export function isEventBatchFull(pendingCount: number): boolean {
  return pendingCount >= MAX_PENDING_EVENTS;
}

// Full safety audits repair native events the watcher dropped. Scoped audits already reconcile
// every named event, so ordinary activity only arms the routine schedule. A pathless native event
// is how the watcher reports a buffer overflow, so it arms the prompt schedule.
const OVERFLOW_AUDIT = { quietMs: 30_000, minIntervalMs: 30_000, maxDirtyMs: 5 * 60_000 };
const ROUTINE_AUDIT = {
  quietMs: 2 * 60_000,
  minIntervalMs: 15 * 60_000,
  maxDirtyMs: 30 * 60_000,
};

export function fullAuditDeadline(input: {
  overflow: boolean;
  now: number;
  lastDirtyAt: number | null;
  dirtySince: number | null;
  lastFullAuditAt: number;
}): number {
  const schedule = input.overflow ? OVERFLOW_AUDIT : ROUTINE_AUDIT;
  const quiet = (input.lastDirtyAt ?? input.now) + schedule.quietMs;
  const interval = input.lastFullAuditAt + schedule.minIntervalMs;
  const starvation = (input.dirtySince ?? input.now) + schedule.maxDirtyMs;
  return Math.min(starvation, Math.max(interval, quiet));
}

/** The roots whose ignored state flipped between two collapsed ignore sets. */
export interface IgnoreChange {
  /** Roots in the new set that the old set did not already cover. */
  newlyIgnored: string[];
  /** Roots in the old set that the new set no longer covers. */
  unignored: string[];
}

/** Optional backend capability: apply an ignore change without a full inventory rescan. */
export interface ScopedIgnoreBackend {
  updateIgnoreScoped(change: IgnoreChange): Promise<void>;
}

export function isScopedIgnoreBackend<T extends object>(
  backend: T,
): backend is T & ScopedIgnoreBackend {
  return typeof (backend as Partial<ScopedIgnoreBackend>).updateIgnoreScoped === "function";
}

export function computeIgnoreChange(input: {
  previousRoots: string[];
  nextRoots: string[];
  createMatcher: (roots: string[]) => { matches(path: string): boolean };
}): IgnoreChange {
  const previous = input.createMatcher(input.previousRoots);
  const next = input.createMatcher(input.nextRoots);
  return {
    newlyIgnored: input.nextRoots.filter((root) => !previous.matches(root)),
    unignored: input.previousRoots.filter((root) => !next.matches(root)),
  };
}

/**
 * Drops each newly ignored root from the inventory without events, then re-reads the parent of
 * each root that is visible again, which reports its files as creates.
 */
export async function applyScopedIgnoreChange(
  change: IgnoreChange,
  inventory: {
    canCommit(): boolean;
    remove(root: string): void;
    parentOf(root: string): string;
    reconcile(directory: string): Promise<void>;
  },
): Promise<boolean> {
  if (!inventory.canCommit()) return false;
  for (const root of change.newlyIgnored) inventory.remove(root);
  const parents = new Set(change.unignored.map((root) => inventory.parentOf(root)));
  for (const parent of parents) {
    if (!inventory.canCommit()) return false;
    await inventory.reconcile(parent);
    await new Promise<void>((done) => setImmediate(done));
  }
  return true;
}

interface DirectoryMembers {
  directories: Set<string>;
  files: Set<string>;
}

/**
 * Keeps the long-lived entry for each directory a full audit found unchanged, so an audit of a
 * quiet tree replaces only what moved. Run it synchronously just before the new inventory is used.
 */
export function retainUnchangedEntries<Entry extends DirectoryMembers>(
  previous: ReadonlyMap<string, Entry>,
  next: Map<string, Entry>,
): void {
  for (const [directory, entry] of next) {
    const prior = previous.get(directory);
    if (
      prior &&
      sameMembers(prior.files, entry.files) &&
      sameMembers(prior.directories, entry.directories)
    )
      next.set(directory, prior);
  }
}

function sameMembers(left: Set<string>, right: Set<string>): boolean {
  if (left.size !== right.size) return false;
  for (const value of left) if (!right.has(value)) return false;
  return true;
}
