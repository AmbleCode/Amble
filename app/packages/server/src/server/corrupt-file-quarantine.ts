import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Logger } from "pino";

export const QUARANTINE_DIRECTORY_NAME = ".quarantine";

export type CorruptFileReason = "all-nul";

/** A file whose every byte is 0x00 is a torn or zero-filled write, never a record in progress. */
export function classifyCorruptContent(content: Buffer): CorruptFileReason | null {
  if (content.length === 0) return null;
  return content.every((byte) => byte === 0) ? "all-nul" : null;
}

async function readIfCorrupt(
  filePath: string,
): Promise<{ reason: CorruptFileReason; bytes: number } | null> {
  try {
    const content = await fs.readFile(filePath);
    const reason = classifyCorruptContent(content);
    return reason ? { reason, bytes: content.length } : null;
  } catch {
    return null;
  }
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.lstat(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Moves a zero-filled store file aside. Never deletes, never touches a file whose content is
 * not provably corrupt, and is idempotent (a moved file is no longer found by the next scan).
 * The content is checked again just before the move and the moved file is verified afterwards,
 * so a valid record written in between is left (or put back) in place, never quarantined.
 */
export async function quarantineIfCorrupt(input: {
  filePath: string;
  storeDir: string;
  storeLabel: string;
  logger: Logger;
}): Promise<boolean> {
  if (!(await readIfCorrupt(input.filePath))) return false;
  const quarantineDir = path.join(input.storeDir, QUARANTINE_DIRECTORY_NAME);
  const unique = `${Date.now()}.${randomBytes(6).toString("hex")}`;
  const target = path.join(quarantineDir, `${path.basename(input.filePath)}.${unique}.corrupt`);
  try {
    await fs.mkdir(quarantineDir, { recursive: true });
    // The last check before the move; a file replaced since the first read is left alone.
    if (!(await readIfCorrupt(input.filePath))) return false;
    await fs.rename(input.filePath, target);
  } catch (error) {
    input.logger.warn(
      { err: error, filePath: input.filePath },
      `Could not quarantine corrupt ${input.storeLabel} file`,
    );
    return false;
  }
  const moved = await readIfCorrupt(target);
  if (!moved) {
    // A valid record replaced the file between the last check and the move: put it back
    // unless a newer file already exists, in which case it stays safe in quarantine.
    const restored =
      !(await pathExists(input.filePath)) &&
      (await fs.rename(target, input.filePath).then(
        () => true,
        () => false,
      ));
    input.logger.warn(
      { filePath: input.filePath, quarantinedTo: target, restored },
      `A ${input.storeLabel} file changed while it was being quarantined; it was not corrupt`,
    );
    return false;
  }
  input.logger.warn(
    { filePath: input.filePath, quarantinedTo: target, reason: moved.reason, bytes: moved.bytes },
    `Quarantined corrupt ${input.storeLabel} file (${moved.reason}); it was unreadable and has been moved aside, not deleted`,
  );
  return true;
}
