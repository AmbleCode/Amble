import { closeSync, mkdirSync, openSync, statSync, unlinkSync, writeSync } from "node:fs";
import path from "node:path";

/**
 * Cross-process lock keyed by a path. Held across read, token POST
 * and write-back so two processes cannot both spend one single-use refresh token.
 */
export async function withFileLock<T>(
  target: string,
  timeoutMs: number,
  run: () => Promise<T>,
  options: { staleMs?: number; pollMs?: number } = {},
): Promise<T> {
  const lockPath = `${target}.lock`;
  const stale = options.staleMs ?? 60_000;
  const poll = options.pollMs ?? 50;
  const deadline = Date.now() + timeoutMs;
  mkdirSync(path.dirname(lockPath), { recursive: true });
  for (;;) {
    try {
      const fd = openSync(lockPath, "wx", 0o600);
      writeSync(fd, String(process.pid));
      closeSync(fd);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        // A lock left by a crashed process is taken over once it is stale.
        if (Date.now() - statSync(lockPath).mtimeMs > stale) unlinkSync(lockPath);
      } catch (inner) {
        if ((inner as NodeJS.ErrnoException).code !== "ENOENT") throw inner;
      }
      if (Date.now() >= deadline)
        throw new Error("Timed out waiting for the credential lock.", { cause: error });
      await new Promise((resolve) => setTimeout(resolve, poll));
    }
  }
  try {
    return await run();
  } finally {
    try {
      unlinkSync(lockPath);
    } catch {
      // Already removed.
    }
  }
}
