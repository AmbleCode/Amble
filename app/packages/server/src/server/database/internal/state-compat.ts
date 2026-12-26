// Read-only saved-state compatibility check for updates (Amble 0.2.8).
// Based on Hermes Agent hermes_cli/update_state_compat.py and persistence state_compat_facts /
// release_for at NousResearch/hermes-agent 52640ec0e and 015b9aa2b (MIT, Copyright (c) 2025
// Nous Research), changed for Amble's daemon database: saved facts are each store's schema
// version and the oldest reader that can still use it, as the daemon itself records them.
// Nothing here creates, migrates or writes a database, and nothing runs code from the target.
import { access } from "node:fs/promises";

export interface SavedStoreFact {
  module: string;
  version: number;
  minReaderVersion: number;
}

export type SavedStateFacts =
  | { state: "absent" }
  | { state: "read"; stores: readonly SavedStoreFact[] }
  | { state: "unreadable"; error: string };

/** What a release can read: for each store, how many migrations it knows. */
export interface StateRelease {
  version?: string;
  stores: Readonly<Record<string, number>>;
}

export type StateCompatStatus = "compatible" | "unverified" | "incompatible_downgrade";

export interface StateCompatReport {
  status: StateCompatStatus;
  compatible: boolean;
  /** Stores the target cannot read, with what the saved state needs. */
  blocking: readonly { module: string; needs: number; targetKnows: number }[];
  reason: string;
}

/** Opens the database read only and reads its schema table. Never creates or alters a file. */
export async function readSavedStateFacts(databasePath: string): Promise<SavedStateFacts> {
  try {
    await access(databasePath);
  } catch {
    return { state: "absent" };
  }
  let connection: import("node:sqlite").DatabaseSync | undefined;
  try {
    const sqlite = process.getBuiltinModule?.("node:sqlite");
    if (!sqlite) return { state: "unreadable", error: "node:sqlite is unavailable" };
    connection = new sqlite.DatabaseSync(databasePath, { readOnly: true, timeout: 2000 });
    const table = connection
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_versions'")
      .get();
    if (!table) return { state: "read", stores: [] };
    const rows = connection
      .prepare("SELECT module, version, min_reader_version FROM schema_versions ORDER BY module")
      .all() as { module: string; version: number; min_reader_version: number }[];
    return {
      state: "read",
      stores: rows.map((row) => ({
        module: String(row.module),
        version: Number(row.version),
        minReaderVersion: Number(row.min_reader_version),
      })),
    };
  } catch (error) {
    return { state: "unreadable", error: error instanceof Error ? error.message : String(error) };
  } finally {
    try {
      connection?.close();
    } catch {
      // read only: nothing to lose
    }
  }
}

/** Parses the stores a release declares in its update feed. Anything else is "not declared". */
export function parseStateRelease(input: unknown): StateRelease | undefined {
  if (!input || typeof input !== "object") return undefined;
  const record = input as { version?: unknown; stores?: unknown };
  if (!record.stores || typeof record.stores !== "object" || Array.isArray(record.stores))
    return undefined;
  const stores: Record<string, number> = {};
  for (const [name, known] of Object.entries(record.stores)) {
    if (typeof known !== "number" || !Number.isSafeInteger(known) || known < 0) return undefined;
    stores[name] = known;
  }
  return {
    ...(typeof record.version === "string" ? { version: record.version } : {}),
    stores,
  };
}

/**
 * Compares saved facts with a target release. A saved store the target does not know at all is
 * fine: a reader ignores stores it has never heard of. Only a store the target knows, but only
 * up to a version older than the oldest reader the saved data allows, makes the target unable to
 * open it. A target that declares nothing, or a database that cannot be read, is "unverified":
 * that never stops an update.
 */
export function assessStateCompatibility(
  facts: SavedStateFacts,
  target: StateRelease | undefined,
): StateCompatReport {
  if (facts.state === "absent")
    return { status: "compatible", compatible: true, blocking: [], reason: "No saved state yet." };
  if (facts.state === "unreadable")
    return {
      status: "unverified",
      compatible: true,
      blocking: [],
      reason: "Saved state could not be read.",
    };
  if (!target)
    return {
      status: "unverified",
      compatible: true,
      blocking: [],
      reason: "The update does not say which saved state it reads.",
    };
  const blocking = facts.stores.flatMap((store) => {
    const targetKnows = target.stores[store.module];
    return targetKnows !== undefined && store.minReaderVersion > targetKnows
      ? [{ module: store.module, needs: store.minReaderVersion, targetKnows }]
      : [];
  });
  if (blocking.length > 0)
    return {
      status: "incompatible_downgrade",
      compatible: false,
      blocking,
      reason: `This update is older than your saved data (${blocking.map((item) => item.module).join(", ")}).`,
    };
  return {
    status: "compatible",
    compatible: true,
    blocking: [],
    reason: "Saved state is readable.",
  };
}
