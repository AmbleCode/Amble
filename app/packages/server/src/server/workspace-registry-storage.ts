import fs from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "pino";
import { z } from "zod";

/**
 * The workspace registry's records on disk.
 *
 * `workspaces.v2.json` holds every workspace, with or without a project, and is the only file
 * this daemon writes. The first start after an upgrade copies `workspaces.json` into it once.
 * From then on `workspaces.json` is never read or written, even when `workspaces.v2.json` holds
 * no records. A daemon from before the upgrade keeps using `workspaces.json`, so after a
 * downgrade the two files diverge and the next upgrade keeps the v2 side.
 *
 * Why a new file instead of adding projectless records to `workspaces.json`: an older daemon
 * parses `projectId` as a required string. One `projectId: null` record makes it drop the whole
 * file and overwrite it on its next write. The cost is that a downgrade does not see changes
 * made after the upgrade, and changes it makes are not seen after the next upgrade.
 */

export function workspaceRegistryFiles(paseoHome: string): {
  filePath: string;
  legacyFilePath: string;
} {
  return {
    filePath: join(paseoHome, "projects", "workspaces.v2.json"),
    legacyFilePath: join(paseoHome, "projects", "workspaces.json"),
  };
}

export class WorkspaceRegistryStorageError extends Error {
  constructor(
    readonly filePath: string,
    readonly problem: "unreadable" | "migration_failed",
    options: { cause: unknown },
  ) {
    super(
      problem === "unreadable"
        ? `Workspace registry ${filePath} cannot be read. No records were changed. Fix or remove the file, then restart the daemon.`
        : `Workspace registry ${filePath} could not be created from the previous registry. No records were changed. Restart the daemon to retry.`,
      options,
    );
    this.name = "WorkspaceRegistryStorageError";
  }
}

export interface StoredRecords<TRecord> {
  records: TRecord[];
  /** Entries that failed the schema, as they were, so that writes can keep them. */
  skipped: unknown[];
  /** Why entries, or the whole file, could not be parsed. */
  invalid: unknown;
  /** The file as a whole could not be parsed. */
  unparsed: boolean;
}

type StoredFile<TRecord> = { found: false } | ({ found: true } & StoredRecords<TRecord>);

/**
 * The one single-file reader both registries share. A missing file is `found: false` (callers
 * decide empty vs legacy fallback) and any other read failure throws. Parse and schema
 * failures are reported, so the registry can copy the file aside before replacing it.
 */
export async function readRegistryRecordsFile<TRecord>(
  filePath: string,
  schema: z.ZodType<TRecord, unknown>,
): Promise<StoredFile<TRecord>> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { found: false };
    throw error;
  }
  const records: TRecord[] = [];
  const skipped: unknown[] = [];
  let invalid: unknown = null;
  try {
    for (const entry of z.array(z.unknown()).parse(JSON.parse(raw))) {
      const record = schema.safeParse(entry);
      if (record.success) {
        records.push(record.data);
      } else {
        skipped.push(entry);
        invalid ??= record.error;
      }
    }
  } catch (error) {
    return { found: true, records: [], skipped: [], invalid: error, unparsed: true };
  }
  return { found: true, records, skipped, invalid, unparsed: false };
}

export async function existsWorkspaceRegistryOnDisk(input: {
  filePath: string;
  legacyFilePath: string | null;
}): Promise<boolean> {
  for (const filePath of [input.filePath, input.legacyFilePath]) {
    if (!filePath) continue;
    try {
      await fs.access(filePath);
      return true;
    } catch {
      // Not there.
    }
  }
  return false;
}

/**
 * The authoritative records. A `workspaces.json` that cannot be read or parsed fails the
 * upgrade, so that `workspaces.v2.json` is not created without its records. Its invalid
 * entries are carried into the new file as they are.
 */
export async function loadWorkspaceRecords<TRecord>(input: {
  filePath: string;
  legacyFilePath: string | null;
  schema: z.ZodType<TRecord, unknown>;
  writeRecords: (filePath: string, records: readonly TRecord[]) => Promise<void>;
  logger: Logger;
}): Promise<StoredRecords<TRecord>> {
  const empty = { records: [], skipped: [], invalid: null, unparsed: false };
  const current = await readRegistryRecordsFile(input.filePath, input.schema);
  if (current.found) return current;

  // COMPAT(workspaceRegistryV2): added in v0.22.0, remove after 2027-06-10 once no host
  // upgrades from a daemon older than v0.22.0.
  const { legacyFilePath } = input;
  if (!legacyFilePath) return empty;
  const legacy = await readRegistryRecordsFile(legacyFilePath, input.schema).catch(
    (error: unknown) => {
      throw new WorkspaceRegistryStorageError(legacyFilePath, "unreadable", { cause: error });
    },
  );
  if (!legacy.found) return empty;
  if (legacy.unparsed) {
    throw new WorkspaceRegistryStorageError(legacyFilePath, "unreadable", {
      cause: legacy.invalid,
    });
  }
  try {
    await input.writeRecords(input.filePath, [...legacy.records, ...(legacy.skipped as TRecord[])]);
  } catch (error) {
    throw new WorkspaceRegistryStorageError(input.filePath, "migration_failed", { cause: error });
  }
  input.logger.info(
    { from: legacyFilePath, to: input.filePath, records: legacy.records.length },
    "Migrated the workspace registry to its v2 file",
  );
  return legacy;
}
