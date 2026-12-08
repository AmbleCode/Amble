import { cp, stat } from "node:fs/promises";
import path from "node:path";
import { LEGACY_BOTS_DATA_DIRECTORY } from "@getpaseo/protocol/bots-compat-aliases";

/** The directory every Bots store lives under, inside the host home. */
export const BOTS_DATA_DIRECTORY = "bot";

export interface BotsDataMigrationLogger {
  info(object: Record<string, unknown>, message: string): void;
  warn(object: Record<string, unknown>, message: string): void;
}

export interface BotsDataMigrationResult {
  /** True when a directory written by 0.2.3 was found and read. */
  found: boolean;
  /** True when nothing failed; a failed copy is retried at the next start. */
  complete: boolean;
}

/**
 * COMPAT(botsStorageNames): added in 0.2.4, remove with the 0.2.3 compatibility window. 0.2.3
 * kept every Bots store under `<home>/<legacy directory>`; 0.2.4 keeps them under `<home>/bot`.
 *
 * The migration is one-way and idempotent: each file under the former directory is copied to the
 * same relative path when nothing exists there yet, so a second run, a partial earlier run and a
 * newer file already under the new path are all left as they are. The former directory is never
 * modified or deleted, so a downgrade still finds the person's data. It runs before any Bots
 * store opens.
 */
export async function migrateLegacyBotsData(
  paseoHome: string,
  logger: BotsDataMigrationLogger,
): Promise<BotsDataMigrationResult> {
  const from = path.join(paseoHome, LEGACY_BOTS_DATA_DIRECTORY);
  const to = path.join(paseoHome, BOTS_DATA_DIRECTORY);
  const entry = await stat(from).catch(() => null);
  if (!entry?.isDirectory()) return { found: false, complete: true };
  try {
    await cp(from, to, { recursive: true, force: false, errorOnExist: false });
    logger.info({ from, to }, "Copied Bots data written by an earlier release");
    return { found: true, complete: true };
  } catch (error) {
    // The earlier data stays where it is; the copy is attempted again at the next start.
    logger.warn({ from, to, err: error }, "Could not copy all Bots data from an earlier release");
    return { found: true, complete: false };
  }
}
