// Short, local lock-folder operations, as in file-lock.ts; the wait between tries is asynchronous.
// oxlint-disable-next-line paseo/no-sync-io
import { mkdirSync, realpathSync, rmdirSync, statSync, utimesSync } from "node:fs";
import path from "node:path";

/**
 * Claude Code's own locks on a shared sign-in, so Amble and Claude Code never spend the same
 * single-use refresh token. Names, order and timings were read from Claude Code 2.1.332:
 *
 *   - a refresh holds `<configDir>/.oauth_refresh.lock` and then the older `<configDir>.lock`
 *     (stale after 60 s, touched every 5 s);
 *   - a write to the credential file holds `<configDir>/.storage-write.lock` (stale after 15 s).
 *
 * Each lock is a directory, as the `proper-lockfile` package Claude Code uses makes them: creating
 * it takes it, its modification time is the heartbeat and removing it releases it. Taking the
 * write lock alone would not stop a double refresh.
 */
const REFRESH_STALE_MS = 60_000;
const WRITE_STALE_MS = 15_000;
const UPDATE_MS = 5_000;
const POLL_MS = 50;

export interface ClaudeCodeLockOptions {
  timeoutMs: number;
  /** How often a held lock is touched. */
  updateMs?: number;
}

/** `held: false` means Claude Code kept the lock for the whole wait; nothing was run. */
export type ClaudeCodeLockResult<T> = { held: true; value: T } | { held: false };

type Release = () => void;

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

function makeLockDir(lockPath: string): boolean {
  try {
    mkdirSync(lockPath);
    return true;
  } catch (error) {
    if (errorCode(error) === "EEXIST") return false;
    // Windows answers this while another process is still removing the folder.
    if (errorCode(error) === "EPERM" && process.platform === "win32") return false;
    throw error;
  }
}

function modifiedAt(target: string): number | undefined {
  try {
    return statSync(target).mtimeMs;
  } catch (error) {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  }
}

function removeLockDir(lockPath: string): void {
  try {
    rmdirSync(lockPath);
  } catch (error) {
    if (errorCode(error) !== "ENOENT") throw error;
  }
}

function tryAcquire(lockPath: string, staleMs: number, updateMs: number): Release | null {
  if (!makeLockDir(lockPath)) {
    const heldSince = modifiedAt(lockPath);
    if (heldSince === undefined || Date.now() - heldSince <= staleMs) return null;
    // Its holder stopped touching it: take it over, unless another process was quicker.
    removeLockDir(lockPath);
    if (!makeLockDir(lockPath)) return null;
  }
  let mine = modifiedAt(lockPath);
  // A different time means another process took the lock over; it is theirs to touch and remove.
  const stillMine = () => mine !== undefined && modifiedAt(lockPath) === mine;
  const heartbeat = setInterval(() => {
    try {
      if (!stillMine()) return;
      const now = new Date();
      utimesSync(lockPath, now, now);
      mine = modifiedAt(lockPath);
    } catch {
      mine = undefined;
    }
  }, updateMs);
  heartbeat.unref?.();
  return () => {
    clearInterval(heartbeat);
    try {
      if (stillMine()) rmdirSync(lockPath);
    } catch {
      // Left behind, it goes stale and the next holder takes it over.
    }
  };
}

async function runLocked<T>(
  acquire: () => Release | null,
  timeoutMs: number,
  run: () => Promise<T>,
): Promise<ClaudeCodeLockResult<T>> {
  const deadline = Date.now() + timeoutMs;
  let release = acquire();
  while (!release) {
    if (Date.now() >= deadline) return { held: false };
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    release = acquire();
  }
  try {
    return { held: true, value: await run() };
  } finally {
    release();
  }
}

/** Claude Code names the older lock after the folder's real path. */
function legacyLockPath(configDir: string): string {
  try {
    return `${realpathSync(configDir)}.lock`;
  } catch {
    return `${configDir}.lock`;
  }
}

/** Hold both of Claude Code's refresh locks, or neither. */
export function withClaudeCodeRefreshLock<T>(
  configDir: string,
  options: ClaudeCodeLockOptions,
  run: () => Promise<T>,
): Promise<ClaudeCodeLockResult<T>> {
  mkdirSync(configDir, { recursive: true });
  const updateMs = options.updateMs ?? UPDATE_MS;
  const acquire = (): Release | null => {
    const current = tryAcquire(
      path.join(configDir, ".oauth_refresh.lock"),
      REFRESH_STALE_MS,
      updateMs,
    );
    if (!current) return null;
    let legacy: Release | null;
    try {
      legacy = tryAcquire(legacyLockPath(configDir), REFRESH_STALE_MS, updateMs);
    } catch {
      // As Claude Code: a folder where the older lock cannot be made still has the current one.
      return current;
    }
    if (!legacy) {
      current();
      return null;
    }
    return () => {
      legacy();
      current();
    };
  };
  return runLocked(acquire, options.timeoutMs, run);
}

/** Hold the lock Claude Code takes around every write of its credential file. */
export function withClaudeCodeWriteLock<T>(
  configDir: string,
  options: ClaudeCodeLockOptions,
  run: () => Promise<T>,
): Promise<ClaudeCodeLockResult<T>> {
  mkdirSync(configDir, { recursive: true });
  const lockPath = path.join(configDir, ".storage-write.lock");
  return runLocked(
    () => tryAcquire(lockPath, WRITE_STALE_MS, options.updateMs ?? UPDATE_MS),
    options.timeoutMs,
    run,
  );
}
