import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import { claudeProjectDirSync } from "./project-dir.js";

/** A tool-free inference runs in a new folder with this name, used once. */
export const SCRATCH_CWD_PREFIX = "amble-remote-source-";

/**
 * Claude Code writes a transcript even when asked not to. For a one-time folder, its whole
 * transcript directory belongs to that one session, so it can be removed without knowing
 * the session id. Returns null for any other folder. Call while the folder still exists.
 */
export function scratchTranscriptDir(cwd: string, configDir: string): string | null {
  const folder = resolve(cwd);
  if (!basename(folder).startsWith(SCRATCH_CWD_PREFIX) || dirname(folder) !== resolve(tmpdir()))
    return null;
  return claudeProjectDirSync(folder, { configDir });
}

export async function removeScratchTranscriptDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
